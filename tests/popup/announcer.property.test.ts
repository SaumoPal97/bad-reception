import * as fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ANNOUNCE_INTERVAL_MS,
  announce,
  startAnnouncer,
  type AnnouncerState,
} from '../../src/popup/announcer';
import { PROPERTY_RUNS, announcerSequenceArb, clockArb, type AnnouncerStep } from './arbitraries';

const runs = { numRuns: PROPERTY_RUNS };

const TEXTS = [
  '',
  'Signal 100 of 100, Clear',
  'Signal 79 of 100, Weak',
  'Signal 42 of 100, Poor',
  'Signal 0 of 100, Off-air',
] as const;

/** A text: one of the real Announce_Texts, the empty start text, or any string. */
const textArb: fc.Arbitrary<string> = fc.oneof(fc.constantFrom(...TEXTS), fc.string());

/** A stored change time: never changed (-Infinity), NaN, or any clock reading. */
const changedAtArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(-Infinity, NaN),
  clockArb,
);

/** Any Announcer state, including the fresh one from startAnnouncer. */
const stateArb: fc.Arbitrary<AnnouncerState> = fc.oneof(
  fc.constant(null).map(() => startAnnouncer()),
  fc.record({ text: textArb, changedAtMs: changedAtArb }),
);

/** Offsets from the stored change time that probe both sides of the interval. */
const offsetArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(-1, 0, 1, 4999, 4999.999, 5000, 5000.001, 5001),
  fc.double({ min: -10_000, max: 20_000, noNaN: true }),
);

/** The clock: any reading, or the stored change time plus an offset near the interval. */
const nowArb = fc.oneof(
  clockArb.map((nowMs) => ({ kind: 'any' as const, nowMs })),
  offsetArb.map((offsetMs) => ({ kind: 'offset' as const, offsetMs })),
);

/** The rule of Requirement 16.3, with a never-changed state counting as the interval passed. */
function expectedChange(state: AnnouncerState, want: string, nowMs: number): boolean {
  if (want === state.text) return false;
  if (state.changedAtMs === -Infinity) return true;
  return nowMs - state.changedAtMs >= ANNOUNCE_INTERVAL_MS;
}

interface Replay {
  /** The Live_Region text after each step, written only when `changed` is true. */
  readonly regionAfter: readonly string[];
  /** The state's text after each step. */
  readonly textAfter: readonly string[];
  /** The step indices at which the Announcer changed the Live_Region. */
  readonly changeIndices: readonly number[];
}

/** Feeds the steps to the Announcer from startAnnouncer, as the Popup_Controller does. */
function replay(steps: readonly AnnouncerStep[]): Replay {
  let state = startAnnouncer();
  let region = '';
  const regionAfter: string[] = [];
  const textAfter: string[] = [];
  const changeIndices: number[] = [];
  steps.forEach((step, index) => {
    const result = announce(state, step.want, step.nowMs);
    if (result.changed) {
      region = result.state.text;
      changeIndices.push(index);
    }
    state = result.state;
    regionAfter.push(region);
    textAfter.push(state.text);
  });
  return { regionAfter, textAfter, changeIndices };
}

/** The first index from which every remaining step wants the same text. */
function lastRunStart(steps: readonly AnnouncerStep[]): number {
  let start = steps.length - 1;
  while (start > 0 && steps[start - 1]?.want === steps[start]?.want) start -= 1;
  return start;
}

describe('the Announcer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Feature: popup, Property 11: The Announcer throttles and eventually settles
  // Validates: Requirements 16.3, 16.6
  it('Property 11: one call changes exactly when the text differs and the interval has passed', () => {
    fc.assert(
      fc.property(stateArb, textArb, nowArb, (state, want, now) => {
        const nowMs = now.kind === 'any' ? now.nowMs : state.changedAtMs + now.offsetMs;
        const frozen = Object.freeze({ ...state });
        const banned = (): never => {
          throw new Error('the Announcer read a clock or random source');
        };
        vi.spyOn(Date, 'now').mockImplementation(banned);
        vi.spyOn(Math, 'random').mockImplementation(banned);

        const result = announce(frozen, want, nowMs);
        const again = announce(frozen, want, nowMs);
        vi.restoreAllMocks();

        expect(result.changed).toBe(expectedChange(frozen, want, nowMs));
        if (result.changed) {
          expect(result.state).toEqual({ text: want, changedAtMs: nowMs });
        } else {
          expect(result.state).toBe(frozen);
        }
        expect(again).toEqual(result);
        expect(frozen).toEqual(state);
      }),
      runs,
    );
  });

  // Feature: popup, Property 11: The Announcer throttles and eventually settles
  // Validates: Requirements 16.3
  it('Property 11: the first call from startAnnouncer always changes, at any clock reading', () => {
    fc.assert(
      fc.property(textArb, clockArb, (want, nowMs) => {
        fc.pre(want !== '');
        const result = announce(startAnnouncer(), want, nowMs);
        expect(result.changed).toBe(true);
        expect(result.state.text).toBe(want);
        expect(Object.is(result.state.changedAtMs, nowMs)).toBe(true);
      }),
      runs,
    );
  });

  // Feature: popup, Property 11: The Announcer throttles and eventually settles
  // Validates: Requirements 16.4, 16.5
  it('Property 11: over a sequence, changes are an interval apart and the wanted text settles', () => {
    fc.assert(
      fc.property(announcerSequenceArb, (steps) => {
        const { regionAfter, textAfter, changeIndices } = replay(steps);
        const timeAt = (index: number): number => steps[index]?.nowMs ?? NaN;

        // The first reading always changes, and the Live_Region mirrors the state.
        expect(changeIndices[0]).toBe(0);
        expect(regionAfter).toEqual(textAfter);

        // Requirement 16.4: successive changes are at least the interval apart.
        for (let k = 1; k < changeIndices.length; k += 1) {
          const gap = timeAt(changeIndices[k] ?? -1) - timeAt(changeIndices[k - 1] ?? -1);
          expect(gap).toBeGreaterThanOrEqual(ANNOUNCE_INTERVAL_MS);
        }

        // Requirement 16.5, by step index: for each step i from which every later step
        // wants the same T, with c the time of the last change at a step before i
        // (-Infinity if none), every step j >= i whose clock is at or after the time of i
        // and at least the interval after c leaves T in the Live_Region. The interval is
        // checked as time(j) - c, the subtraction the Announcer makes: c + interval can
        // round below the exact sum for fractional clock readings, so time(j) >= c +
        // interval does not imply time(j) - c >= interval.
        const settleFrom = lastRunStart(steps);
        const wanted = steps[settleFrom]?.want;
        for (let i = settleFrom; i < steps.length; i += 1) {
          const before = changeIndices.filter((index) => index < i);
          const lastBefore = before[before.length - 1];
          const c = lastBefore === undefined ? -Infinity : timeAt(lastBefore);
          for (let j = i; j < steps.length; j += 1) {
            if (timeAt(j) >= timeAt(i) && timeAt(j) - c >= ANNOUNCE_INTERVAL_MS) {
              expect(regionAfter[j]).toBe(wanted);
            }
          }
        }

        // Once T is in place it stays: no change after it while T is still wanted.
        const settledAt = regionAfter.findIndex(
          (text, index) => index >= settleFrom && text === wanted,
        );
        if (settledAt !== -1) {
          expect(changeIndices.every((index) => index <= settledAt)).toBe(true);
        }
      }),
      runs,
    );
  });
});
