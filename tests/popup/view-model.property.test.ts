import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stageForSignal } from '../../src/content/shared/stages';
import { STALE_LIMIT_MS, combinedContextAt, settle } from '../../src/engine/settle';
import {
  activeConfig,
  repairState,
  type FocusAbandonedBy,
  type StoredState,
  type TabEntry,
} from '../../src/engine/state';
import { countdownSeconds } from '../../src/popup/text';
import { buildView, type ViewModel } from '../../src/popup/view-model';
import {
  PROPERTY_RUNS,
  clockArb,
  configArb,
  junkValueArb,
  popupSignalArb,
  runningStateArb,
  storedStateArb,
} from './arbitraries';

const runs = { numRuns: PROPERTY_RUNS };

/**
 * A valid Stored_State: drawn directly, or produced by repairState from any
 * junk value at any clock reading (including NaN and infinities).
 */
const validStateArb: fc.Arbitrary<StoredState> = fc.oneof(
  storedStateArb,
  fc
    .record({ junk: junkValueArb, repairAtMs: clockArb })
    .map(({ junk, repairAtMs }) => repairState(junk, repairAtMs)),
);

/** A valid Stored_State, or undefined for "not read from storage yet". */
const maybeStateArb: fc.Arbitrary<StoredState | undefined> = fc.oneof(
  fc.constant(undefined),
  validStateArb,
);

/**
 * A valid Stored_State that projects to exactly `signal` when viewed at its own
 * settledAtMs: no tabs and no focus session, so zero time passes, nothing
 * drains and no focus bonus is added. Every other field comes from `base`.
 */
function stateWithSignal(base: StoredState, signal: number): StoredState {
  return { ...base, signal, tabs: {}, focus: null, focusAbandonedBy: null };
}

/** The Bar_Count the View_Builder gives for a state that projects to `signal`. */
function barsFor(base: StoredState, signal: number): number {
  const state = stateWithSignal(base, signal);
  return buildView(state, state.settledAtMs).barCount;
}

/** The Stage_Names of stages 0 to 5, written out here independently of text.ts. */
const EXPECTED_STAGE_NAMES = ['Clear', 'Weak', 'Poor', 'Bad', 'Failing', 'Off-air'] as const;

/** The whole number design Property 4 says the popup shows for a projected signal P. */
function expectedShown(projected: number): number {
  if (projected === 0) {
    return 0;
  }
  if (projected > 0 && projected < 1) {
    return 1;
  }
  return Math.floor(projected);
}

/** Checks every Property 4 clause for a view built from a state that projects to `projected`. */
function expectShownFrom(view: ViewModel, projected: number): void {
  const shown = view.displayedSignal;
  expect(Number.isInteger(shown)).toBe(true);
  expect(Object.is(shown, -0)).toBe(false);
  expect(shown).toBeGreaterThanOrEqual(0);
  expect(shown).toBeLessThanOrEqual(100);
  expect(shown).toBe(expectedShown(projected));

  const stage = stageForSignal(shown);
  expect(stage).toBe(stageForSignal(projected));
  expect(view.signalText).toBe(`Signal ${String(shown)} of 100`);
  expect(view.stageName).toBe(EXPECTED_STAGE_NAMES[stage]);
  expect(view.barCount).toBe(5 - stage);
}

/**
 * Returns the path of the first value that is not plain data, or null when
 * every value is a string, a finite number, a boolean, null, or a plain object
 * (prototype Object.prototype) of such values.
 */
function firstNonPlainPath(value: unknown, path: string): string | null {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? null : path;
  }
  if (typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) {
    return path;
  }
  for (const [key, field] of Object.entries(value)) {
    const bad = firstNonPlainPath(field, `${path}.${key}`);
    if (bad !== null) {
      return bad;
    }
  }
  return null;
}

type Activity = 'passive' | 'intentional' | 'away';

