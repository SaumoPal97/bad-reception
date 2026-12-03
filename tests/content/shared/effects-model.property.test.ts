import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  antennaPhase,
  targetSignal,
  type AntennaPhase,
} from '../../../src/content/shared/antenna-controller';
import { BURST_ONSET_RATE, EASE_MS, SLEW_RATE } from '../../../src/content/shared/displayed';
import {
  modelFrame,
  modelUse,
  startModel,
  type EffectsModel,
} from '../../../src/content/shared/effects-model';
import { readingForSignal, type SignalReading } from '../../../src/content/shared/reading';
import { stageForSignal } from '../../../src/content/shared/stages';
import { FIRST_BURST_MS } from '../../../src/engine';
import {
  PROPERTY_RUNS,
  anyReadingArb,
  consistentReadingArb,
  readingArb,
  timeArb,
} from '../arbitraries';

/** Slack for floating rounding in one slew step or one target computation. */
const TOLERANCE = 1e-9;

/** Slack for the displayed signal tracking the Ease_Back line over many frames. */
const TRACK_TOLERANCE = 1e-6;

/** Time after a Burst starts from which the displayed signal must be exactly 100. */
const ONSET_MS = 250;

/** The largest gap between two frames that the property allows. */
const MAX_FRAME_GAP_MS = 100;

/** Uses before the measured one: 0 gives the 20000 ms Burst, 7 the 156.25 ms Burst. */
const MAX_PRIOR_USES = 7;

/** Freezes an object and everything reachable from it, so any write in strict mode throws. */
function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value) as unknown[]) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

/** Realistic animation-frame gaps, at most 100 ms. */
const frameGapArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 8, max: 50 }),
  fc.double({ min: 8, max: MAX_FRAME_GAP_MS, noNaN: true }),
  fc.constantFrom(8, 16, 1000 / 60, 50, MAX_FRAME_GAP_MS),
);

/** The time of the first use: zero, negative and positive, whole and fractional. */
const startTimeArb: fc.Arbitrary<number> = fc.oneof(
  fc.constant(0),
  fc.integer({ min: -1_000_000, max: 1_000_000 }),
  fc.double({ min: -1e9, max: 1e9, noNaN: true }),
);

/** Wait after a prior Burst ends before the next use: none, inside or after its Ease_Back. */
const useGapArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 3000 }),
  fc.constantFrom(0, 1, EASE_MS - 1, EASE_MS),
);

/**
 * Which boundaries get a frame at exactly that time. Each is a coin toss, so the cases where
 * the boundary falls between two frames (as before) are kept alongside the exact hits.
 */
interface ExactFrames {
  /** A frame at the use time u, the Burst start. */
  readonly start: boolean;
  /** A frame at u + 250 ms, where the picture must be fully clear. */
  readonly onset: boolean;
  /** A frame at the Burst end, the first Ease_Back time. */
  readonly end: boolean;
  /** A frame at the end of the Ease_Back, the first idle time. */
  readonly easeEnd: boolean;
}

interface BurstCase {
  readonly startMs: number;
  readonly priorUses: number;
  readonly useGapsMs: readonly number[];
  readonly preRollMs: number;
  readonly frameGapsMs: readonly number[];
  readonly exactFrames: ExactFrames;
  readonly lives: readonly SignalReading[];
  readonly finalLive: SignalReading;
}

const burstCaseArb: fc.Arbitrary<BurstCase> = fc.record({
  startMs: startTimeArb,
  priorUses: fc.integer({ min: 0, max: MAX_PRIOR_USES }),
  useGapsMs: fc.array(useGapArb, { minLength: MAX_PRIOR_USES, maxLength: MAX_PRIOR_USES }),
  preRollMs: fc.oneof(
    fc.constant(0),
    fc.integer({ min: 0, max: 1000 }),
    fc.double({ min: 0, max: 1000, noNaN: true }),
  ),
  frameGapsMs: fc.array(frameGapArb, { minLength: 1, maxLength: 40 }),
  exactFrames: fc.record({
    start: fc.boolean(),
    onset: fc.boolean(),
    end: fc.boolean(),
    easeEnd: fc.boolean(),
  }),
  lives: fc.array(readingArb, { minLength: 1, maxLength: 10 }),
  finalLive: consistentReadingArb,
});

