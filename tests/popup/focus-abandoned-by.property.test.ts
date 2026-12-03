import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { reduceEvent, type Event } from '../../src/background/events';
import type { FocusSession } from '../../src/engine/focus';
import { settle } from '../../src/engine/settle';
import { repairState, type FocusAbandonedBy, type StoredState } from '../../src/engine/state';
import { eventArb, eventSequenceArb, type EventSequence } from '../background/arbitraries';
import {
  PROPERTY_RUNS,
  clockArb,
  junkValueArb,
  runningStateArb,
  storedStateArb,
} from './arbitraries';

const runs = { numRuns: PROPERTY_RUNS };

/** How the crafted case replaces the state's focus: kept as generated, null, or each status. */
type FocusKind = 'keep' | 'null' | FocusSession['status'];

const FOCUS_KINDS: readonly FocusKind[] = ['keep', 'null', 'running', 'completed', 'abandoned'];

/** The two values repair may keep, the null it falls back to, and near misses of each. */
const abandonedByValueArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.constantFrom<unknown>(
    'cancel',
    'tracked-site',
    null,
    undefined,
    'other',
    'CANCEL',
    'Cancel',
    'tracked_site',
    'tracked site',
    '',
    0,
    1,
    true,
    false,
    NaN,
  ),
  fc.anything(),
);

/**
 * One input to repairState:
 * - `valid`: a valid Stored_State, which repair must return unchanged;
 * - `crafted`: a valid state whose focus is set to each kind and whose
 *   focusAbandonedBy is missing or set to any value, with the exact expected reason;
 * - `junk`: any value repair may meet, where only the invariant is checked.
 */
type RepairCase =
  | { readonly kind: 'valid'; readonly state: StoredState }
  | {
      readonly kind: 'crafted';
      readonly value: unknown;
      readonly focus: FocusSession | null;
      readonly expected: FocusAbandonedBy;
    }
  | { readonly kind: 'junk'; readonly value: unknown };

function craftFocus(state: StoredState, kind: FocusKind): FocusSession | null {
  if (kind === 'keep') {
    return state.focus;
  }
  if (kind === 'null') {
    return null;
  }
  if (state.focus !== null) {
    return { ...state.focus, status: kind };
  }
  return { status: kind, startedAtMs: state.settledAtMs, lengthMs: 1_500_000 };
}

function expectedReason(focus: FocusSession | null, value: unknown): FocusAbandonedBy {
  if (focus === null || focus.status !== 'abandoned') {
    return null;
  }
  return value === 'cancel' || value === 'tracked-site' ? value : null;
}

const craftedCaseArb: fc.Arbitrary<RepairCase> = fc
  .record({
    state: storedStateArb,
    focusKind: fc.constantFrom(...FOCUS_KINDS),
    present: fc.boolean(),
    abandonedBy: abandonedByValueArb,
  })
  .map(({ state, focusKind, present, abandonedBy }): RepairCase => {
    const focus = craftFocus(state, focusKind);
    const value: { [key: string]: unknown } = { ...state, focus };
    if (present) {
      value.focusAbandonedBy = abandonedBy;
    } else {
      delete value.focusAbandonedBy;
    }
    return {
      kind: 'crafted',
      value,
      focus,
      expected: present ? expectedReason(focus, abandonedBy) : null,
    };
  });

const repairCaseArb: fc.Arbitrary<RepairCase> = fc.oneof(
  storedStateArb.map((state): RepairCase => ({ kind: 'valid', state })),
  craftedCaseArb,
  junkValueArb.map((value): RepairCase => ({ kind: 'junk', value })),
);

/**
 * A valid Stored_State whose focus is an abandoned session with each reason
 * (cancel, tracked-site or null), keeping the drawn session's times when there is one.
 */
const abandonedStateArb: fc.Arbitrary<StoredState> = fc
  .record({
    state: storedStateArb,
    reason: fc.constantFrom<FocusAbandonedBy>('cancel', 'tracked-site', null),
  })
  .map(
    ({ state, reason }): StoredState => ({
      ...state,
      focus: craftFocus(state, 'abandoned'),
      focusAbandonedBy: reason,
    }),
  );

/** Valid Stored_States as drawn, plus ones forced to an abandoned session with each reason. */
const settleStateArb: fc.Arbitrary<StoredState> = fc.oneof(storedStateArb, abandonedStateArb);

/** The field is present, holds one of its three values, and is null unless focus is abandoned. */
function expectReasonInvariant(state: StoredState): void {
  expect(state.version).toBe(1);
  expect(Object.hasOwn(state, 'focusAbandonedBy')).toBe(true);
  expect([null, 'cancel', 'tracked-site']).toContain(state.focusAbandonedBy);
  if (state.focus === null || state.focus.status !== 'abandoned') {
    expect(state.focusAbandonedBy).toBeNull();
  }
}

