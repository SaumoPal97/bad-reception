import * as fc from 'fast-check';
import type { Box } from '../../src/content/shared/layout';
import { readingForSignal, type SignalReading } from '../../src/content/shared/reading';
import { STAGE_THRESHOLDS, type Stage } from '../../src/content/shared/stages';

export { PROPERTY_RUNS } from '../engine/arbitraries';

/** The signals at the middle of stages 0 to 4, and the single signal of stage 5. */
export const STAGE_MIDPOINTS = [90, 70, 50, 30, 10, 0] as const;

/** Signals where a knot or a stage bound sits: 0, 20, 25, 40, 60, 80 and 100. */
export const EXACT_SIGNALS: readonly number[] = [0, ...STAGE_THRESHOLDS, 25, 100];

/** The finite values 1e-9 either side of each stage threshold, and just above 0. */
const NEAR_THRESHOLD_SIGNALS: readonly number[] = [
  ...STAGE_THRESHOLDS.flatMap((t) => [t - 1e-9, t + 1e-9]),
  1e-9,
];

/** A finite signal in 0..100, with knots, Stage_Midpoints and stage edges over-represented. */
export const signalArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 100, noNaN: true }),
  fc.constantFrom(...EXACT_SIGNALS),
  fc.constantFrom(...STAGE_MIDPOINTS),
  fc.constantFrom(...NEAR_THRESHOLD_SIGNALS),
);

/** Any number, for the total-function properties: NaN, ±Infinity and out-of-range values. */
export const anySignalArb: fc.Arbitrary<number> = fc.oneof(
  signalArb,
  fc.constantFrom(NaN, Infinity, -Infinity, -1e-9, 100 + 1e-9, -1, 101, -0),
  fc.double(),
);

const STAGES: readonly Stage[] = [0, 1, 2, 3, 4, 5];

/** A Signal_Reading built by readingForSignal, so its fields agree. */
export const consistentReadingArb: fc.Arbitrary<SignalReading> = signalArb.map(readingForSignal);

/** A reading whose stage and progress do not match its signal. */
export const mismatchedReadingArb: fc.Arbitrary<SignalReading> = fc
  .record({
    signal: signalArb,
    stage: fc.constantFrom(...STAGES),
    stageProgress: fc.double({ min: 0, max: 1, noNaN: true }),
  })
  .filter((r) => r.stage !== readingForSignal(r.signal).stage);

/** Consistent readings and readings with a mismatched stage. */
export const readingArb: fc.Arbitrary<SignalReading> = fc.oneof(
  consistentReadingArb,
  mismatchedReadingArb,
);

/** Readings whose signal may be NaN, infinite or out of range, for total-function checks. */
export const anyReadingArb: fc.Arbitrary<SignalReading> = fc.oneof(
  readingArb,
  fc.record({
    signal: anySignalArb,
    stage: fc.constantFrom(...STAGES),
    stageProgress: fc.oneof(
      fc.double({ min: 0, max: 1, noNaN: true }),
      fc.constantFrom(NaN, Infinity, -1),
    ),
  }),
);

/** A 32-bit unsigned Seed. */
export const seedArb: fc.Arbitrary<number> = fc.integer({ min: 0, max: 2 ** 32 - 1 });

const TIME_MAX_MS = 2 ** 40;

/** A finite time in 0..2^40 ms, with whole and fractional milliseconds. */
export const finiteTimeArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 100_000 }),
  fc.double({ min: 0, max: 100_000, noNaN: true }),
  fc.integer({ min: 0, max: TIME_MAX_MS }),
  fc.double({ min: 0, max: TIME_MAX_MS, noNaN: true }),
);

/** Any time: finite times in 0..2^40 ms, negatives and non-finite values. */
export const timeArb: fc.Arbitrary<number> = fc.oneof(
  finiteTimeArb,
  fc.double({ min: -TIME_MAX_MS, max: -Number.MIN_VALUE, noNaN: true }),
  fc.constantFrom(NaN, Infinity, -Infinity, -1, -0),
);

/** A box with the same fields as `Box` in `src/content/shared/layout.ts`. */
export type BoxValue = Box;

const coordArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: -4000, max: 4000 }),
  fc.double({ min: -4000, max: 4000, noNaN: true }),
);

const sizeArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 1, max: 4000 }),
  fc.double({ min: 0.5, max: 4000, noNaN: true }),
);