describe('Property 14: an antenna Burst gives a clear picture, then eases back', () => {
  // Feature: reception-effects, Property 14: An antenna Burst gives a clear picture, then eases back
  // For any live readings, any frame times at most 100 ms apart and any use at time u that starts
  // a Burst of length L: targetSignal is 100 for every time in [u, u + L); modelFrame gives a
  // displayed signal of 100, so stage 0, for every frame time in [u + 250, u + L); for every time
  // t in [u + L, u + L + 2000) the target is 100 − (100 − live) × (t − u − L) / 2000; and from
  // u + L + 2000 on, the target is the live signal. While the phase is burst, the displayed
  // signal never moves away from 100.
  // Validates: Requirements 8.2, 9.3, 9.4, 9.5
  it('Property 14: An antenna Burst gives a clear picture, then eases back', () => {
    fc.assert(
      fc.property(burstCaseArb, (c) => {
        const lives = deepFreeze(c.lives.map((r) => ({ ...r })));
        const finalLive = deepFreeze({ ...c.finalLive });
        const livesBefore = structuredClone(lives);
        const finalLiveBefore = structuredClone(finalLive);

        // Earlier uses in the Visit, each after the previous Burst has ended.
        let model: EffectsModel = startModel();
        let u = c.startMs;
        for (let i = 0; i < c.priorUses; i += 1) {
          model = modelUse(model, u);
          u = u + FIRST_BURST_MS / 2 ** i + (c.useGapsMs[i] ?? 0);
        }
        const burstMs = FIRST_BURST_MS / 2 ** c.priorUses;
        const endMs = u + burstMs;
        const stopAt = endMs + 2 * EASE_MS + 3 * MAX_FRAME_GAP_MS;

        // Frame times placed exactly on the boundaries the property names, when chosen.
        const exactTimes: readonly number[] = [
          c.exactFrames.start ? u : NaN,
          c.exactFrames.onset ? u + ONSET_MS : NaN,
          c.exactFrames.end ? endMs : NaN,
          c.exactFrames.easeEnd ? endMs + EASE_MS : NaN,
        ].filter((b) => !Number.isNaN(b));

        // Inside the clear plateau, well clear of the 250 ms onset and the Burst end, every
        // frame is forced to exactly 100 whatever the gap, so frames there step by the largest
        // allowed gap. The generated gaps still run from the pre-roll to one largest gap past
        // the onset, and from two largest gaps before the Burst end to past the point where
        // the displayed signal must equal the live one.
        const plateauFrom = u + ONSET_MS + MAX_FRAME_GAP_MS;
        const plateauTo = endMs - 2 * MAX_FRAME_GAP_MS;

        let used = false;
        let previous: { readonly signal: number; readonly atMs: number } | null = null;
        let lastBurstSignal: number | null = null;
        let frameIndex = 0;
        let t = u - c.preRollMs;

        while (t < stopAt) {
          if (!used && t >= u) {
            const next = modelUse(model, u);
            expect(next).not.toBe(model);
            expect(next.antenna.burst).toEqual({ startMs: u, endMs });
            model = next;
            used = true;
          }

          const live: SignalReading =
            t < endMs ? (lives[frameIndex % lives.length] ?? finalLive) : finalLive;
          const target = targetSignal(model.antenna, live.signal, t);
          const frame = modelFrame(model, live, t);
          const n = frame.reading.signal;

          expect(frame.model.antenna).toBe(model.antenna);
          expect(frame.model.displayed?.signal).toBe(n);
          expect(frame.model.displayed?.atMs).toBe(t);

          if (previous === null) {
            // The first frame starts at the live signal, unless it falls 250 ms or more into
            // an earlier Burst that is still running, where the picture is already clear.
            const running = model.antenna.burst;
            const clear =
              frame.phase === 'burst' && running !== null && t - running.startMs >= ONSET_MS;
            expect(n).toBe(clear ? 100 : readingForSignal(live.signal).signal);
          } else {
            const p = previous.signal;
            const dt = t - previous.atMs;
            if (frame.phase === 'burst') {
              // Never away from 100.
              expect(n).toBeGreaterThanOrEqual(p);
              expect(n).toBeLessThanOrEqual(100);
            } else {
              // Outside a Burst the displayed signal follows its target within the Slew_Rate.
              expect(Math.abs(n - p)).toBeLessThanOrEqual((SLEW_RATE * dt) / 1000 + TOLERANCE);
              expect(n).toBeGreaterThanOrEqual(Math.min(p, target) - TOLERANCE);
              expect(n).toBeLessThanOrEqual(Math.max(p, target) + TOLERANCE);
            }
          }

          if (used) {
            if (t < endMs) {
              expect(frame.phase).toBe('burst');
              expect(target).toBe(100);
              if (previous !== null) {
                const dt = t - previous.atMs;
                expect(n - previous.signal).toBeLessThanOrEqual(
                  (BURST_ONSET_RATE * dt) / 1000 + TOLERANCE,
                );
              }
              if (t - u >= ONSET_MS) {
                expect(n).toBe(100);
                expect(frame.reading.stage).toBe(0);
              }
              lastBurstSignal = n;
            } else if (t < endMs + EASE_MS) {
              expect(frame.phase).toBe('ease');
              const expected = 100 - ((100 - finalLive.signal) * (t - endMs)) / EASE_MS;
              expect(Math.abs(target - expected)).toBeLessThanOrEqual(TOLERANCE);
              if (lastBurstSignal === 100) {
                // From a clear picture, the line falls no faster than the Slew_Rate, so the
                // displayed signal stays on it.
                expect(Math.abs(n - target)).toBeLessThanOrEqual(TRACK_TOLERANCE);
              }
            } else {
              expect(frame.phase).toBe('idle');
              expect(target).toBe(finalLive.signal);
              // One frame of slack after the line ends, or a further Ease_Duration when the
              // Burst ended before the picture had fully cleared.
              const reachedBy =
                lastBurstSignal === 100
                  ? endMs + EASE_MS + MAX_FRAME_GAP_MS
                  : endMs + 2 * EASE_MS + MAX_FRAME_GAP_MS;
              if (t >= reachedBy) {
                expect(n).toBe(finalLive.signal);
                expect(frame.reading.stage).toBe(finalLive.stage);
              }
            }
          }

          previous = { signal: n, atMs: t };
          model = frame.model;

          let nextT = t + (c.frameGapsMs[frameIndex % c.frameGapsMs.length] ?? MAX_FRAME_GAP_MS);
          if (used && t >= plateauFrom && t < plateauTo) {
            nextT = t + MAX_FRAME_GAP_MS;
          } else if (used && t >= endMs) {
            // From reachedBy on the displayed signal must equal the live one, and it stays
            // there whatever the gap; one largest gap after reachedBy, step by the largest gap.
            const settledFrom =
              (lastBurstSignal === 100 ? endMs + EASE_MS : endMs + 2 * EASE_MS) +
              2 * MAX_FRAME_GAP_MS;
            if (t >= settledFrom) {
              nextT = t + MAX_FRAME_GAP_MS;
            }
          }
          for (const b of exactTimes) {
            if (t < b && b < nextT) {
              nextT = b;
            }
          }
          t = nextT;
          frameIndex += 1;
        }

        expect(used).toBe(true);
        // The live readings, standing in for the stored signal, are unchanged.
        expect(lives).toEqual(livesBefore);
        expect(finalLive).toEqual(finalLiveBefore);
      }),
      { numRuns: PROPERTY_RUNS },
    );
    // Safety margin only: the frame count above is what keeps this well under the default.
  }, 15_000);
});