/** Survives structuredClone and a JSON round trip unchanged, and is a fixed point of repair. */
function expectRoundTripsAndStable(state: StoredState, laterMs: number): void {
  const cloned: unknown = structuredClone(state);
  const parsed: unknown = JSON.parse(JSON.stringify(state));
  expect(cloned).toEqual(state);
  expect(parsed).toEqual(state);
  const again = repairState(state, laterMs);
  expect(again).toEqual(state);
  expect(again).not.toBe(state);
}

/**
 * Event sequences for the reducer: eventSequenceArb as drawn (non-decreasing
 * clock readings, sometimes starting before settledAtMs), the same with the
 * start state forced to a running session so the first cancel-focus or Viewing
 * report abandons it, and a running start state with any clock readings
 * (NaN, infinities, backward jumps).
 */
const reducerSequenceArb: fc.Arbitrary<EventSequence> = fc.oneof(
  eventSequenceArb,
  eventSequenceArb.map(
    ({ state, steps }): EventSequence => ({
      state: {
        ...state,
        focus: {
          status: 'running',
          startedAtMs: state.focus === null ? state.settledAtMs : state.focus.startedAtMs,
          lengthMs: state.focus === null ? 1_500_000 : state.focus.lengthMs,
        },
        focusAbandonedBy: null,
      },
      steps,
    }),
  ),
  fc.record({
    state: runningStateArb,
    steps: fc.array(fc.record({ event: eventArb, nowMs: clockArb }), { maxLength: 30 }),
  }),
);

function isRunningSession(focus: FocusSession | null): boolean {
  return focus !== null && focus.status === 'running';
}

/** A visible passive or intentional report for a tab id the reducer accepts. */
function isViewingReport(event: Event): boolean {
  return (
    event.kind === 'report' &&
    event.visible &&
    event.intent !== 'untracked' &&
    Number.isSafeInteger(event.tabId) &&
    event.tabId >= 0
  );
}

/**
 * The reason one event must leave, given the settled state it is applied to:
 * cancel when cancel-focus abandons a running session, tracked-site when a
 * Viewing report does, null when start-focus starts a session, and otherwise
 * the settled value.
 */
function expectedAfterEvent(settled: StoredState, event: Event): FocusAbandonedBy {
  const running = isRunningSession(settled.focus);
  if (event.kind === 'cancel-focus' && running) {
    return 'cancel';
  }
  if (isViewingReport(event) && running) {
    return 'tracked-site';
  }
  if (event.kind === 'start-focus' && !running) {
    return null;
  }
  return settled.focusAbandonedBy;
}

describe('focusAbandonedBy in the Stored_State', () => {
  // Feature: popup, Property 15: The amended state repairs, round-trips and stays idempotent
  // Validates: Requirements 18.1, 18.6, 18.8
  it('Property 15: the amended state repairs, round-trips and stays idempotent', () => {
    fc.assert(
      fc.property(repairCaseArb, clockArb, clockArb, (repairCase, nowMs, laterMs) => {
        const input = repairCase.kind === 'valid' ? repairCase.state : repairCase.value;
        const repaired = repairState(input, nowMs);

        expectReasonInvariant(repaired);
        if (repairCase.kind === 'valid') {
          expect(repaired).toEqual(repairCase.state);
          expectRoundTripsAndStable(repairCase.state, laterMs);
        }
        if (repairCase.kind === 'crafted') {
          expect(repaired.focus).toEqual(repairCase.focus);
          expect(repaired.focusAbandonedBy).toBe(repairCase.expected);
        }
        expectRoundTripsAndStable(repaired, laterMs);
      }),
      runs,
    );
  });

  // Feature: popup, Property 14: Settling preserves the abandonment reason
  // Validates: Requirements 18.5
  it('Property 14: settling preserves the abandonment reason', () => {
    fc.assert(
      fc.property(settleStateArb, clockArb, (state, nowMs) => {
        const before = structuredClone(state);
        const settled = settle(state, nowMs);

        expect(settled.focusAbandonedBy).toBe(state.focusAbandonedBy);
        expect(state).toEqual(before);
      }),
      runs,
    );
  });

  // Feature: popup, Property 13: The reducer records why, and only while abandoned
  // Validates: Requirements 18.2, 18.3, 18.4, 18.7
  it('Property 13: the reducer records why, and only while abandoned', () => {
    fc.assert(
      fc.property(reducerSequenceArb, ({ state, steps }) => {
        let current = state;
        for (const { event, nowMs } of steps) {
          const settled = settle(current, nowMs);
          const wasRunning = isRunningSession(settled.focus);
          const next = reduceEvent(current, event, nowMs).state;

          expectReasonInvariant(next);
          expect(next.focusAbandonedBy).toBe(expectedAfterEvent(settled, event));
          if (wasRunning && (event.kind === 'cancel-focus' || isViewingReport(event))) {
            expect(next.focus?.status).toBe('abandoned');
          }
          if (event.kind === 'start-focus' && !wasRunning) {
            expect(next.focus?.status).toBe('running');
          }
          current = next;
        }
      }),
      runs,
    );
  });
});