/** A finite box with a positive width and height. */
export const boxArb: fc.Arbitrary<BoxValue> = fc.record({
  left: coordArb,
  top: coordArb,
  width: sizeArb,
  height: sizeArb,
});

/** Any box: empty, negative-sized and non-finite boxes as well as ordinary ones. */
export const anyBoxArb: fc.Arbitrary<BoxValue> = fc.oneof(
  boxArb,
  fc.record({
    left: fc.oneof(coordArb, fc.constantFrom(NaN, Infinity, -Infinity)),
    top: fc.oneof(coordArb, fc.constantFrom(NaN, Infinity, -Infinity)),
    width: fc.oneof(sizeArb, fc.constantFrom(0, -10, NaN, Infinity)),
    height: fc.oneof(sizeArb, fc.constantFrom(0, -10, NaN, Infinity)),
  }),
);

/** Up to 8 ordinary boxes. */
export const boxListArb: fc.Arbitrary<readonly BoxValue[]> = fc.array(boxArb, { maxLength: 8 });

/** Up to 8 boxes of any kind. */
export const anyBoxListArb: fc.Arbitrary<readonly BoxValue[]> = fc.array(anyBoxArb, {
  maxLength: 8,
});

/** Builds non-decreasing times from a start time and the gaps between them. */
function cumulativeTimes(startMs: number, gapsMs: readonly number[]): readonly number[] {
  const times: number[] = [];
  let t = startMs;
  for (const gap of gapsMs) {
    t += gap;
    times.push(t);
  }
  return times;
}

const startTimeArb: fc.Arbitrary<number> = fc.oneof(
  fc.constant(0),
  fc.integer({ min: 0, max: 100_000 }),
  fc.integer({ min: 0, max: TIME_MAX_MS }),
);

/** Gaps between wanted states: often inside 100 ms, plus the edges of the 500 ms guard gap. */
const wantedGapArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 100 }),
  fc.double({ min: 0, max: 100, noNaN: true }),
  fc.integer({ min: 0, max: 2000 }),
  fc.constantFrom(0, 299, 300, 301, 499, 500, 501, 1000),
);

/** One wish for a Full_Frame_Element at a time. */
export interface WantedStep {
  readonly wanted: boolean;
  readonly atMs: number;
}

/** Wanted states at non-decreasing finite times, with bursts of changes inside 100 ms. */
export const wantedSequenceArb: fc.Arbitrary<readonly WantedStep[]> = fc
  .record({
    startMs: startTimeArb,
    steps: fc.array(fc.record({ wanted: fc.boolean(), gapMs: wantedGapArb }), { maxLength: 60 }),
  })
  .map(({ startMs, steps }) => {
    const times = cumulativeTimes(startMs, steps.map((s) => s.gapMs));
    return steps.map((s, i) => ({ wanted: s.wanted, atMs: times[i] ?? startMs }));
  });

/**
 * Gaps between antenna uses: dense inside Bursts (20000, 10000, 5000 ms and shorter) and
 * Ease_Backs (2000 ms), plus the exact Burst and Ease_Back ends.
 */
const useGapArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 100 }),
  fc.double({ min: 0, max: 3000, noNaN: true }),
  fc.integer({ min: 0, max: 25_000 }),
  fc.constantFrom(0, 250, 1999, 2000, 2001, 4999, 5000, 9999, 10_000, 19_999, 20_000, 22_000),
);

/** Antenna use times, non-decreasing and finite, within one Visit. */
export const useSequenceArb: fc.Arbitrary<readonly number[]> = fc
  .record({ startMs: startTimeArb, gapsMs: fc.array(useGapArb, { maxLength: 30 }) })
  .map(({ startMs, gapsMs }) => cumulativeTimes(startMs, gapsMs));

const loneSurrogateArb: fc.Arbitrary<string> = fc
  .integer({ min: 0xd800, max: 0xdfff })
  .map((code) => String.fromCharCode(code));

/** Any string: ASCII, full Unicode (emoji and astral code points) and lone surrogates. */
export const stringArb: fc.Arbitrary<string> = fc.oneof(
  fc.string(),
  fc.string({ unit: 'binary' }),
  fc.string({ unit: fc.oneof(fc.constantFrom('a', ' ', '…', '😀'), loneSurrogateArb) }),
);
