import * as fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  STAGE_ANNOUNCE_INTERVAL_MS,
  announceStage,
  startStageAnnouncer,
  type StageAnnouncerState,
} from '../../src/demo/announcer';
import { STAGE_NAMES } from '../../src/demo/page-model';
import { PROPERTY_RUNS, announceSequenceArb, type AnnounceCall } from './arbitraries';

const runs = { numRuns: PROPERTY_RUNS };

const STAGE_TEXTS: readonly string[] = STAGE_NAMES.map((name) => `Stage: ${name}`);

/** A text: one of the six stage texts, the empty start text, or any string. */
const textArb: fc.Arbitrary<string> = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom('', ...STAGE_TEXTS) },
  { weight: 1, arbitrary: fc.string() },
);

/** A stored change time: never changed (-Infinity), NaN, or any finite reading. */
const changedAtArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(-Infinity, NaN, 0, -0, 16.7, 1_000_000),
  fc.double({ min: -1e12, max: 1e12, noNaN: true }),
);

/** Any Stage_Announcer state, including the fresh one from startStageAnnouncer. */
const stateArb: fc.Arbitrary<StageAnnouncerState> = fc.oneof(
  fc.constant(null).map(() => startStageAnnouncer()),
  fc.record({ text: textArb, changedAtMs: changedAtArb }),
);

/** Offsets from the stored change time that probe both sides of the interval. */
const offsetArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(-1, 0, 1, 999, 999.999, 1000, 1000.001, 1001),
  fc.double({ min: -5000, max: 5000, noNaN: true }),
);

/** The frame time: any value (NaN and ±Infinity included), or the change time plus an offset. */
const nowArb = fc.oneof(
  fc
    .oneof(fc.constantFrom(NaN, Infinity, -Infinity, 0, -0), fc.double())
    .map((nowMs) => ({ kind: 'any' as const, nowMs })),
  offsetArb.map((offsetMs) => ({ kind: 'offset' as const, offsetMs })),
);

/** The rule of Requirement 16.4 for one call; a never-changed state counts as the interval passed. */
function expectedChange(state: StageAnnouncerState, want: string, nowMs: number): boolean {
  if (want === state.text) return false;
  if (!Number.isFinite(nowMs)) return false;
  if (state.changedAtMs === -Infinity) return true;
  return nowMs - state.changedAtMs >= STAGE_ANNOUNCE_INTERVAL_MS;
}

interface Replay {
  /** The live region text after each call, written only when `changed` is true. */
  readonly regionAfter: readonly string[];
  /** The state's text after each call. */
  readonly textAfter: readonly string[];
  /** The call indices at which the Stage_Announcer changed the live region. */
  readonly changeIndices: readonly number[];
}

/** Feeds the calls to the Stage_Announcer from startStageAnnouncer, as the page does each frame. */
function replay(calls: readonly AnnounceCall[]): Replay {
  let state = startStageAnnouncer();
  let region = '';
  const regionAfter: string[] = [];
  const textAfter: string[] = [];
  const changeIndices: number[] = [];
  calls.forEach((call, index) => {
    const result = announceStage(state, call.want, call.nowMs);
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

/** The first index from which every remaining call wants the same text. */
function lastRunStart(calls: readonly AnnounceCall[]): number {
  let start = calls.length - 1;
  while (start > 0 && calls[start - 1]?.want === calls[start]?.want) start -= 1;
  return start;
}

describe('the Stage_Announcer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // Feature: try-it-page, Property 9: The Stage_Announcer is throttled and ends on the current stage
  // Validates: Requirements 16.4
  it('Property 9: one call changes exactly when the text differs, the time is finite and the interval has passed', () => {
    fc.assert(
      fc.property(stateArb, textArb, nowArb, (state, want, now) => {
        const nowMs = now.kind === 'any' ? now.nowMs : state.changedAtMs + now.offsetMs;
        const frozen = Object.freeze({ ...state });
        const banned = (): never => {
          throw new Error('the Stage_Announcer read a clock or random source');
        };
        vi.spyOn(Date, 'now').mockImplementation(banned);
        vi.spyOn(Math, 'random').mockImplementation(banned);
        vi.spyOn(performance, 'now').mockImplementation(banned);

        const result = announceStage(frozen, want, nowMs);
        const again = announceStage(frozen, want, nowMs);
        vi.restoreAllMocks();

        expect(result.changed).toBe(expectedChange(frozen, want, nowMs));
        if (result.changed) {
          expect(result.state.text).toBe(want);
          expect(Object.is(result.state.changedAtMs, nowMs)).toBe(true);
        } else {
          expect(result.state).toBe(frozen);
        }
        expect(again).toEqual(result);
        expect(frozen).toEqual(state);
      }),
      runs,
    );
  });

  // Feature: try-it-page, Property 9: The Stage_Announcer is throttled and ends on the current stage
  // Validates: Requirements 16.4
  it('Property 9: the first call from startStageAnnouncer with a finite time always changes', () => {
    fc.assert(
      fc.property(
        textArb,
        fc.double({ noNaN: true, noDefaultInfinity: true }),
        (want, nowMs) => {
          fc.pre(want !== '');
          const result = announceStage(startStageAnnouncer(), want, nowMs);
          expect(result.changed).toBe(true);
          expect(result.state.text).toBe(want);
          expect(Object.is(result.state.changedAtMs, nowMs)).toBe(true);
        },
      ),
      runs,
    );
  });

  // Feature: try-it-page, Property 9: The Stage_Announcer is throttled and ends on the current stage
  // Validates: Requirements 16.4
  it('Property 9: over a sequence, changes are at least 1000 ms apart and the region ends on the wanted text', () => {
    fc.assert(
      fc.property(announceSequenceArb, (calls) => {
        const { regionAfter, textAfter, changeIndices } = replay(calls);
        const timeAt = (index: number): number => calls[index]?.nowMs ?? NaN;

        // The first call always changes, and the live region mirrors the state.
        expect(changeIndices[0]).toBe(0);
        expect(regionAfter).toEqual(textAfter);

        // Successive changes are at least the interval apart.
        for (let k = 1; k < changeIndices.length; k += 1) {
          const gap = timeAt(changeIndices[k] ?? -1) - timeAt(changeIndices[k - 1] ?? -1);
          expect(gap).toBeGreaterThanOrEqual(STAGE_ANNOUNCE_INTERVAL_MS);
        }

        // Ends on the current stage, by call index: for each call i from which every later
        // call wants the same T, with c the time of the last change at a call before i
        // (-Infinity if none), every call j >= i whose time is at or after the time of i
        // and at least the interval after c leaves T in the region. The interval is checked
        // as time(j) - c, the subtraction announceStage makes: c + 1000 can round below the
        // exact sum for large fractional frame times, so time(j) >= c + 1000 does not imply
        // time(j) - c >= 1000.
        const settleFrom = lastRunStart(calls);
        const wanted = calls[settleFrom]?.want;
        for (let i = settleFrom; i < calls.length; i += 1) {
          const before = changeIndices.filter((index) => index < i);
          const lastBefore = before[before.length - 1];
          const c = lastBefore === undefined ? -Infinity : timeAt(lastBefore);
          for (let j = i; j < calls.length; j += 1) {
            if (timeAt(j) >= timeAt(i) && timeAt(j) - c >= STAGE_ANNOUNCE_INTERVAL_MS) {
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