/** The Requirement 7 sentence for an Activity and a projected signal, written out literally. */
function expectedActivityText(activity: Activity, projected: number): string {
  if (activity === 'passive' || activity === 'intentional') {
    if (expectedShown(projected) === 0) {
      return 'No signal left: the site is off the air and blocked until signal returns. It refills while you are away from tracked sites.';
    }
    return activity === 'passive'
      ? 'Draining fast: a feed, Short or autoplay is on screen.'
      : 'Draining slowly: a video you chose is on screen.';
  }
  return projected < 100
    ? 'Refilling while you are away from tracked sites.'
    : 'Full signal. Nothing is draining.';
}

/** A tab entry to build: its context and how many ms before settledAtMs it last reported. */
interface CraftedTab {
  readonly context: TabEntry['context'];
  readonly offsetMs: number;
}

const tabContextArb: fc.Arbitrary<TabEntry['context']> = fc.constantFrom<TabEntry['context']>(
  'passive',
  'intentional',
);

/** Still counted at settledAtMs: reported less than STALE_LIMIT_MS before it. */
const freshOffsetArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, 1, STALE_LIMIT_MS - 1),
  fc.integer({ min: 0, max: STALE_LIMIT_MS - 1 }),
);

/** No longer counted at settledAtMs: reported STALE_LIMIT_MS or more before it. */
const staleOffsetArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(STALE_LIMIT_MS, STALE_LIMIT_MS + 1),
  fc.integer({ min: STALE_LIMIT_MS, max: 10 * STALE_LIMIT_MS }),
);

const staleTabsArb: fc.Arbitrary<CraftedTab[]> = fc.array(
  fc.record({ context: tabContextArb, offsetMs: staleOffsetArb }),
  { maxLength: 3 },
);

/**
 * Tabs whose Combined_Context at settledAtMs is `activity`: passive has at
 * least one fresh passive tab; intentional has fresh tabs that are all
 * intentional; away has no fresh tab. Each may also hold stale tabs of any
 * context, and the deciding tab sits at any position.
 */
function craftedTabsArb(activity: Activity): fc.Arbitrary<CraftedTab[]> {
  if (activity === 'away') {
    return staleTabsArb;
  }
  const decidingContext: TabEntry['context'] = activity;
  const freshContextArb: fc.Arbitrary<TabEntry['context']> =
    activity === 'passive' ? tabContextArb : fc.constant<TabEntry['context']>('intentional');
  return fc
    .record({
      deciding: freshOffsetArb.map(
        (offsetMs): CraftedTab => ({ context: decidingContext, offsetMs }),
      ),
      fresh: fc.array(fc.record({ context: freshContextArb, offsetMs: freshOffsetArb }), {
        maxLength: 2,
      }),
      stale: staleTabsArb,
      position: fc.nat(),
    })
    .map(({ deciding, fresh, stale, position }) => {
      const others = [...fresh, ...stale];
      const at = position % (others.length + 1);
      return [...others.slice(0, at), deciding, ...others.slice(at)];
    });
}

/** A crafted case: the Activity it must give, its tabs, a signal and an integer settledAtMs. */
const craftedActivityArb = fc
  .constantFrom<Activity>('passive', 'intentional', 'away')
  .chain((activity) =>
    fc.record({
      activity: fc.constant(activity),
      tabs: craftedTabsArb(activity),
      signal: fc.oneof(popupSignalArb, fc.constantFrom(0, 100)),
      settledAtMs: fc.oneof(
        fc.constant(1_700_000_000_000),
        // Whole seconds up to about 2033, so every offset subtracts exactly.
        fc.integer({ min: 0, max: 2_000_000_000 }).map((seconds) => seconds * 1000),
      ),
    }),
  );

/** The Requirement 8 texts, written out literally here independently of text.ts. */
const CANCEL_LABEL = 'Cancel focus session';
const CANCEL_HINT = 'Opening a tracked site before the session ends abandons it.';
const AWAY_HINT = 'Stay away from tracked sites until the session ends to get signal back.';

/** The glossary's Session_Length_Text: "N-minute" for whole minutes, else "N-second". */
function expectedSessionLengthText(lengthMs: number): string {
  if (lengthMs % 60_000 === 0) {
    return `${String(lengthMs / 60_000)}-minute`;
  }
  return `${String(Math.ceil(lengthMs / 1000))}-second`;
}

