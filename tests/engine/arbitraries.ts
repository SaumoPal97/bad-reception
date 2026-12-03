import * as fc from 'fast-check';
import type { EngineConfig } from '../../src/engine/config';
import type { ViewingContext } from '../../src/engine/sanitise';

/** Number of runs for every property test. */
export const PROPERTY_RUNS = 200;

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const CONTEXTS: readonly ViewingContext[] = ['passive', 'intentional', 'away'];

/** A finite signal in 0..100, with the stage boundaries over-represented. */
export const signalArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 100, noNaN: true }),
  fc.constantFrom(0, 0.001, 19.999, 20, 40, 60, 80, 99.999, 100),
);

/** Any number a corrupted store could hand back, including NaN and infinities. */
export const anySignalArb: fc.Arbitrary<number> = fc.oneof(
  signalArb,
  fc.double(),
  fc.constantFrom(NaN, Infinity, -Infinity, -1, 101),
);

/** A finite, non-negative elapsed time: zero, tiny, minutes, a week, and huge values. */
export const elapsedMsArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, 1e-9, 1, 1000, 60_000, WEEK_MS, Number.MAX_SAFE_INTEGER),
  fc.double({ min: 0, max: 1e-3, noNaN: true }),
  fc.double({ min: 0, max: 3_600_000, noNaN: true }),
  fc.double({ min: 0, max: WEEK_MS, noNaN: true }),
  fc.integer({ min: 0, max: WEEK_MS }),
  fc.double({ min: 0, max: Number.MAX_SAFE_INTEGER, noNaN: true }),
);

/** Elapsed time including negative, NaN and infinite values. */
export const anyElapsedMsArb: fc.Arbitrary<number> = fc.oneof(
  elapsedMsArb,
  fc.double(),
  fc.constantFrom(NaN, Infinity, -Infinity, -1),
);

export const contextArb: fc.Arbitrary<ViewingContext> = fc.constantFrom(...CONTEXTS);

/** A viewing context (direction-fixed) that drains. */
export const viewingContextArb: fc.Arbitrary<ViewingContext> = fc.constantFrom(
  ...(['passive', 'intentional'] as const),
);

/** Any string, with the known contexts and near misses over-represented. */
export const anyContextStringArb: fc.Arbitrary<string> = fc.oneof(
  contextArb,
  fc.string(),
  fc.constantFrom('', 'PASSIVE', 'Away', 'untracked'),
);

function numberIn(min: number, max: number, edges: readonly number[]): fc.Arbitrary<number> {
  return fc.oneof(fc.double({ min, max, noNaN: true }), fc.constantFrom(...edges));
}

/** A configuration that passes validateConfig, with passive strictly above intentional. */
export const validConfigArb: fc.Arbitrary<EngineConfig> = fc
  .record({
    intentional: numberIn(0, 20, [0, 1.5]),
    gap: numberIn(0.001, 20, [0.001, 2.5]),
    awayRefillPerMinute: numberIn(0, 20, [0, 1]),
    focusBonus: numberIn(0, 100, [0, 40, 100]),
    focusSessionMinutes: numberIn(0.01, 240, [0.01, 25]),
    demoMultiplier: numberIn(1, 10_000, [1, 60, 10_000]),
  })
  .map(({ intentional, gap, ...rest }) => ({
    ...rest,
    intentionalDrainPerMinute: intentional,
    passiveDrainPerMinute: intentional + gap,
  }));

function anyConfigNumber(): fc.Arbitrary<number> {
  return fc.oneof(
    fc.double(),
    fc.double({ min: -10, max: 150, noNaN: true }),
    fc.constantFrom(0, 1, 100, 101, 10_000, 10_001, -1, NaN, Infinity, -Infinity),
  );
}

/** A configuration that may be valid or invalid in any field. */
export const anyConfigArb: fc.Arbitrary<EngineConfig> = fc.record({
  passiveDrainPerMinute: anyConfigNumber(),
  intentionalDrainPerMinute: anyConfigNumber(),
  awayRefillPerMinute: anyConfigNumber(),
  focusBonus: anyConfigNumber(),
  focusSessionMinutes: anyConfigNumber(),
  demoMultiplier: anyConfigNumber(),
});
