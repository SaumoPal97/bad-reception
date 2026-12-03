import * as fc from 'fast-check';
import { STAGE_THRESHOLDS } from '../../src/content/shared/stages';
import type { Settings, StoredState } from '../../src/engine/state';
import { storedStateArb } from '../engine/arbitraries';

export { PROPERTY_RUNS, clockArb, junkValueArb, storedStateArb } from '../engine/arbitraries';

const EPSILON = 1e-9;

/** Integers whose neighbours are worth probing besides the stage thresholds. */
const PROBED_INTEGERS = [1, 50, 79, 99] as const;

function eitherSide(value: number): readonly number[] {
  return [value - EPSILON, value + EPSILON].filter((v) => v >= 0 && v <= 100);
}

const EDGE_SIGNALS: readonly number[] = [
  0,
  EPSILON,
  1,
  20,
  40,
  60,
  80,
  100,
  ...STAGE_THRESHOLDS.flatMap(eitherSide),
  ...PROBED_INTEGERS.flatMap(eitherSide),
];

/**
 * A projected signal in 0..100: the exact thresholds and their neighbours
 * 1e-9 either side, the edges 0, 1e-9 and 1, values next to a few integers,
 * and any double in 0..100. Never -0.
 */
export const popupSignalArb: fc.Arbitrary<number> = fc
  .oneof(fc.constantFrom(...EDGE_SIGNALS), fc.double({ min: 0, max: 100, noNaN: true }))
  .map((value) => (value === 0 ? 0 : value));

/**
 * A valid Stored_State whose focus is a running session. The session keeps the
 * start and length storedStateArb drew (start before or after settledAtMs, so
 * some have already passed their Session_End), or starts at settledAtMs with
 * the default 25-minute length when storedStateArb drew no session.
 * focusAbandonedBy is null, as the repair rule requires for a running session.
 */
export const runningStateArb: fc.Arbitrary<StoredState> = storedStateArb.map(
  (state): StoredState => ({
    ...state,
    focus: {
      status: 'running',
      startedAtMs: state.focus === null ? state.settledAtMs : state.focus.startedAtMs,
      lengthMs: state.focus === null ? 1_500_000 : state.focus.lengthMs,
    },
    focusAbandonedBy: null,
  }),
);

/** One Announcer call: the Announce_Text wanted now and the clock reading. */
export interface AnnouncerStep {
  readonly want: string;
  readonly nowMs: number;
}

const ANNOUNCE_TEXTS = [
  'Signal 100 of 100, Clear',
  'Signal 79 of 100, Weak',
  'Signal 42 of 100, Poor',
  'Signal 0 of 100, Off-air',
] as const;

/** The gap before a step: none, just inside or at the 5000 ms interval, or well beyond it. */
const gapMsArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, 1, 250, 1000, 4999, 5000, 5001),
  fc.double({ min: 0, max: 5000, noNaN: true }),
  fc.double({ min: 5000, max: 60_000, noNaN: true }),
);

interface AnnouncerRun {
  readonly want: string;
  readonly gaps: readonly number[];
}

/** The same text for one or more steps, so sequences hold repeats and settle. */
const announcerRunArb: fc.Arbitrary<AnnouncerRun> = fc.record({
  want: fc.constantFrom(...ANNOUNCE_TEXTS),
  gaps: fc.array(gapMsArb, { minLength: 1, maxLength: 6 }),
});

/**
 * A sequence of (wanted text, clock reading) pairs with non-decreasing clock
 * readings: runs of a repeated text, flips between texts inside the 5000 ms
 * Announce_Interval and gaps beyond it. Starts at 0 or a realistic clock time.
 */
export const announcerSequenceArb: fc.Arbitrary<readonly AnnouncerStep[]> = fc
  .record({
    startMs: fc.constantFrom(0, 1_700_000_000_000),
    runs: fc.array(announcerRunArb, { minLength: 1, maxLength: 8 }),
  })
  .map(({ startMs, runs }) => {
    const steps: AnnouncerStep[] = [];
    let nowMs = startMs;
    for (const run of runs) {
      for (const gap of run.gaps) {
        nowMs += gap;
        steps.push({ want: run.want, nowMs });
      }
    }
    return steps;
  });

function numberIn(min: number, max: number, edges: readonly number[]): fc.Arbitrary<number> {
  return fc
    .oneof(
      fc.constantFrom(...edges),
      fc.integer({ min: Math.ceil(min), max: Math.floor(max) }),
      fc.double({ min, max, noNaN: true }),
    )
    .map((value) => (value === 0 ? 0 : value));
}

/**
 * Valid Settings for the popup's config-dependent texts: demo mode on and off,
 * either calm, mute and phone-window flag, and rateOverrides holding only focusSessionMinutes
 * (0.01..240), demoMultiplier (1..10000) and focusBonus (0..100). The drain and
 * refill rates are never overridden, so the defaults keep passive above
 * intentional and activeConfig uses every drawn value as given.
 */
export const configArb: fc.Arbitrary<Settings> = fc
  .record({
    demoMode: fc.boolean(),
    calmEffects: fc.boolean(),
    muteEffectsSound: fc.boolean(),
    phoneWindow: fc.boolean(),
    focusSessionMinutes: numberIn(0.01, 240, [0.01, 0.5, 1, 25, 240]),
    demoMultiplier: numberIn(1, 10_000, [1, 2.5, 60, 10_000]),
    focusBonus: numberIn(0, 100, [0, 40, 100]),
  })
  .map(
    ({ demoMode, calmEffects, muteEffectsSound, phoneWindow, ...overrides }): Settings => ({
      demoMode,
      calmEffects,
      muteEffectsSound,
      phoneWindow,
      rateOverrides: { ...overrides },
    }),
  );
