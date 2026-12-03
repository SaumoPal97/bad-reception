import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  emptyRevealTracker,
  MAX_ACTIVE_REVEALS,
  noteVisible,
  pruneDone,
  REVEAL_ROW_PX,
  revealCoverPx,
  type RevealTracker,
} from '../../../src/content/phone/reveal';
import { PROPERTY_RUNS } from '../arbitraries';

/** An image height from 64 to 4000 px, whole or fractional. */
const imageHeightArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 64, max: 4000 }),
  fc.double({ min: 64, max: 4000, noNaN: true }),
  fc.constantFrom(64, 160, 161, 4000),
);

/** A `revealMs` from 1 to 3000, whole or fractional. */
const revealMsArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 1, max: 3000 }),
  fc.double({ min: 1, max: 3000, noNaN: true }),
  fc.constantFrom(1, 1600, 3000),
);

/** Elapsed times as fractions of `revealMs`, from well before the start to well after the end. */
const elapsedFractionsArb: fc.Arbitrary<readonly number[]> = fc.array(
  fc.oneof(
    fc.double({ min: -0.5, max: 1.5, noNaN: true }),
    fc.double({ min: 0, max: 1, noNaN: true }),
    fc.constantFrom(-1, 0, 1e-9, 0.5, 1 - 1e-9, 1, 2),
  ),
  { minLength: 1, maxLength: 40 },
);

/** One `noteVisible` or `pruneDone` call, with the gap since the previous call. */
type TrackerOp =
  | {
      readonly kind: 'note';
      readonly key: number;
      readonly gapMs: number;
      readonly revealMs: number;
      readonly bigEnough: boolean;
      readonly nanTime: boolean;
    }
  | {
      readonly kind: 'prune';
      readonly gapMs: number;
      readonly revealMs: number;
      readonly nanTime: boolean;
    };

const gapArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 100 }),
  fc.double({ min: 0, max: 500, noNaN: true }),
  fc.integer({ min: 0, max: 4000 }),
);

/** `revealMs` values seen by the tracker: 0, the normal range and invalid values. */
const trackerRevealMsArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 1, arbitrary: fc.constant(0) },
  { weight: 4, arbitrary: revealMsArb },
  { weight: 1, arbitrary: fc.constantFrom(-1, Number.NaN, Number.POSITIVE_INFINITY) },
);

/** Mostly true: most feed images are at least 64 × 64. */
const bigEnoughArb: fc.Arbitrary<boolean> = fc.oneof(
  { weight: 4, arbitrary: fc.constant(true) },
  { weight: 1, arbitrary: fc.constant(false) },
);

/** Rarely true: the call is made with a NaN time. */
const nanTimeArb: fc.Arbitrary<boolean> = fc.oneof(
  { weight: 19, arbitrary: fc.constant(false) },
  { weight: 1, arbitrary: fc.constant(true) },
);

const noteOpArb: fc.Arbitrary<TrackerOp> = fc.record({
  kind: fc.constant('note' as const),
  key: fc.integer({ min: 0, max: 40 }),
  gapMs: gapArb,
  revealMs: trackerRevealMsArb,
  bigEnough: bigEnoughArb,
  nanTime: nanTimeArb,
});

const pruneOpArb: fc.Arbitrary<TrackerOp> = fc.record({
  kind: fc.constant('prune' as const),
  gapMs: gapArb,
  revealMs: trackerRevealMsArb,
  nanTime: nanTimeArb,
});

/** A Visit: a start time and up to 80 calls, mostly notes. */
const visitArb = fc.record({
  startMs: fc.oneof(fc.constant(0), fc.integer({ min: 0, max: 2 ** 40 })),
  ops: fc.array(
    fc.oneof({ weight: 3, arbitrary: noteOpArb }, { weight: 1, arbitrary: pruneOpArb }),
    { maxLength: 80 },
  ),
});

/** A plain copy of a tracker's contents, to check the input is never changed. */
function snapshot(t: RevealTracker): { seen: number[]; active: [number, number][] } {
  return { seen: [...t.seen], active: [...t.active] };
}

