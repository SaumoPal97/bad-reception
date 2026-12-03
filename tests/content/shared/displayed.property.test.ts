import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BURST_ONSET_RATE, SLEW_RATE, slewSignal } from '../../../src/content/shared/displayed';
import { modelFrame, startModel } from '../../../src/content/shared/effects-model';
import { readingForSignal, type SignalReading } from '../../../src/content/shared/reading';
import { PROPERTY_RUNS, anyReadingArb, anySignalArb, readingArb, timeArb } from '../arbitraries';

/** Rounding slack: `from ± step` can land one float step past `rate × elapsed / 1000`. */
const TOLERANCE = 1e-9;

/** Clamps to 0..100 with NaN as 100, as Requirement 8 and sanitiseSignal state. */
function clampSignal(value: number): number {
  if (Number.isNaN(value)) return 100;
  return Math.min(100, Math.max(0, value));
}

/** Any elapsed time: short frame gaps, whole milliseconds, and every value of `timeArb`. */
const elapsedArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 5000, noNaN: true }),
  fc.integer({ min: 0, max: 5000 }),
  fc.constantFrom(0, -0, 1, 16, 1000),
  timeArb,
);

/** Any rate: the two real rates, ordinary rates, 0, negatives, NaN and ±Infinity. */
const rateArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(SLEW_RATE, BURST_ONSET_RATE),
  fc.double({ min: 0, max: 1000, noNaN: true }),
  fc.constantFrom(0, -0, -1, -SLEW_RATE, NaN, Infinity, -Infinity),
  fc.double(),
);

/**
 * The most `slewSignal` may move: `rate × max(0, elapsed) / 1000`, where a NaN elapsed time
 * and a negative or NaN rate count as 0, so a zero factor never meets an infinite one.
 */
function maxStep(elapsedMs: number, ratePerSecond: number): number {
  const elapsed = elapsedMs > 0 ? elapsedMs : 0;
  const rate = ratePerSecond > 0 ? ratePerSecond : 0;
  if (elapsed === 0 || rate === 0) return 0;
  return (rate * elapsed) / 1000;
}

/** A gap between animation frames: mostly forwards, sometimes backwards or not finite. */
const frameGapArb: fc.Arbitrary<number> = fc.oneof(
  { weight: 6, arbitrary: fc.double({ min: 0, max: 100, noNaN: true }) },
  { weight: 3, arbitrary: fc.integer({ min: 0, max: 3000 }) },
  { weight: 1, arbitrary: fc.constantFrom(0, 16, 17, 1000, 60_000) },
  { weight: 1, arbitrary: fc.double({ min: -5000, max: -Number.MIN_VALUE, noNaN: true }) },
);

/** One animation frame: the Live_Reading and either a gap or a non-finite frame time. */
interface FrameStep {
  readonly live: SignalReading;
  readonly gapMs: number;
  readonly badTime: number | null;
}

const frameStepArb: fc.Arbitrary<FrameStep> = fc.record({
  live: fc.oneof({ weight: 4, arbitrary: readingArb }, { weight: 1, arbitrary: anyReadingArb }),
  gapMs: frameGapArb,
  badTime: fc.oneof(
    { weight: 9, arbitrary: fc.constant(null) },
    { weight: 1, arbitrary: fc.constantFrom(NaN, Infinity, -Infinity) },
  ),
});

/** A Visit's frames with no antenna use, starting at a finite or non-finite time. */
const frameSequenceArb = fc.record({
  startMs: fc.oneof(
    fc.integer({ min: 0, max: 100_000 }),
    fc.integer({ min: 2 ** 40, max: 2 ** 41 }),
    fc.constantFrom(0, NaN),
  ),
  steps: fc.array(frameStepArb, { minLength: 1, maxLength: 80 }),
});

describe('Property 13: The Displayed_Reading follows its target at a bounded rate', () => {
  // Feature: reception-effects, Property 13: The Displayed_Reading follows its target at a
  // bounded rate (slewSignal stays in 0..100, between the clamped previous signal and target,
  // and moves at most rate × max(0, elapsed) / 1000)
  // Validates: Requirements 8.1, 8.3, 8.4
  it('slewSignal stays between previous and target and moves at most rate × elapsed', () => {
    fc.assert(
      fc.property(anySignalArb, anySignalArb, elapsedArb, rateArb, (prev, target, ms, rate) => {
        const result = slewSignal(prev, target, ms, rate);
        const from = clampSignal(prev);
        const to = clampSignal(target);
        expect(Number.isFinite(result)).toBe(true);
        expect(result).toBeGreaterThanOrEqual(0);
        expect(result).toBeLessThanOrEqual(100);
        expect(result).toBeGreaterThanOrEqual(Math.min(from, to));
        expect(result).toBeLessThanOrEqual(Math.max(from, to));
        expect(Math.abs(result - from)).toBeLessThanOrEqual(maxStep(ms, rate) + TOLERANCE);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 13: The Displayed_Reading follows its target at a
  // bounded rate (with no antenna use, modelFrame moves at most 50 points per second and its
  // stage and stageProgress are readingForSignal of the displayed signal)
  // Validates: Requirements 8.1, 8.3, 8.4
  it('with no antenna use the displayed signal moves at most 50 points per second', () => {
    fc.assert(
      fc.property(frameSequenceArb, ({ startMs, steps }) => {
        let model = startModel();
        let clock = startMs;
        // The time the previous frame counts from: the latest finite frame time, or the first
        // frame's time when no finite time has come yet.
        let refMs: number | null = null;
        let displayed: number | null = null;

        for (const step of steps) {
          clock = Number.isFinite(clock + step.gapMs) ? clock + step.gapMs : clock;
          const nowMs = step.badTime ?? clock;
          const frame = modelFrame(model, step.live, nowMs);
          const signal = frame.reading.signal;

          expect(frame.phase).toBe('idle');
          expect(Number.isFinite(signal)).toBe(true);
          expect(signal).toBeGreaterThanOrEqual(0);
          expect(signal).toBeLessThanOrEqual(100);
          const expected = readingForSignal(signal);
          expect(frame.reading.stage).toBe(expected.stage);
          expect(frame.reading.stageProgress).toBe(expected.stageProgress);
          expect(frame.model.displayed?.signal).toBe(signal);

          if (displayed !== null && refMs !== null) {
            const elapsed = Number.isFinite(nowMs) && Number.isFinite(refMs) ? nowMs - refMs : 0;
            const bound = (SLEW_RATE * Math.max(0, elapsed)) / 1000;
            expect(Math.abs(signal - displayed)).toBeLessThanOrEqual(bound + TOLERANCE);
          }

          if (refMs === null || Number.isFinite(nowMs)) {
            refMs = nowMs;
          }
          displayed = signal;
          model = frame.model;
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