/** Clear live readings (stage 0, signal 80..100), so the idle case comes up often. */
const clearReadingArb: fc.Arbitrary<SignalReading> = fc
  .double({ min: 80, max: 100, noNaN: true })
  .map(readingForSignal);

/** Live readings of every kind: consistent, mismatched stage, non-finite signal, and clear. */
const liveArb: fc.Arbitrary<SignalReading> = fc.oneof(anyReadingArb, clearReadingArb);

/**
 * Gaps between steps: animation frames, jumps across the Burst lengths (20000 ms down to
 * 156.25 ms) and the Ease_Back (2000 ms), and the exact edges of both.
 */
const stepGapArb: fc.Arbitrary<number> = fc.oneof(
  frameGapArb,
  fc.integer({ min: 0, max: 25_000 }),
  fc.double({ min: 0, max: 3000, noNaN: true }),
  fc.constantFrom(0, 1, 156.25, 250, EASE_MS - 1, EASE_MS, EASE_MS + 1, FIRST_BURST_MS),
);

type VisibilityStep =
  | { readonly kind: 'frame'; readonly gapMs: number; readonly live: SignalReading }
  | { readonly kind: 'use'; readonly gapMs: number }
  | { readonly kind: 'oddFrame'; readonly atMs: number; readonly live: SignalReading };