/** Checks every Property 6 clause for a view built from a state whose projection is `projected`. */
function expectFocusFrom(view: ViewModel, projected: StoredState): void {
  // 8.1, 8.2: exactly one action, cancel exactly while the projected session runs.
  const running = projected.focus?.status === 'running';
  expect(['start', 'cancel']).toContain(view.focusAction);
  expect(view.focusAction).toBe(running ? 'cancel' : 'start');

  if (running) {
    // 8.4, 8.10
    expect(view.focusLabel).toBe(CANCEL_LABEL);
    expect(view.focusHint).toBe(CANCEL_HINT);
    return;
  }

  // 8.3: the length a start-focus would give now, computed as the View_Builder does.
  const config = activeConfig(projected.settings);
  const demoMode = projected.settings.demoMode;
  const fullLengthMs = config.focusSessionMinutes * 60_000;
  const lengthMs = demoMode ? fullLengthMs / config.demoMultiplier : fullLengthMs;
  expect(view.focusLabel).toBe(`Start ${expectedSessionLengthText(lengthMs)} focus session`);

  // 8.8, 8.9
  expect(view.focusHint).toBe(
    demoMode
      ? `Demo mode: a ${String(config.focusSessionMinutes)}-minute session runs in ${String(Math.ceil(lengthMs / 1000))} seconds.`
      : AWAY_HINT,
  );
}

/** A focus case to build: a state and the clock reading to view it at. */
interface FocusCase {
  readonly state: StoredState;
  readonly nowMs: number;
}

/**
 * A running session that starts at settledAtMs and is viewed at settledAtMs,
 * so it is still running in the projection, under any popup settings.
 */
const runningCaseArb: fc.Arbitrary<FocusCase> = fc
  .record({ base: runningStateArb, settings: configArb })
  .map(({ base, settings }): FocusCase => {
    const state: StoredState = {
      ...base,
      settings,
      focus: {
        status: 'running',
        startedAtMs: base.settledAtMs,
        lengthMs: base.focus?.lengthMs ?? 1_500_000,
      },
      focusAbandonedBy: null,
    };
    return { state, nowMs: state.settledAtMs };
  });

/** No running session (none, completed or abandoned), under any popup settings, at any clock. */
const notRunningCaseArb: fc.Arbitrary<FocusCase> = fc
  .record({
    base: storedStateArb,
    settings: configArb,
    status: fc.constantFrom<'completed' | 'abandoned' | null>(null, 'completed', 'abandoned'),
    abandonedBy: fc.constantFrom<FocusAbandonedBy>('cancel', 'tracked-site', null),
    nowMs: clockArb,
  })
  .map(({ base, settings, status, abandonedBy, nowMs }): FocusCase => {
    const state: StoredState = {
      ...base,
      settings,
      focus:
        status === null ? null : { status, startedAtMs: base.settledAtMs, lengthMs: 1_500_000 },
      focusAbandonedBy: status === 'abandoned' ? abandonedBy : null,
    };
    return { state, nowMs };
  });

/** Countdown_Seconds per the glossary, written out here independently of text.ts. */
function expectedCountdownSeconds(
  startedAtMs: number,
  lengthMs: number,
  settledAtMs: number,
): number {
  const remaining = Math.min(lengthMs, Math.max(0, startedAtMs + lengthMs - settledAtMs));
  const seconds = Math.ceil(remaining / 1000);
  return seconds === 0 ? 0 : seconds;
}

