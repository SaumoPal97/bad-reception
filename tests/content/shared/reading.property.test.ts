import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { reduceEvent } from '../../../src/background/events';
import { buildReading, type SignalReading } from '../../../src/content/shared/reading';
import { STAGE_THRESHOLDS, stageForSignal, type Stage } from '../../../src/content/shared/stages';
import { settle } from '../../../src/engine/settle';
import { repairState, type StoredState } from '../../../src/engine/state';
import { eventSequenceArb } from '../../background/arbitraries';
import {
  PROPERTY_RUNS,
  clockArb,
  clockNearArb,
  signalArb,
  storedStateArb,
} from '../../engine/arbitraries';

/** A Stored_State as storage hands it back: written as JSON and parsed again. */
function throughStorage(state: StoredState): unknown {
  const stored: unknown = JSON.parse(JSON.stringify(state));
  return stored;
}

interface StateAndClock {
  readonly state: StoredState;
  readonly nowMs: number;
}

/** A valid Stored_State and a clock reading: near its settledAtMs, or any reading at all. */
const stateAndClockArb: fc.Arbitrary<StateAndClock> = storedStateArb.chain((state) =>
  fc.record({
    state: fc.constant(state),
    nowMs: fc.oneof(clockNearArb(state.settledAtMs), clockArb),
  }),
);

/**
 * Asserts that the reading a content script builds from a Stored_State at a
 * clock reading has the signal the service worker would store if it settled
 * that state at the same reading (a tick only settles), and its stage.
 */
function expectContentMatchesWorker(
  contentState: StoredState,
  workerState: StoredState,
  nowMs: number,
): void {
  const reading = buildReading(contentState, nowMs);
  const stored = reduceEvent(workerState, { kind: 'tick' }, nowMs).state.signal;
  expect(reading.signal).toBe(stored);
  expect(reading.signal).toBe(settle(workerState, nowMs).signal);
  expect(reading.stage).toBe(stageForSignal(stored));
}

describe('Property 9: a content projection equals the stored projection', () => {
  // Feature: extension-shell, Property 9: A content projection equals the stored projection
  // Validates: Requirements 13.2, 13.3
  it('buildReading has the signal the worker stores when it settles then', () => {
    fc.assert(
      fc.property(stateAndClockArb, ({ state, nowMs }) => {
        expectContentMatchesWorker(state, state, nowMs);
        // The content script reads the state from storage and repairs it.
        expectContentMatchesWorker(repairState(throughStorage(state), nowMs), state, nowMs);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: extension-shell, Property 9: A content projection equals the stored projection
  // (after any event sequence, the state the worker last stored, read back and
  // repaired by a content script, projects to the worker's tick at any later reading)
  // Validates: Requirements 13.2, 13.3
  it('after any event sequence, the stored state projects to the worker tick', () => {
    fc.assert(
      fc.property(
        eventSequenceArb.chain(({ state, steps }) => {
          const lastMs = steps.at(-1)?.nowMs ?? state.settledAtMs;
          return fc.record({
            state: fc.constant(state),
            steps: fc.constant(steps),
            readAtMs: fc.oneof(clockNearArb(lastMs), clockArb),
          });
        }),
        ({ state, steps, readAtMs }) => {
          // The worker repairs what storage holds, handles the event and writes the result.
          let stored: unknown = throughStorage(state);
          for (const { event, nowMs } of steps) {
            stored = throughStorage(reduceEvent(repairState(stored, nowMs), event, nowMs).state);
          }
          const contentState = repairState(stored, readAtMs);
          const workerState = repairState(stored, readAtMs);
          expectContentMatchesWorker(contentState, workerState, readAtMs);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

/**
 * The stageProgress the design states for a signal in a stage:
 * (upper - signal) / (upper - lower) with the stage's bounds from
 * STAGE_THRESHOLDS (100 above stage 0, 0 below stage 4), and 0 for stage 5.
 */
function expectedProgress(signal: number, stage: Stage): number {
  if (stage === 5) {
    return 0;
  }
  const edges: readonly number[] = [100, ...STAGE_THRESHOLDS, 0];
  const upper = edges[stage];
  const lower = edges[stage + 1];
  if (upper === undefined || lower === undefined) {
    throw new Error(`no bounds for stage ${String(stage)}`);
  }
  return (upper - signal) / (upper - lower);
}

/**
 * The reading for a state whose settled signal is exactly the given value: no
 * tabs, no focus session, read at settledAtMs, so no time passes and nothing
 * changes the signal.
 */
function readingAtSignal(state: StoredState, signal: number): SignalReading {
  const controlled: StoredState = {
    ...state,
    signal,
    tabs: {},
    focus: null,
    focusAbandonedBy: null,
  };
  return buildReading(controlled, controlled.settledAtMs);
}

/** Replaces -0 with 0, as a stored signal never is -0. */
function noNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/** A signal in 0..100, stage boundaries over-represented, never -0. */
const storedSignalArb: fc.Arbitrary<number> = signalArb.map(noNegativeZero);

describe('Property 10: stage progress is bounded and monotone', () => {
  // Feature: extension-shell, Property 10: Stage progress is bounded and monotone
  // Validates: Requirements 13.6, 13.7, 13.8
  it('for any state and clock, progress is in 0..1 and follows the stage bounds', () => {
    fc.assert(
      fc.property(stateAndClockArb, ({ state, nowMs }) => {
        const reading = buildReading(state, nowMs);
        expect(Number.isFinite(reading.stageProgress)).toBe(true);
        expect(reading.stageProgress).toBeGreaterThanOrEqual(0);
        expect(reading.stageProgress).toBeLessThanOrEqual(1);
        expect(reading.stage).toBe(stageForSignal(reading.signal));
        expect(reading.stageProgress).toBe(expectedProgress(reading.signal, reading.stage));
        if (reading.stage === 5) {
          expect(reading.stageProgress).toBe(0);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: extension-shell, Property 10: Stage progress is bounded and monotone
  // (a lower signal never gives a lower stage, and within one stage never a
  // lower stageProgress, so (stage, stageProgress) never goes back as signal falls)
  // Validates: Requirements 13.6, 13.7, 13.8
  it('as the signal falls, (stage, progress) never goes back', () => {
    fc.assert(
      fc.property(storedStateArb, storedSignalArb, storedSignalArb, (state, a, b) => {
        const higher = Math.max(a, b);
        const lower = Math.min(a, b);
        const fromHigher = readingAtSignal(state, higher);
        const fromLower = readingAtSignal(state, lower);
        expect(fromHigher.signal).toBe(higher);
        expect(fromLower.signal).toBe(lower);
        expect(fromLower.stage).toBeGreaterThanOrEqual(fromHigher.stage);
        if (fromLower.stage === fromHigher.stage) {
          expect(fromLower.stageProgress).toBeGreaterThanOrEqual(fromHigher.stageProgress);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