const visibilityStepArb: fc.Arbitrary<VisibilityStep> = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.record({
      kind: fc.constant('frame' as const),
      gapMs: stepGapArb,
      live: liveArb,
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({ kind: fc.constant('use' as const), gapMs: stepGapArb }),
  },
  {
    // A frame at any time, including NaN, infinite and backwards times; it does not move
    // the running clock.
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant('oddFrame' as const),
      atMs: timeArb,
      live: liveArb,
    }),
  },
);

interface VisibilityCase {
  readonly startMs: number;
  readonly steps: readonly VisibilityStep[];
}

const visibilityCaseArb: fc.Arbitrary<VisibilityCase> = fc.record({
  startMs: startTimeArb,
  steps: fc.array(visibilityStepArb, { minLength: 1, maxLength: 60 }),
});

describe('Property 16: the control shows exactly when it is useful', () => {
  // Feature: reception-effects, Property 16: The control shows exactly when it is useful
  // For any live reading, previous model and frame time, modelFrame's showControl is true
  // exactly when the live stage is at least 1 or the antenna phase is burst or ease, and idle
  // is true exactly when the live and displayed stages are both 0 and the phase is idle.
  // Validates: Requirements 10.5, 12.6, 20.1, 20.2, 25.5
  it('Property 16: The control shows exactly when it is useful', () => {
    fc.assert(
      fc.property(visibilityCaseArb, (c) => {
        let model: EffectsModel = startModel();
        let t = c.startMs;

        for (const step of c.steps) {
          if (step.kind === 'use') {
            t += step.gapMs;
            model = modelUse(model, t);
            continue;
          }

          let atMs: number;
          if (step.kind === 'frame') {
            t += step.gapMs;
            atMs = t;
          } else {
            atMs = step.atMs;
          }

          const live = step.live;
          const phase: AntennaPhase = antennaPhase(model.antenna, atMs);
          const frame = modelFrame(model, live, atMs);

          // The displayed stage, worked out from the displayed signal on its own.
          const displayedStage = stageForSignal(frame.reading.signal);
          expect(frame.reading.stage).toBe(displayedStage);
          expect(frame.phase).toBe(phase);

          // The live reading's own stage field decides, not a stage derived from its signal.
          const expectedShow = live.stage >= 1 || phase === 'burst' || phase === 'ease';
          const expectedIdle = live.stage === 0 && displayedStage === 0 && phase === 'idle';
          expect(frame.showControl).toBe(expectedShow);
          expect(frame.idle).toBe(expectedIdle);

          // A frame shown as idle never shows the control.
          if (frame.idle) {
            expect(frame.showControl).toBe(false);
          }

          model = frame.model;
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
