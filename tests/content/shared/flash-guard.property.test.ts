import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FADE_MS,
  GUARD_GAP_MS,
  fadeOpacity,
  guardStep,
  startGuard,
  type FlashGuard,
} from '../../../src/content/shared/flash-guard';
import {
  PROPERTY_RUNS,
  finiteTimeArb,
  timeArb,
  wantedSequenceArb,
  type WantedStep,
} from '../arbitraries';

/** The calm Test_Card fades in over 1000 ms (Requirement 5.9). */
const CALM_FADE_MS = 1000;

/** The shortest Fade any Full_Frame_Element may use (Requirement 7.2). */
const MIN_FADE_MS = 250;

/** Rounding allowance where opacity ramps are compared with a rate. */
const TOLERANCE = 1e-9;

/** How the guard starts, as plain data; the guard itself is built in each predicate. */
type StartSpec =
  | { readonly kind: 'fresh'; readonly shown: boolean }
  | { readonly kind: 'past'; readonly shown: boolean; readonly agoMs: number }
  | { readonly kind: 'bad'; readonly shown: boolean; readonly changedAtMs: number };

/** How long before the first wish the starting guard last changed: around the 500 ms gap. */
const agoArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 2000 }),
  fc.double({ min: 0, max: 2000, noNaN: true }),
  fc.constantFrom(0, 499, 500, 501),
);

const nonFiniteArb: fc.Arbitrary<number> = fc.constantFrom(NaN, Infinity, -Infinity);

/** A fresh guard, a guard that changed shortly before the first wish, or one with a bad time. */
const startSpecArb: fc.Arbitrary<StartSpec> = fc.oneof(
  fc.boolean().map((shown): StartSpec => ({ kind: 'fresh', shown })),
  fc
    .record({ shown: fc.boolean(), agoMs: agoArb })
    .map(({ shown, agoMs }): StartSpec => ({ kind: 'past', shown, agoMs })),
  fc
    .record({ shown: fc.boolean(), changedAtMs: nonFiniteArb })
    .map(({ shown, changedAtMs }): StartSpec => ({ kind: 'bad', shown, changedAtMs })),
);

/** The normal and calm fades, plus any fade from 1 ms to 10 s. */
const fadeMsArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(FADE_MS, CALM_FADE_MS),
  fc.integer({ min: 1, max: 10_000 }),
  fc.double({ min: 1, max: 10_000, noNaN: true }),
);

/** Any fade length, including 0, negatives and non-finite values. */
const anyFadeMsArb: fc.Arbitrary<number> = fc.oneof(
  fadeMsArb,
  fc.constantFrom(0, -0, -1, NaN, Infinity, -Infinity),
  fc.double(),
);

/** A time offset from the change: before it, inside the fade and long after it. */
const offsetArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: -12_000, max: 12_000 }),
  fc.double({ min: -12_000, max: 12_000, noNaN: true }),
  fc.constantFrom(0, MIN_FADE_MS, FADE_MS, CALM_FADE_MS),
);

function buildStart(spec: StartSpec, firstAtMs: number): FlashGuard {
  switch (spec.kind) {
    case 'fresh':
      return startGuard(spec.shown);
    case 'past':
      return { shown: spec.shown, changedAtMs: firstAtMs - spec.agoMs };
    case 'bad':
      return { shown: spec.shown, changedAtMs: spec.changedAtMs };
  }
}

function firstTime(steps: readonly WantedStep[]): number {
  return steps[0]?.atMs ?? 0;
}