describe('Property 22: images uncover top down, row by row, once', () => {
  // Feature: reception-effects, Property 22: Images uncover top down, row by row, once
  // Validates: Requirements 21.1, 21.2
  it('the cover starts at h, falls in whole rows of 4 px or more and is 0 from revealMs', () => {
    fc.assert(
      fc.property(imageHeightArb, revealMsArb, elapsedFractionsArb, (h, revealMs, fractions) => {
        const rowPx = Math.max(REVEAL_ROW_PX, Math.ceil(h / 40));
        expect(rowPx).toBeGreaterThanOrEqual(4);

        expect(revealCoverPx(h, 0, revealMs)).toBe(h);
        expect(revealCoverPx(h, revealMs, revealMs)).toBe(0);
        expect(revealCoverPx(h, revealMs * 2, revealMs)).toBe(0);

        const elapsed = [...fractions.map((f) => f * revealMs), 0, revealMs];
        elapsed.sort((a, b) => a - b);
        let previous = Number.POSITIVE_INFINITY;
        for (const e of elapsed) {
          const cover = revealCoverPx(h, e, revealMs);
          expect(cover).toBeGreaterThanOrEqual(0);
          expect(cover).toBeLessThanOrEqual(h);
          expect(cover).toBeLessThanOrEqual(previous);
          previous = cover;

          if (e <= 0) expect(cover).toBe(h);
          if (e >= revealMs) expect(cover).toBe(0);
          if (cover > 0) {
            // h minus a whole number of rows, computed the same way the module does.
            const rows = Math.round((h - cover) / rowPx);
            expect(Number.isInteger(rows)).toBe(true);
            expect(rows).toBeGreaterThanOrEqual(0);
            expect(cover).toBe(h - rows * rowPx);
          }
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 22: Images uncover top down, row by row, once
  // Validates: Requirements 21.1, 21.2
  it('a key enters active at most once, and only when first seen while it can reveal', () => {
    fc.assert(
      fc.property(visitArb, ({ startMs, ops }) => {
        let t = emptyRevealTracker();
        let clock = startMs;
        const noted = new Set<number>();
        const everActive = new Set<number>();

        for (const op of ops) {
          clock += op.gapMs;
          const nowMs = op.nanTime ? Number.NaN : clock;
          const before = snapshot(t);
          const wasSeen = op.kind === 'note' ? t.seen.has(op.key) : false;
          const activeBefore = t.active.size;

          const next =
            op.kind === 'note'
              ? noteVisible(t, op.key, nowMs, op.revealMs, op.bigEnough)
              : pruneDone(t, nowMs, op.revealMs);

          // The input tracker is never changed.
          expect(snapshot(t)).toEqual(before);

          if (op.kind === 'note') noted.add(op.key);
          expect(new Set(next.seen)).toEqual(noted);
          expect(next.active.size).toBeLessThanOrEqual(MAX_ACTIVE_REVEALS);

          for (const [key, start] of next.active) {
            expect(next.seen.has(key)).toBe(true);
            if (t.active.has(key)) {
              // A reveal that stays active keeps its start time.
              expect(start).toBe(t.active.get(key));
              continue;
            }
            // A key enters active only through a note of that key, the first time it is seen,
            // with a positive finite revealMs, a big enough box and a finite time.
            expect(op.kind).toBe('note');
            if (op.kind !== 'note') continue;
            expect(key).toBe(op.key);
            expect(wasSeen).toBe(false);
            expect(op.bigEnough).toBe(true);
            expect(Number.isFinite(op.revealMs) && op.revealMs > 0).toBe(true);
            expect(start).toBe(nowMs);
            // At most once per Visit: a finished or pruned reveal never comes back.
            expect(everActive.has(key)).toBe(false);
            everActive.add(key);
          }

          if (op.kind === 'note') {
            const starts =
              !wasSeen &&
              op.bigEnough &&
              Number.isFinite(op.revealMs) &&
              op.revealMs > 0 &&
              Number.isFinite(nowMs) &&
              activeBefore < MAX_ACTIVE_REVEALS;
            expect(next.active.has(op.key)).toBe(starts || t.active.has(op.key));
          }

          t = next;
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