/** "M:SS left" for a whole number of seconds. */
function expectedCountdownText(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes)}:${String(seconds % 60).padStart(2, '0')} left`;
}

/** Checks every Property 7 clause for one view against its projection. */
function expectCountdownFrom(view: ViewModel, projected: StoredState): void {
  const focus = projected.focus;
  if (focus === null || focus.status !== 'running') {
    // 9.2
    expect(view.countdown).toBeNull();
    return;
  }
  // 9.3: an integer from 0 to ceil(lengthMs / 1000), never -0.
  const seconds = countdownSeconds(focus.startedAtMs, focus.lengthMs, projected.settledAtMs);
  expect(Number.isInteger(seconds)).toBe(true);
  expect(Object.is(seconds, -0)).toBe(false);
  expect(seconds).toBeGreaterThanOrEqual(0);
  expect(seconds).toBeLessThanOrEqual(Math.ceil(focus.lengthMs / 1000));
  expect(seconds).toBe(
    expectedCountdownSeconds(focus.startedAtMs, focus.lengthMs, projected.settledAtMs),
  );
  // 9.1, 9.5: "M:SS left" from the session's own start and length.
  expect(view.countdown).toMatch(/^\d+:[0-5]\d left$/);
  expect(view.countdown).toBe(expectedCountdownText(seconds));
}

/** An offset from a running session's Session_End: often at or just around it. */
const endOffsetArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(-1000, -1, -0.5, 0, 0.5, 1, 1000),
  fc.double({ min: -8_000_000, max: 1_000_000, noNaN: true }),
);

/** A non-negative gap between two clock readings. */
const gapArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(0, 1, 999, 1000, 1001),
  fc.double({ min: 0, max: 8_000_000, noNaN: true }),
);

/** The Requirement 10 sentences for a projection, written out literally here independently of text.ts. */
function expectedOutcome(projected: StoredState): string | null {
  const focus = projected.focus;
  if (focus === null) {
    return 'No focus session yet.';
  }
  if (focus.status === 'running') {
    return null;
  }
  if (focus.status === 'completed') {
    const bonus = activeConfig(projected.settings).focusBonus;
    return `Last session completed and added up to ${String(bonus)} signal (the maximum is 100).`;
  }
  if (projected.focusAbandonedBy === 'cancel') {
    return 'Last session abandoned: you cancelled it. No signal was added.';
  }
  if (projected.focusAbandonedBy === 'tracked-site') {
    return 'Last session abandoned: you opened a tracked site during it. No signal was added.';
  }
  return 'Last session abandoned. No signal was added.';
}

/** How the crafted last session stands: none, running, completed, or abandoned for one of three reasons. */
type OutcomeKind =
  | 'none'
  | 'running'
  | 'completed'
  | 'abandoned-cancel'
  | 'abandoned-tracked-site'
  | 'abandoned-null';

const ABANDONED_BY: Readonly<Record<OutcomeKind, FocusAbandonedBy>> = {
  none: null,
  running: null,
  completed: null,
  'abandoned-cancel': 'cancel',
  'abandoned-tracked-site': 'tracked-site',
  'abandoned-null': null,
};

/** A crafted outcome case: each kind equally likely, under varied settings and focusBonus. */
const outcomeCaseArb: fc.Arbitrary<FocusCase & { readonly kind: OutcomeKind }> = fc
  .record({
    kind: fc.constantFrom<OutcomeKind>(
      'none',
      'running',
      'completed',
      'abandoned-cancel',
      'abandoned-tracked-site',
      'abandoned-null',
    ),
    base: runningStateArb,
    settings: configArb,
    nowMs: clockArb,
  })
  .map(({ kind, base, settings, nowMs }) => {
    const lengthMs = base.focus?.lengthMs ?? 1_500_000;
    const startedAtMs = base.settledAtMs;
    let focus: StoredState['focus'];
    if (kind === 'none') {
      focus = null;
    } else if (kind === 'running') {
      focus = { status: 'running', startedAtMs, lengthMs };
    } else if (kind === 'completed') {
      focus = { status: 'completed', startedAtMs, lengthMs };
    } else {
      focus = { status: 'abandoned', startedAtMs, lengthMs };
    }
    const state: StoredState = {
      ...base,
      settings,
      focus,
      focusAbandonedBy: ABANDONED_BY[kind],
    };
    // A running session is viewed at its own start, so it is still running.
    return { kind, state, nowMs: kind === 'running' ? state.settledAtMs : nowMs };
  });

describe('View_Builder properties', () => {
  // Feature: popup, Property 1: The View_Builder is total, pure and plain
  // **Validates: Requirements 4.2, 4.3, 4.4**
  it('Property 1: The View_Builder is total, pure and plain', () => {
    fc.assert(
      fc.property(
        maybeStateArb,
        clockArb,
        maybeStateArb,
        clockArb,
        (state, nowMs, otherState, otherNowMs) => {
          const before = state === undefined ? undefined : structuredClone(state);

          const first = buildView(state, nowMs);
          // A call with other arguments in between must not change the result.
          buildView(otherState, otherNowMs);
          const second = buildView(state, nowMs);

          expect(second).toEqual(first);
          expect(state).toEqual(before);
          expect(firstNonPlainPath(first, 'view')).toBeNull();
        },
      ),
      runs,
    );
  });

  // Feature: popup, Property 2: Before the first read, the view is not loaded and locked
  // **Validates: Requirements 4.5, 15.7, 19.1**
  it('Property 2: Before the first read, the view is not loaded and locked', () => {
    fc.assert(
      fc.property(
        fc.oneof(clockArb, fc.constantFrom(Number.NaN, Infinity, -Infinity)),
        (nowMs) => {
          const view = buildView(undefined, nowMs);

          expect(view.loaded).toBe(false);
          expect(view.signalText).toBe('Tuning in…');
          expect(view.controlsDisabled).toBe(true);
          expect(view.focusAction).toBe('start');
          expect(view.countdown).toBeNull();
          expect(view.outcome).toBeNull();
          expect(view.demoLabel).toBeNull();
          expect(view.demoSliderValue).toBeNull();
        },
      ),
      runs,
    );
  });

  // Feature: popup, Property 3: The bars read the stage, fall with the signal, and bound the ends
  // **Validates: Requirements 5.1, 5.2, 5.3, 5.4**
  it('Property 3: The bars read the stage, fall with the signal, and bound the ends', () => {
    fc.assert(
      fc.property(
        validStateArb,
        clockArb,
        storedStateArb,
        popupSignalArb,
        popupSignalArb,
        (anyState, nowMs, base, a, b) => {
          // 5.1: for any valid state and clock, the bars are 5 minus the Displayed_Stage.
          const view = buildView(anyState, nowMs);
          expect(view.barCount).toBe(5 - stageForSignal(view.displayedSignal));

          // The built states are valid, and project to exactly a and b.
          const stateA = stateWithSignal(base, a);
          const stateB = stateWithSignal(base, b);
          expect(repairState(stateA, stateA.settledAtMs)).toEqual(stateA);
          expect(repairState(stateB, stateB.settledAtMs)).toEqual(stateB);

          const barsA = barsFor(base, a);
          const barsB = barsFor(base, b);
          expect(barsA).toBe(5 - stageForSignal(a));

          // 5.2: the same stage gives the same Bar_Count.
          if (stageForSignal(a) === stageForSignal(b)) {
            expect(barsA).toBe(barsB);
          }
          // 5.3: the bars never rise as the signal falls.
          if (a > b) {
            expect(barsB).toBeLessThanOrEqual(barsA);
          }
          // 5.4: 5 exactly in stage 0, 0 exactly at signal 0.
          expect(barsA === 5).toBe(stageForSignal(a) === 0);
          expect(barsA === 0).toBe(a === 0);
        },
      ),
      runs,
    );
  });

  // Feature: popup, Property 4: The number shown is the whole number the bars are drawn from
  // **Validates: Requirements 2.6, 6.1, 6.2, 6.3, 6.4**
  it('Property 4: The number shown is the whole number the bars are drawn from', () => {
    fc.assert(
      fc.property(
        validStateArb,
        clockArb,
        storedStateArb,
        popupSignalArb,
        (anyState, nowMs, base, signal) => {
          // Any valid state at any clock reading: compare against the projection.
          const projected = settle(anyState, nowMs).signal;
          expectShownFrom(buildView(anyState, nowMs), projected);

          // A state built to project to a chosen signal, often at or next to a threshold.
          const state = stateWithSignal(base, signal);
          expect(settle(state, state.settledAtMs).signal).toBe(signal);
          expectShownFrom(buildView(state, state.settledAtMs), signal);
        },
      ),
      runs,
    );
  });

  // Feature: popup, Property 5: The activity sentence matches the projected context and signal
  // **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6**
  it('Property 5: The activity sentence matches the projected context and signal', () => {
    fc.assert(
      fc.property(
        validStateArb,
        clockArb,
        storedStateArb,
        craftedActivityArb,
        (anyState, nowMs, base, crafted) => {
          // Any valid state at any clock reading: the Activity is the projected
          // tabs' Combined_Context at the projected settledAtMs (7.6).
          const projected = settle(anyState, nowMs);
          const activity = combinedContextAt(projected.tabs, projected.settledAtMs);
          expect(buildView(anyState, nowMs).activityText).toBe(
            expectedActivityText(activity, projected.signal),
          );

          // A crafted valid state whose Activity and projected signal are chosen,
          // so passive, intentional and away all occur, at 0, 100 and between.
          const tabs: Record<string, TabEntry> = {};
          crafted.tabs.forEach(({ context, offsetMs }, index) => {
            tabs[String(index)] = { context, lastReportMs: crafted.settledAtMs - offsetMs };
          });
          const state: StoredState = {
            ...base,
            signal: crafted.signal,
            settledAtMs: crafted.settledAtMs,
            tabs,
            focus: null,
            focusAbandonedBy: null,
          };
          expect(repairState(state, state.settledAtMs)).toEqual(state);

          const craftedProjection = settle(state, state.settledAtMs);
          expect(craftedProjection.signal).toBe(crafted.signal);
          expect(combinedContextAt(craftedProjection.tabs, craftedProjection.settledAtMs)).toBe(
            crafted.activity,
          );
          expect(buildView(state, state.settledAtMs).activityText).toBe(
            expectedActivityText(crafted.activity, crafted.signal),
          );
        },
      ),
      runs,
    );
  });

  // Feature: popup, Property 6: Exactly one focus action, with the right label and hint
  // **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.8, 8.9, 8.10**
  it('Property 6: Exactly one focus action, with the right label and hint', () => {
    fc.assert(
      fc.property(
        validStateArb,
        clockArb,
        fc.oneof(runningCaseArb, notRunningCaseArb),
        (anyState, nowMs, crafted) => {
          // Any valid state at any clock reading, compared against its projection.
          expectFocusFrom(buildView(anyState, nowMs), settle(anyState, nowMs));

          // A crafted valid state, running or not, under varied demo and focus settings.
          const { state } = crafted;
          expect(repairState(state, state.settledAtMs)).toEqual(state);
          const projected = settle(state, crafted.nowMs);
          if (state.focus?.status === 'running') {
            expect(projected.focus?.status).toBe('running');
          } else {
            expect(projected.focus?.status === 'running').toBe(false);
          }
          expectFocusFrom(buildView(state, crafted.nowMs), projected);
        },
      ),
      runs,
    );
  });

  // Feature: popup, Property 7: The countdown is present only while running, bounded and non-increasing
  // **Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6**
  it('Property 7: The countdown is present only while running, bounded and non-increasing', () => {
    fc.assert(
      fc.property(
        validStateArb,
        clockArb,
        fc.record({ state: runningStateArb, endOffset: endOffsetArb, gap: gapArb }),
        fc.record({
          crafted: runningCaseArb,
          otherSettings: configArb,
          midGap: gapArb,
          viewGap: gapArb,
        }),
        (anyState, nowMs, pair, change) => {
          // 9.1, 9.2, 9.3, 9.5: any valid state at any clock reading.
          expectCountdownFrom(buildView(anyState, nowMs), settle(anyState, nowMs));

          // 9.4: two readings t1 <= t2 of the same running session, often at its Session_End.
          const running = pair.state;
          const focus = running.focus;
          if (focus === null || focus.status !== 'running') {
            throw new Error('runningStateArb drew a state without a running session');
          }
          const t1 = focus.startedAtMs + focus.lengthMs + pair.endOffset;
          const t2 = t1 + pair.gap;
          const p1 = settle(running, t1);
          const p2 = settle(running, t2);
          const s1 = countdownSeconds(focus.startedAtMs, focus.lengthMs, p1.settledAtMs);
          const s2 = countdownSeconds(focus.startedAtMs, focus.lengthMs, p2.settledAtMs);
          expect(s2).toBeLessThanOrEqual(s1);
          const v1 = buildView(running, t1);
          const v2 = buildView(running, t2);
          expectCountdownFrom(v1, p1);
          expectCountdownFrom(v2, p2);
          // Once the session has completed it shows no countdown again.
          if (v1.countdown === null) {
            expect(v2.countdown).toBeNull();
          }

          // 9.5: a settings change during the session does not move the countdown,
          // whether made at the start or after settling part way through.
          const { crafted, otherSettings, midGap, viewGap } = change;
          const midMs = crafted.state.settledAtMs + midGap;
          const viewMs = midMs + viewGap;
          const unchanged = buildView(crafted.state, viewMs).countdown;
          const changedAtStart: StoredState = { ...crafted.state, settings: otherSettings };
          const changedMidway: StoredState = {
            ...settle(crafted.state, midMs),
            settings: otherSettings,
          };
          expect(buildView(changedAtStart, viewMs).countdown).toBe(unchanged);
          expect(buildView(changedMidway, viewMs).countdown).toBe(unchanged);

          // 9.6: a default demo session runs in its shortened real time.
          const demoSettings: StoredState['settings'] = {
            ...crafted.state.settings,
            demoMode: true,
            rateOverrides: {},
          };
          const demoConfig = activeConfig(demoSettings);
          const demoLengthMs =
            (demoConfig.focusSessionMinutes * 60_000) / demoConfig.demoMultiplier;
          expect(demoLengthMs).toBe(25_000);
          // A whole-millisecond start (as real clock readings are) with no tabs, so
          // start + 25000 - (start + 7000) is exactly 18000. A fractional double
          // start would round both sums and could give 18000 + 2e-12, which shows 0:19.
          const demoStartMs = Math.round(crafted.state.settledAtMs) || 0;
          const demoState: StoredState = {
            ...crafted.state,
            settledAtMs: demoStartMs,
            tabs: {},
            settings: demoSettings,
            focus: {
              status: 'running',
              startedAtMs: demoStartMs,
              lengthMs: demoLengthMs,
            },
          };
          expect(buildView(demoState, demoState.settledAtMs).countdown).toBe('0:25 left');
          expect(buildView(demoState, demoState.settledAtMs + 7000).countdown).toBe('0:18 left');
        },
      ),
      runs,
    );
  });

  // Feature: popup, Property 8: The outcome sentence matches how the last session ended
  // **Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6**
  it('Property 8: The outcome sentence matches how the last session ended', () => {
    fc.assert(
      fc.property(validStateArb, clockArb, outcomeCaseArb, (anyState, nowMs, crafted) => {
        // Any valid state at any clock reading, compared against its projection.
        expect(buildView(anyState, nowMs).outcome).toBe(expectedOutcome(settle(anyState, nowMs)));

        // A crafted valid state of each kind, whose projection keeps that kind.
        const { kind, state } = crafted;
        expect(repairState(state, state.settledAtMs)).toEqual(state);
        const projected = settle(state, crafted.nowMs);
        expect(projected.focus?.status ?? 'none').toBe(
          kind.startsWith('abandoned') ? 'abandoned' : kind,
        );
        expect(projected.focusAbandonedBy).toBe(state.focusAbandonedBy);

        const bonus = activeConfig(state.settings).focusBonus;
        const expectedByKind: Readonly<Record<OutcomeKind, string | null>> = {
          none: 'No focus session yet.',
          running: null,
          completed: `Last session completed and added up to ${String(bonus)} signal (the maximum is 100).`,
          'abandoned-cancel': 'Last session abandoned: you cancelled it. No signal was added.',
          'abandoned-tracked-site':
            'Last session abandoned: you opened a tracked site during it. No signal was added.',
          'abandoned-null': 'Last session abandoned. No signal was added.',
        };
        const view = buildView(state, crafted.nowMs);
        expect(view.outcome).toBe(expectedByKind[kind]);
        expect(view.outcome).toBe(expectedOutcome(projected));
        // 10.6: never an Outcome_Text alongside a Countdown.
        expect(view.outcome === null).toBe(view.countdown !== null);
      }),
      runs,
    );
  });

  // Feature: popup, Property 9: The switches mirror the stored settings
  // **Validates: Requirements 11.1**
  it('Property 9: The switches mirror the stored settings', () => {
    fc.assert(
      fc.property(
        validStateArb,
        clockArb,
        fc.record({
          base: storedStateArb,
          calmEffects: fc.boolean(),
          muteEffectsSound: fc.boolean(),
          demoMode: fc.boolean(),
          phoneWindow: fc.boolean(),
          nowMs: clockArb,
        }),
        (anyState, nowMs, crafted) => {
          // Any valid state at any clock reading, compared against its projection.
          const projected = settle(anyState, nowMs).settings;
          expect(buildView(anyState, nowMs).settings).toEqual({
            calmEffects: projected.calmEffects,
            muteEffectsSound: projected.muteEffectsSound,
            demoMode: projected.demoMode,
            phoneWindow: projected.phoneWindow,
          });

          // A crafted valid state with each of the four flags drawn independently,
          // so all sixteen combinations occur.
          const { base, calmEffects, muteEffectsSound, demoMode, phoneWindow } = crafted;
          const state: StoredState = {
            ...base,
            settings: { ...base.settings, calmEffects, muteEffectsSound, demoMode, phoneWindow },
          };
          expect(repairState(state, state.settledAtMs)).toEqual(state);
          const craftedProjection = settle(state, crafted.nowMs).settings;
          const view = buildView(state, crafted.nowMs);
          expect(view.settings).toEqual({
            calmEffects: craftedProjection.calmEffects,
            muteEffectsSound: craftedProjection.muteEffectsSound,
            demoMode: craftedProjection.demoMode,
            phoneWindow: craftedProjection.phoneWindow,
          });
          // The projection never changes a setting, so the switches show the stored flags.
          expect(view.settings).toEqual({ calmEffects, muteEffectsSound, demoMode, phoneWindow });
        },
      ),
      runs,
    );
  });

  // Feature: popup, Property 10: The demo label and slider appear exactly in demo mode
  // **Validates: Requirements 12.1, 12.2, 12.4**
  it('Property 10: The demo label and slider appear exactly in demo mode', () => {
    /** Checks every Property 10 clause for a view built from a state whose projection is `projected`. */
    function expectDemoFrom(view: ViewModel, projected: StoredState): void {
      if (projected.settings.demoMode) {
        // 12.1: the Requirement 12 sentence, with the multiplier written by String().
        const multiplier = activeConfig(projected.settings).demoMultiplier;
        expect(view.demoLabel).toBe(
          `Demo mode is on: time runs ${String(multiplier)} times faster.`,
        );
        // 12.4: the slider holds the Displayed_Signal.
        expect(view.demoSliderValue).toBe(expectedShown(projected.signal));
        expect(view.demoSliderValue).toBe(view.displayedSignal);
      } else {
        // 12.2, 12.4: no label and no slider value outside demo mode.
        expect(view.demoLabel).toBeNull();
        expect(view.demoSliderValue).toBeNull();
      }
    }

    fc.assert(
      fc.property(
        validStateArb,
        clockArb,
        fc.record({ base: storedStateArb, settings: configArb, nowMs: clockArb }),
        (anyState, nowMs, crafted) => {
          // Any valid state at any clock reading, compared against its projection.
          expectDemoFrom(buildView(anyState, nowMs), settle(anyState, nowMs));

          // A crafted valid state with demoMode and demoMultiplier varied by configArb.
          const state: StoredState = { ...crafted.base, settings: crafted.settings };
          expect(repairState(state, state.settledAtMs)).toEqual(state);
          const projected = settle(state, crafted.nowMs);
          expect(projected.settings.demoMode).toBe(crafted.settings.demoMode);
          const drawnMultiplier = crafted.settings.rateOverrides.demoMultiplier;
          expect(activeConfig(projected.settings).demoMultiplier).toBe(drawnMultiplier);

          const view = buildView(state, crafted.nowMs);
          expectDemoFrom(view, projected);
          if (crafted.settings.demoMode) {
            expect(view.demoLabel).toBe(
              `Demo mode is on: time runs ${String(drawnMultiplier)} times faster.`,
            );
          }
          // 12.2: a label exactly when demo mode is on, and the slider under the same condition.
          expect(view.demoLabel !== null).toBe(crafted.settings.demoMode);
          expect(view.demoSliderValue !== null).toBe(crafted.settings.demoMode);
        },
      ),
      runs,
    );
  });
});