describe('Property 8: The Flash_Guard keeps every full-frame change slow and faded', () => {
  // Feature: reception-effects, Property 8: The Flash_Guard keeps every full-frame change slow
  // and faded (changes of `shown` are at least 500 ms apart, at most 3 in any closed 1000 ms
  // window; a held change returns the same guard)
  // Validates: Requirements 7.1, 7.2, 5.9, 17.3
  it('spaces changes at least 500 ms apart, so at most 3 fall in any 1000 ms window', () => {
    fc.assert(
      fc.property(startSpecArb, wantedSequenceArb, (spec, steps) => {
        const start = buildStart(spec, firstTime(steps));
        const changes: number[] = [];
        const initial = start.changedAtMs;
        if (initial !== null && Number.isFinite(initial)) {
          changes.push(initial);
        }
        let g = start;
        for (const step of steps) {
          const next = guardStep(g, step.wanted, step.atMs);
          if (next.shown === g.shown) {
            expect(next).toBe(g);
          } else {
            expect(next).toEqual({ shown: step.wanted, changedAtMs: step.atMs });
            changes.push(step.atMs);
          }
          g = next;
        }
        let prev: number | undefined;
        for (const at of changes) {
          if (prev !== undefined) {
            expect(at - prev).toBeGreaterThanOrEqual(GUARD_GAP_MS);
          }
          prev = at;
        }
        for (const from of changes) {
          const inWindow = changes.filter((at) => at >= from && at - from <= 1000);
          expect(inWindow.length).toBeLessThanOrEqual(3);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 8: The Flash_Guard keeps every full-frame change slow
  // and faded (a wanted state that stays the same for 500 ms is shown by the end)
  // Validates: Requirements 7.1, 7.2, 5.9, 17.3
  it('shows a wanted state that has stayed the same for 500 ms', () => {
    fc.assert(
      fc.property(startSpecArb, wantedSequenceArb, (spec, steps) => {
        let g = buildStart(spec, firstTime(steps));
        let runStart: WantedStep | undefined;
        for (const step of steps) {
          if (runStart === undefined || runStart.wanted !== step.wanted) {
            runStart = step;
          }
          g = guardStep(g, step.wanted, step.atMs);
          if (step.atMs - runStart.atMs >= GUARD_GAP_MS) {
            expect(g.shown).toBe(step.wanted);
          }
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 8: The Flash_Guard keeps every full-frame change slow
  // and faded (a time inside the gap, before the last change or not finite holds the change)
  // Validates: Requirements 7.1, 7.2, 5.9, 17.3
  it('holds a change within the gap, at a time before the last change or at a bad time', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        finiteTimeArb,
        fc.integer({ min: 0, max: GUARD_GAP_MS - 1 }),
        fc.integer({ min: 1, max: 100_000 }),
        nonFiniteArb,
        (shown, atMs, soonMs, backMs, badNowMs) => {
          const g: FlashGuard = { shown, changedAtMs: atMs };
          expect(guardStep(g, !shown, atMs + soonMs)).toBe(g);
          expect(guardStep(g, !shown, atMs - backMs)).toBe(g);
          expect(guardStep(g, !shown, badNowMs)).toBe(g);
          const fresh = startGuard(shown);
          expect(guardStep(fresh, !shown, badNowMs)).toBe(fresh);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 8: The Flash_Guard keeps every full-frame change slow
  // and faded (a null or non-finite last change counts as none)
  // Validates: Requirements 7.1, 7.2, 5.9, 17.3
  it('treats a missing or non-finite last change as no change at all', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.constantFrom<number | null>(null, NaN, Infinity, -Infinity),
        finiteTimeArb,
        timeArb,
        anyFadeMsArb,
        (shown, changedAtMs, nowMs, anyTimeMs, fadeMs) => {
          const g: FlashGuard = { shown, changedAtMs };
          expect(guardStep(g, !shown, nowMs)).toEqual({ shown: !shown, changedAtMs: nowMs });
          expect(fadeOpacity(g, anyTimeMs, fadeMs)).toBe(shown ? 1 : 0);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 8: The Flash_Guard keeps every full-frame change slow
  // and faded (fadeOpacity stays in 0..1 for any guard, time and fade length)
  // Validates: Requirements 7.1, 7.2, 5.9, 17.3
  it('keeps the opacity in 0..1 for any guard, time and fade length', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.oneof(fc.constant(null), timeArb),
        timeArb,
        anyFadeMsArb,
        (shown, changedAtMs, nowMs, fadeMs) => {
          const opacity = fadeOpacity({ shown, changedAtMs }, nowMs, fadeMs);
          expect(opacity).toBeGreaterThanOrEqual(0);
          expect(opacity).toBeLessThanOrEqual(1);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 8: The Flash_Guard keeps every full-frame change slow
  // and faded (the opacity moves monotonically from the old value to the new one, by at most
  // elapsed / fadeMs, and reaches the new value exactly fadeMs after the change)
  // Validates: Requirements 7.1, 7.2, 5.9, 17.3
  it('fades monotonically and no faster than elapsed / fadeMs, ending exactly on time', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        finiteTimeArb,
        fadeMsArb,
        offsetArb,
        offsetArb,
        (shown, atMs, fadeMs, offsetA, offsetB) => {
          const g: FlashGuard = { shown, changedAtMs: atMs };
          const target = shown ? 1 : 0;
          const old = 1 - target;
          const t1 = atMs + Math.min(offsetA, offsetB);
          const t2 = atMs + Math.max(offsetA, offsetB);
          const v1 = fadeOpacity(g, t1, fadeMs);
          const v2 = fadeOpacity(g, t2, fadeMs);

          for (const v of [v1, v2]) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
          }
          if (shown) {
            expect(v2).toBeGreaterThanOrEqual(v1);
          } else {
            expect(v2).toBeLessThanOrEqual(v1);
          }
          expect(Math.abs(v2 - v1)).toBeLessThanOrEqual((t2 - t1) / fadeMs + TOLERANCE);

          expect(fadeOpacity(g, atMs, fadeMs)).toBe(old);
          if (t1 <= atMs) {
            expect(v1).toBe(old);
          }
          const endMs = atMs + fadeMs;
          if (endMs - atMs >= fadeMs) {
            expect(fadeOpacity(g, endMs, fadeMs)).toBe(target);
          }
          if (t2 - atMs >= fadeMs) {
            expect(v2).toBe(target);
          }
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 8: The Flash_Guard keeps every full-frame change slow
  // and faded (the normal and calm fades take at least 250 ms, so an element never cuts)
  // Validates: Requirements 7.1, 7.2, 5.9, 17.3
  it('does not reach the new value within 250 ms with the normal or calm fade', () => {
    expect(FADE_MS).toBeGreaterThanOrEqual(MIN_FADE_MS);
    fc.assert(
      fc.property(
        fc.boolean(),
        finiteTimeArb,
        fc.constantFrom(FADE_MS, CALM_FADE_MS),
        fc.oneof(
          fc.integer({ min: 0, max: MIN_FADE_MS - 1 }),
          fc.double({ min: 0, max: MIN_FADE_MS, maxExcluded: true, noNaN: true }),
        ),
        (shown, atMs, fadeMs, elapsedMs) => {
          const target = shown ? 1 : 0;
          const opacity = fadeOpacity({ shown, changedAtMs: atMs }, atMs + elapsedMs, fadeMs);
          // 1 ms of slack covers rounding of `atMs + elapsedMs` at times near 2^40 ms.
          expect(Math.abs(opacity - target)).toBeGreaterThanOrEqual(1 - (MIN_FADE_MS + 1) / fadeMs);
          expect(opacity).not.toBe(target);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
