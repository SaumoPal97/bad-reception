import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  reduceEvent,
  type Event,
  type PartialSettingsMessage,
  type ReduceResult,
} from '../../src/background/events';
import { validateMessage, type Sender } from '../../src/background/messages';
import {
  DEFAULT_CONFIG,
  createConfig,
  validateConfig,
  type EngineConfig,
} from '../../src/engine/config';
import type { FocusSession } from '../../src/engine/focus';
import { STALE_LIMIT_MS, effectiveTime, settle } from '../../src/engine/settle';
import {
  repairState,
  type RateOverrides,
  type Settings,
  type StoredState,
  type TabEntry,
} from '../../src/engine/state';
import {
  PROPERTY_RUNS,
  WEEK_MS,
  clockArb,
  clockNearArb,
  signalArb,
  storedStateArb,
} from '../engine/arbitraries';
import {
  TEST_EXTENSION_ID,
  acceptedMessageArb,
  clockStepMsArb,
  eventArb,
  eventSequenceArb,
  messageArb,
  senderArb,
  settingsChangeArb,
  tabIdArb,
  viewingReportArb,
  type EventSequence,
  type TimedEvent,
} from './arbitraries';

const runs = { numRuns: PROPERTY_RUNS };

const CONFIG_KEYS = Object.keys(DEFAULT_CONFIG) as readonly (keyof EngineConfig)[];
const STATE_KEYS = [
  'focus',
  'focusAbandonedBy',
  'settings',
  'settledAtMs',
  'signal',
  'tabs',
  'version',
  'week',
];
const SETTINGS_KEYS = [
  'calmEffects',
  'demoMode',
  'muteEffectsSound',
  'phoneWindow',
  'rateOverrides',
];
const TAB_KEYS = ['context', 'lastReportMs'];
const FOCUS_KEYS = ['lengthMs', 'startedAtMs', 'status'];
const TAB_ID = /^(0|[1-9][0-9]*)$/;

/** A state and events whose clock readings are anything: NaN, infinities, backward jumps. */
const anyClockSequenceArb: fc.Arbitrary<EventSequence> = fc.record({
  state: storedStateArb,
  steps: fc.array(fc.record({ event: eventArb, nowMs: clockArb }), { maxLength: 30 }),
});

/** Any number a set-signal message could carry, including NaN, infinities and -0. */
const anyNumberArb: fc.Arbitrary<number> = fc.oneof(
  fc.double(),
  fc.constantFrom(NaN, Infinity, -Infinity, -0, -1, 101, 1e308),
);

function isPlainObject(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.getPrototypeOf(value) === Object.prototype
  );
}

function sortedKeys(value: object): string[] {
  return Object.keys(value).sort();
}

function overridesPassValidation(overrides: RateOverrides): boolean {
  const partial: { -readonly [K in keyof EngineConfig]?: number } = {};
  for (const key of CONFIG_KEYS) {
    const value = overrides[key];
    if (value !== undefined) {
      partial[key] = value;
    }
  }
  return validateConfig(createConfig(partial)).ok;
}

function withDemoMode(state: StoredState): StoredState {
  return { ...state, settings: { ...state.settings, demoMode: true } };
}

/** Asserts every criterion of Requirement 1 (shape, ranges, plain data) for one state. */
function expectValidStoredState(state: StoredState): void {
  expect(isPlainObject(state)).toBe(true);
  expect(sortedKeys(state)).toEqual(STATE_KEYS);
  expect(state.version).toBe(1);

  // Requirement 1.1: the signal is finite and in 0..100, and never -0.
  expect(Number.isFinite(state.signal)).toBe(true);
  expect(state.signal).toBeGreaterThanOrEqual(0);
  expect(state.signal).toBeLessThanOrEqual(100);
  expect(Object.is(state.signal, -0)).toBe(false);
  expect(Number.isFinite(state.settledAtMs)).toBe(true);
  expect(Object.is(state.settledAtMs, -0)).toBe(false);

  // Requirement 1.2: canonical tab ids, exact entries, lastReportMs at or before settledAtMs.
  expect(isPlainObject(state.tabs)).toBe(true);
  for (const [tabId, entry] of Object.entries(state.tabs)) {
    expect(TAB_ID.test(tabId) && Number.isSafeInteger(Number(tabId))).toBe(true);
    expect(isPlainObject(entry)).toBe(true);
    expect(sortedKeys(entry)).toEqual(TAB_KEYS);
    expect(['passive', 'intentional']).toContain(entry.context);
    expect(Number.isFinite(entry.lastReportMs)).toBe(true);
    expect(entry.lastReportMs).toBeLessThanOrEqual(state.settledAtMs);
  }

  if (state.focus !== null) {
    expect(isPlainObject(state.focus)).toBe(true);
    expect(sortedKeys(state.focus)).toEqual(FOCUS_KEYS);
    expect(['running', 'completed', 'abandoned']).toContain(state.focus.status);
    expect(Number.isFinite(state.focus.startedAtMs)).toBe(true);
    expect(Number.isFinite(state.focus.lengthMs)).toBe(true);
    expect(state.focus.lengthMs).toBeGreaterThan(0);
  }

  // Requirement 1.3: exact settings, boolean flags, valid finite overrides.
  const { settings } = state;
  expect(isPlainObject(settings)).toBe(true);
  expect(sortedKeys(settings)).toEqual(SETTINGS_KEYS);
  expect(typeof settings.demoMode).toBe('boolean');
  expect(typeof settings.calmEffects).toBe('boolean');
  expect(typeof settings.muteEffectsSound).toBe('boolean');
  expect(typeof settings.phoneWindow).toBe('boolean');
  expect(isPlainObject(settings.rateOverrides)).toBe(true);
  for (const [field, value] of Object.entries(settings.rateOverrides)) {
    expect((CONFIG_KEYS as readonly string[]).includes(field)).toBe(true);
    expect(Number.isFinite(value)).toBe(true);
  }
  expect(overridesPassValidation(settings.rateOverrides)).toBe(true);

  // Requirement 1.4: plain data that survives structuredClone and a JSON round trip.
  const cloned: unknown = structuredClone(state);
  const parsed: unknown = JSON.parse(JSON.stringify(state));
  expect(cloned).toEqual(state);
  expect(parsed).toEqual(state);

  // A valid Stored_State is a fixed point of repair (Requirement 2.12).
  expect(repairState(state, 0)).toEqual(state);
}

/** Applies each event in order and checks every state and response along the way. */
function expectEveryStateValid(start: StoredState, steps: readonly TimedEvent[]): void {
  let state = start;
  for (const { event, nowMs } of steps) {
    const result = reduceEvent(state, event, nowMs);
    expectValidStoredState(result.state);
    expect(result.response.ok).toBe(true);
    if (result.response.ok) {
      expect(result.response.state).toBe(result.state);
    }
    state = result.state;
  }
}

/** How far apart two signals may be when they differ only by floating-point error. */
const SIGNAL_TOLERANCE = 1e-6;

/** How the clock moves before an event: by a step, or to a running session's end ±1 ms. */
type ClockPlan =
  | { readonly kind: 'step'; readonly stepMs: number }
  | { readonly kind: 'session-end'; readonly deltaMs: number };

interface PlannedEvent {
  readonly event: Event;
  readonly clock: ClockPlan;
}

/** A starting state and events whose clock readings are resolved while they are handled. */
interface FocusScenario {
  readonly state: StoredState;
  readonly plan: readonly PlannedEvent[];
}

function toStep(stepMs: number): ClockPlan {
  return { kind: 'step', stepMs };
}

function toSessionEnd(deltaMs: number): ClockPlan {
  return { kind: 'session-end', deltaMs };
}

/** Any Event, with start-focus, Viewing reports, tick and focus-end weighted up. */
const focusEventArb: fc.Arbitrary<Event> = fc.oneof(
  { arbitrary: eventArb, weight: 3 },
  { arbitrary: fc.constant<Event>({ kind: 'start-focus' }), weight: 2 },
  { arbitrary: viewingReportArb, weight: 2 },
  { arbitrary: fc.constantFrom<Event>({ kind: 'tick' }, { kind: 'focus-end' }), weight: 1 },
);

/** Ordinary clock steps (some past 25 minutes) and jumps to a Session_End -1, 0 or +1 ms. */
const clockPlanArb: fc.Arbitrary<ClockPlan> = fc.oneof(
  { arbitrary: clockStepMsArb.map(toStep), weight: 3 },
  { arbitrary: fc.constantFrom(-1, 0, 1).map(toSessionEnd), weight: 1 },
);

/**
 * A valid Stored_State holding a running session that started at or before
 * settledAtMs, so its Session_End can lie before settledAtMs (late completion).
 */
const runningStateArb: fc.Arbitrary<StoredState> = fc
  .record({
    state: storedStateArb,
    lengthMs: fc.oneof(
      fc.constantFrom(25_000, 1_500_000),
      fc.double({ min: 1, max: 3_600_000, noNaN: true }),
    ),
    startBackMs: fc.oneof(fc.constant(0), fc.double({ min: 0, max: 3_600_000, noNaN: true })),
  })
  .map(({ state, lengthMs, startBackMs }): StoredState => {
    const startedAtMs = state.settledAtMs - startBackMs;
    return {
      ...state,
      focus: { status: 'running', startedAtMs: startedAtMs === 0 ? 0 : startedAtMs, lengthMs },
      focusAbandonedBy: null,
    };
  });

const focusScenarioArb: fc.Arbitrary<FocusScenario> = fc.record({
  state: fc.oneof(storedStateArb, runningStateArb),
  plan: fc.array(fc.record({ event: focusEventArb, clock: clockPlanArb }), { maxLength: 30 }),
});

/** The Session_End of a running session, or null when none is running. */
function sessionEndMs(focus: FocusSession | null): number | null {
  return focus !== null && focus.status === 'running' ? focus.startedAtMs + focus.lengthMs : null;
}

function resolveClock(state: StoredState, previousMs: number, clock: ClockPlan): number {
  if (clock.kind === 'step') {
    return previousMs + clock.stepMs;
  }
  const endMs = sessionEndMs(state.focus);
  return endMs === null ? previousMs + Math.abs(clock.deltaMs) : endMs + clock.deltaMs;
}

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
 * The signal the same event gives when the state holds no session, so no bonus
 * can apply. start-focus is replaced by get-state: both only settle the signal.
 */
function signalWithoutSession(state: StoredState, event: Event, nowMs: number): number {
  const sameSignalEvent: Event = event.kind === 'start-focus' ? { kind: 'get-state' } : event;
  const withoutSession: StoredState = { ...state, focus: null, focusAbandonedBy: null };
  return reduceEvent(withoutSession, sameSignalEvent, nowMs).state.signal;
}

function expectNewSession(focus: FocusSession | null, startedAtMs: number): void {
  expect(focus).not.toBeNull();
  expect(focus?.status).toBe('running');
  expect(focus?.startedAtMs).toBe(startedAtMs);
}

/** What happened to one session (one run of `running`) over a scenario. */
interface SessionRecord {
  completions: number;
  viewedBeforeEnd: boolean;
  finalStatus: FocusSession['status'];
}

interface FocusRunCounts {
  completions: number;
  visibleBonuses: number;
  abandonedByViewing: number;
}

/**
 * Handles every planned event and checks, at each step, that:
 * - a running session completes exactly when the Effective_Time reaches its
 *   Session_End, whatever the event (Requirements 6.7, 6.8, 6.9);
 * - before that, a Viewing report abandons it (Requirements 6.6, 6.10);
 * - the signal equals a reference run without the session, except on the step
 *   that completes it, where it is never lower (the bonus applies only then);
 * - a session that is not running never changes status again (at most once).
 * At the end, each session completed at most once, and one that saw a Viewing
 * report before its Session_End ended abandoned without completing.
 */
function runFocusScenario({ state: start, plan }: FocusScenario): FocusRunCounts {
  const counts: FocusRunCounts = { completions: 0, visibleBonuses: 0, abandonedByViewing: 0 };
  const sessions: SessionRecord[] = [];
  const open = (): SessionRecord => {
    const record: SessionRecord = {
      completions: 0,
      viewedBeforeEnd: false,
      finalStatus: 'running',
    };
    sessions.push(record);
    return record;
  };
  let current: SessionRecord | null = sessionEndMs(start.focus) === null ? null : open();
  let state = start;
  let previousMs = start.settledAtMs;

  for (const { event, clock } of plan) {
    const nowMs = resolveClock(state, previousMs, clock);
    previousMs = nowMs;
    const atMs = effectiveTime(state, nowMs);
    const next = reduceEvent(state, event, nowMs).state;
    const reference = signalWithoutSession(state, event, nowMs);
    const before = state.focus;
    const endMs = sessionEndMs(before);
    let completed = false;

    if (before !== null && endMs !== null) {
      if (current === null) {
        throw new Error('a running session was not recorded');
      }
      if (atMs >= endMs) {
        // Whichever event first settles across the Session_End completes it.
        completed = true;
        current.completions += 1;
        current.finalStatus = 'completed';
        counts.completions += 1;
        current = null;
        if (event.kind === 'start-focus') {
          expectNewSession(next.focus, atMs);
          current = open();
        } else {
          expect(next.focus).toEqual({ ...before, status: 'completed' });
        }
      } else if (isViewingReport(event) || event.kind === 'cancel-focus') {
        expect(next.focus).toEqual({ ...before, status: 'abandoned' });
        if (isViewingReport(event)) {
          current.viewedBeforeEnd = true;
          counts.abandonedByViewing += 1;
        }
        current.finalStatus = 'abandoned';
        current = null;
      } else {
        expect(next.focus).toEqual(before);
      }
    } else if (event.kind === 'start-focus') {
      expectNewSession(next.focus, atMs);
      current = open();
    } else {
      // A completed or abandoned session never changes again.
      expect(next.focus).toEqual(before);
    }

    if (completed) {
      expect(next.signal).toBeGreaterThanOrEqual(reference - SIGNAL_TOLERANCE);
      if (next.signal > reference + SIGNAL_TOLERANCE) {
        counts.visibleBonuses += 1;
      }
    } else {
      expect(Math.abs(next.signal - reference)).toBeLessThanOrEqual(SIGNAL_TOLERANCE);
    }
    state = next;
  }

  for (const record of sessions) {
    expect(record.completions).toBeLessThanOrEqual(1);
    if (record.viewedBeforeEnd) {
      expect(record.completions).toBe(0);
      expect(record.finalStatus).toBe('abandoned');
    }
  }
  return counts;
}

const REPORT_INTENTS = ['passive', 'intentional', 'untracked'] as const;

/** A Page_Report that is not a Viewing report: hidden with any intent, or visible and untracked. */
function notViewingReportArb(tabIds: fc.Arbitrary<number>): fc.Arbitrary<Event> {
  return fc.oneof(
    fc
      .record({ tabId: tabIds, intent: fc.constantFrom(...REPORT_INTENTS) })
      .map(({ tabId, intent }): Event => ({ kind: 'report', tabId, intent, visible: false })),
    tabIds.map((tabId): Event => ({ kind: 'report', tabId, intent: 'untracked', visible: true })),
  );
}

/**
 * Tab ids for a report against one state: mostly the state's own tabs, so the
 * report often removes a Tab_Entry that still counts, plus the shared few ids
 * and ids that are not safe integers of 0 or more.
 */
function reportTabIdArb(state: StoredState): fc.Arbitrary<number> {
  const others: fc.Arbitrary<number> = fc.oneof(
    { arbitrary: tabIdArb, weight: 3 },
    { arbitrary: fc.constantFrom(-1, 1.5, Number.NaN), weight: 1 },
  );
  const own = Object.keys(state.tabs).map(Number);
  if (own.length === 0) {
    return others;
  }
  return fc.oneof(
    { arbitrary: fc.constantFrom(...own), weight: 3 },
    { arbitrary: others, weight: 1 },
  );
}

/** A state, a hidden or untracked report and its clock reading, and a later clock reading. */
interface HiddenReportCase {
  readonly state: StoredState;
  readonly event: Event;
  readonly reportMs: number;
  readonly laterMs: number;
}

/*
 * Clock domain for Property 11. The run with the report is split at the
 * report's Effective_Time and loses the removed tab's window end, so the two
 * runs subtract different pairs of times. As the Settler's own Property 2 test
 * explains, those subtractions are exact only when every time lies in one
 * binade; for doubles of very different size the rounding, scaled by the demo
 * multiplier and rate, exceeds the Tolerance. Real clock readings are
 * integer milliseconds near 1.7e12, so the cases are kept to [2^40, 2^41) ms
 * (late 2004 to late 2039), where every difference is exact.
 */
const EXACT_MIN_MS = 2 ** 40;
const EXACT_MAX_MS = 2 ** 41;

/*
 * The engine's Tolerance, used only by Property 11 (design.md, Requirement 10.4).
 * Inside the Exact_Clock_Range every time subtraction the two runs make is
 * exact, so the only rounding left is in multiplying a duration by a rate and
 * the demo multiplier, about 1e-13 on a signal of at most 100, well inside 1e-9.
 * Property 6 keeps the looser SIGNAL_TOLERANCE because its clocks are not
 * restricted to that range.
 */
const TOLERANCE = 1e-9;

function inExactRange(ms: number): boolean {
  return ms >= EXACT_MIN_MS && ms < EXACT_MAX_MS;
}

/** Every time either run of a case subtracts: stored times, window ends, Session_End, clocks. */
function caseTimes({ state, reportMs, laterMs }: HiddenReportCase): number[] {
  const times = [state.settledAtMs, effectiveTime(state, reportMs), laterMs];
  for (const entry of Object.values(state.tabs)) {
    times.push(entry.lastReportMs, entry.lastReportMs + STALE_LIMIT_MS);
  }
  if (state.focus !== null) {
    times.push(state.focus.startedAtMs, state.focus.startedAtMs + state.focus.lengthMs);
  }
  return times;
}

/**
 * Any valid Stored_State (often with a running session, which a hidden report
 * must not abandon), a report that is not a Viewing report, handled at a clock
 * reading a step after settledAtMs or a backward, NaN or infinite one, and a
 * reading t at or after the report's Effective_Time. Every time is kept in the
 * exact clock domain above.
 */
const hiddenReportCaseArb: fc.Arbitrary<HiddenReportCase> = fc
  .oneof(storedStateArb, runningStateArb)
  .filter((state) => inExactRange(state.settledAtMs))
  .chain((state) =>
    fc
      .record({
        event: notViewingReportArb(reportTabIdArb(state)),
        reportMs: fc.oneof(
          { arbitrary: clockStepMsArb.map((stepMs) => state.settledAtMs + stepMs), weight: 3 },
          { arbitrary: clockNearArb(state.settledAtMs), weight: 1 },
        ),
        laterStepMs: clockStepMsArb,
      })
      .map(({ event, reportMs, laterStepMs }): HiddenReportCase => ({
        state,
        event,
        reportMs,
        laterMs: effectiveTime(state, reportMs) + laterStepMs,
      })),
  )
  .filter((scenario) => caseTimes(scenario).every(inExactRange));

/** The signal at the later reading with the report handled first, and without it. */
interface LaterSignals {
  readonly withReport: number;
  readonly withoutReport: number;
}

function laterSignals({ state, event, reportMs, laterMs }: HiddenReportCase): LaterSignals {
  const reported = reduceEvent(state, event, reportMs).state;
  return {
    withReport: settle(reported, laterMs).signal,
    withoutReport: settle(state, laterMs).signal,
  };
}

/** A state, a Page_Report of any kind and the clock reading it is handled at. */
interface ReportCase {
  readonly state: StoredState;
  readonly event: Event;
  readonly nowMs: number;
}

/** A Viewing report: visible, with intent passive or intentional, for the given tab ids. */
function viewingReportForArb(tabIds: fc.Arbitrary<number>): fc.Arbitrary<Event> {
  return fc
    .record({ tabId: tabIds, intent: fc.constantFrom(...(['passive', 'intentional'] as const)) })
    .map(({ tabId, intent }): Event => ({ kind: 'report', tabId, intent, visible: true }));
}

/**
 * Any valid Stored_State (often with a running session), a Page_Report (mostly
 * a Viewing report) for one of the state's own tabs, a shared few ids or an id
 * that is not a safe integer of 0 or more, handled a clock step after
 * settledAtMs or at a backward, NaN or infinite reading.
 */
const reportCaseArb: fc.Arbitrary<ReportCase> = fc
  .oneof(storedStateArb, runningStateArb)
  .chain((state) =>
    fc
      .record({
        event: fc.oneof(
          { arbitrary: viewingReportForArb(reportTabIdArb(state)), weight: 3 },
          { arbitrary: notViewingReportArb(reportTabIdArb(state)), weight: 1 },
        ),
        nowMs: fc.oneof(
          { arbitrary: clockStepMsArb.map((stepMs) => state.settledAtMs + stepMs), weight: 3 },
          { arbitrary: clockNearArb(state.settledAtMs), weight: 1 },
        ),
      })
      .map(({ event, nowMs }): ReportCase => ({ state, event, nowMs })),
  );

/** The tabs map without one key. A new object; the input is not changed. */
function otherTabs(tabs: StoredState['tabs'], key: string): StoredState['tabs'] {
  const rest: { [tabId: string]: TabEntry } = {};
  for (const [tabId, entry] of Object.entries(tabs)) {
    if (tabId !== key) {
      rest[tabId] = entry;
    }
  }
  return rest;
}

/** Which interesting cases one report hit, for the coverage check. */
interface ReportOutcome {
  readonly keptOtherTab: boolean;
  readonly replacedOwnEntry: boolean;
  readonly abandonedSession: boolean;
}

/**
 * Handles one report and checks it against settle(state, nowMs): version,
 * settledAtMs, signal and settings are those of the settled state; every
 * Tab_Entry other than the sender tab's equals the settled state's (so only
 * the Settler's pruning removed any); the sender tab's entry is set to the
 * intent and the Effective_Time by a Viewing report and absent after any other
 * report; the focus session is the settled one, except that a Viewing report
 * abandons it when it is still running. A report whose tabId is not a safe
 * integer of 0 or more gives exactly the settled state.
 */
function expectOnlyOwnTabChanged({ state, event, nowMs }: ReportCase): ReportOutcome {
  if (event.kind !== 'report') {
    throw new Error('the case does not hold a report');
  }
  const settled = settle(state, nowMs);
  const next = reduceEvent(state, event, nowMs).state;
  const none: ReportOutcome = {
    keptOtherTab: false,
    replacedOwnEntry: false,
    abandonedSession: false,
  };

  expect(next.version).toBe(settled.version);
  expect(next.settledAtMs).toBe(settled.settledAtMs);
  expect(next.signal).toBe(settled.signal);
  expect(next.settings).toEqual(settled.settings);

  if (!Number.isSafeInteger(event.tabId) || event.tabId < 0) {
    expect(next).toEqual(settled);
    return none;
  }

  const key = String(event.tabId);
  const othersSettled = otherTabs(settled.tabs, key);
  expect(otherTabs(next.tabs, key)).toEqual(othersSettled);
  const keptOtherTab = Object.keys(othersSettled).length > 0;

  if (!isViewingReport(event)) {
    expect(Object.hasOwn(next.tabs, key)).toBe(false);
    expect(next.focus).toEqual(settled.focus);
    return { ...none, keptOtherTab };
  }

  expect(next.tabs[key]).toEqual({ context: event.intent, lastReportMs: settled.settledAtMs });
  let abandonedSession = false;
  if (settled.focus !== null && settled.focus.status === 'running') {
    expect(next.focus).toEqual({ ...settled.focus, status: 'abandoned' });
    abandonedSession = true;
  } else {
    expect(next.focus).toEqual(settled.focus);
  }
  return { keptOtherTab, replacedOwnEntry: Object.hasOwn(settled.tabs, key), abandonedSession };
}

/** A state, an update-settings message and the clock reading it is handled at. */
interface SettingsCase {
  readonly state: StoredState;
  readonly change: PartialSettingsMessage;
  readonly nowMs: number;
}

/**
 * A settings change for one state: any change from settingsChangeArb (one or
 * more fields, with empty, valid or invalid overrides), or one that only
 * toggles demo mode, which changes how fast a running session's time passes.
 */
function settingsChangeForArb(state: StoredState): fc.Arbitrary<PartialSettingsMessage> {
  return fc.oneof(
    { arbitrary: settingsChangeArb, weight: 3 },
    {
      arbitrary: fc.constant<PartialSettingsMessage>({ demoMode: !state.settings.demoMode }),
      weight: 1,
    },
  );
}

/**
 * Any valid Stored_State (often with a running session), a settings change,
 * handled a clock step after settledAtMs or at a backward, NaN or infinite reading.
 */
const settingsCaseArb: fc.Arbitrary<SettingsCase> = fc
  .oneof(storedStateArb, runningStateArb)
  .chain((state) =>
    fc
      .record({
        change: settingsChangeForArb(state),
        nowMs: fc.oneof(
          { arbitrary: clockStepMsArb.map((stepMs) => state.settledAtMs + stepMs), weight: 3 },
          { arbitrary: clockNearArb(state.settledAtMs), weight: 1 },
        ),
      })
      .map(({ change, nowMs }): SettingsCase => ({ state, change, nowMs })),
  );

/** A state holding a running session and settings changes, each a clock step apart. */
interface SettingsSequence {
  readonly state: StoredState;
  readonly steps: readonly { readonly change: PartialSettingsMessage; readonly stepMs: number }[];
}

const settingsSequenceArb: fc.Arbitrary<SettingsSequence> = fc.record({
  state: runningStateArb,
  steps: fc.array(
    fc.record({
      change: fc.oneof(
        settingsChangeArb,
        fc.boolean().map((demoMode): PartialSettingsMessage => ({ demoMode })),
      ),
      stepMs: clockStepMsArb,
    }),
    { minLength: 1, maxLength: 20 },
  ),
});

/**
 * Whether the message's overrides make createConfig fail validateConfig. The
 * generated overrides hold only finite EngineConfig fields, so this is the only
 * way the reducer may reject them.
 */
function overridesRejected(change: PartialSettingsMessage): boolean {
  return change.rateOverrides !== undefined && !overridesPassValidation(change.rateOverrides);
}

/** The settled settings with every field the message holds set, and the others kept. */
function expectedSettings(settled: Settings, change: PartialSettingsMessage): Settings {
  return {
    demoMode: change.demoMode ?? settled.demoMode,
    calmEffects: change.calmEffects ?? settled.calmEffects,
    muteEffectsSound: change.muteEffectsSound ?? settled.muteEffectsSound,
    phoneWindow: change.phoneWindow ?? settled.phoneWindow,
    rateOverrides: change.rateOverrides ?? settled.rateOverrides,
  };
}

/**
 * A session that was running before the event keeps its startedAtMs and
 * lengthMs (so its Session_End); only settling may change its status.
 */
function expectSessionTimesKept(before: FocusSession | null, after: FocusSession | null): void {
  if (before === null || before.status !== 'running') {
    return;
  }
  expect(after).not.toBeNull();
  expect(after?.startedAtMs).toBe(before.startedAtMs);
  expect(after?.lengthMs).toBe(before.lengthMs);
}

/** Which interesting cases one settings change hit, for the coverage check. */
interface SettingsOutcome {
  readonly rejected: boolean;
  readonly replacedOverrides: boolean;
  readonly toggledDemoWhileRunning: boolean;
}

/**
 * Handles one update-settings event and checks it against settle(state, nowMs),
 * which settles with the old settings. When the overrides fail validation the
 * result is exactly the settled state. Otherwise it is the settled state with
 * every field the message holds set and every other field kept, the overrides
 * replaced as a whole. A running session's startedAtMs and lengthMs never change.
 */
function expectSettingsChange({ state, change, nowMs }: SettingsCase): SettingsOutcome {
  const settled = settle(state, nowMs);
  const next = reduceEvent(state, { kind: 'update-settings', settings: change }, nowMs).state;
  expectSessionTimesKept(state.focus, next.focus);

  if (overridesRejected(change)) {
    expect(next).toEqual(settled);
    return { rejected: true, replacedOverrides: false, toggledDemoWhileRunning: false };
  }

  expect(next).toEqual({ ...settled, settings: expectedSettings(settled.settings, change) });
  const running = next.focus !== null && next.focus.status === 'running';
  const toggledDemo =
    change.demoMode !== undefined && change.demoMode !== settled.settings.demoMode;
  return {
    rejected: false,
    replacedOverrides: change.rateOverrides !== undefined,
    toggledDemoWhileRunning: toggledDemo && running,
  };
}

/**
 * Handles every settings change in order and checks each one, and that the
 * starting session's startedAtMs and lengthMs survive the whole run. Returns
 * how many changes toggled demo mode while the session was still running.
 */
function runSettingsSequence({ state: start, steps }: SettingsSequence): number {
  let state = start;
  let nowMs = start.settledAtMs;
  let toggles = 0;
  for (const { change, stepMs } of steps) {
    nowMs += stepMs;
    const outcome = expectSettingsChange({ state, change, nowMs });
    toggles += outcome.toggledDemoWhileRunning ? 1 : 0;
    state = reduceEvent(state, { kind: 'update-settings', settings: change }, nowMs).state;
    expectSessionTimesKept(start.focus, state.focus);
  }
  return toggles;
}

/** A state with demo mode on or off, an in-range set-signal value and its clock reading. */
interface SetSignalCase {
  readonly state: StoredState;
  readonly signal: number;
  readonly nowMs: number;
}

/**
 * Any valid Stored_State (often with a running session) with demo mode forced
 * on or off, a finite signal from 0 to 100 (the only values the
 * Message_Validator lets through, with the stage boundaries over-represented),
 * handled a clock step after settledAtMs or at a backward, NaN or infinite reading.
 */
const setSignalCaseArb: fc.Arbitrary<SetSignalCase> = fc
  .record({ state: fc.oneof(storedStateArb, runningStateArb), demoMode: fc.boolean() })
  .chain(({ state, demoMode }) => {
    const withDemo: StoredState = { ...state, settings: { ...state.settings, demoMode } };
    return fc
      .record({
        signal: signalArb,
        nowMs: fc.oneof(
          { arbitrary: clockStepMsArb.map((stepMs) => state.settledAtMs + stepMs), weight: 3 },
          { arbitrary: clockNearArb(state.settledAtMs), weight: 1 },
        ),
      })
      .map(({ signal, nowMs }): SetSignalCase => ({ state: withDemo, signal, nowMs }));
  });

/** Which interesting cases one set-signal hit, for the coverage check. */
interface SetSignalOutcome {
  readonly changedInDemo: boolean;
  readonly ignoredOutsideDemo: boolean;
}

/**
 * Handles one set-signal event and checks it against settle(state, nowMs).
 * With demo mode on the result is the settled state with only the signal set
 * to the message's value (-0 stored as 0); tabs, focus, settings, version and
 * settledAtMs are the settled ones. With demo mode off the result is exactly
 * the settled state, so the settled signal is unchanged. Either way the
 * response is { ok: true } with that same state.
 */
function expectSetSignal({ state, signal, nowMs }: SetSignalCase): SetSignalOutcome {
  const settled = settle(state, nowMs);
  const result = reduceEvent(state, { kind: 'set-signal', signal }, nowMs);
  expect(result.response.ok).toBe(true);
  if (result.response.ok) {
    expect(result.response.state).toBe(result.state);
  }

  if (state.settings.demoMode) {
    const expected = signal === 0 ? 0 : signal;
    expect(result.state).toEqual({ ...settled, signal: expected });
    expect(Object.is(result.state.signal, expected)).toBe(true);
    return { changedInDemo: expected !== settled.signal, ignoredOutsideDemo: false };
  }

  expect(result.state).toEqual(settled);
  expect(Object.is(result.state.signal, settled.signal)).toBe(true);
  return { changedInDemo: false, ignoredOutsideDemo: signal !== settled.signal };
}

/** What reaches the service worker: a message with its sender, or an alarm's Event. */
type WorkerInput =
  | { readonly kind: 'message'; readonly message: unknown; readonly sender: Sender }
  | { readonly kind: 'alarm'; readonly event: Event };

/** One input with the clock reading the worker handles it at. */
interface Delivery {
  readonly input: WorkerInput;
  readonly nowMs: number;
}

/** A valid Stored_State and the inputs the worker handles after it, in order. */
interface WorkerScenario {
  readonly state: StoredState;
  readonly deliveries: readonly Delivery[];
}

interface MessageAndSender {
  readonly message: unknown;
  readonly sender: Sender;
}

function toMessageInput({ message, sender }: MessageAndSender): WorkerInput {
  return { kind: 'message', message, sender };
}

function toAlarmInput(event: Event): WorkerInput {
  return { kind: 'alarm', event };
}

const anyMessageArb = fc.record({ message: messageArb, sender: senderArb });

const alarmEventArb = fc.constantFrom<Event>({ kind: 'tick' }, { kind: 'focus-end' });

/**
 * Mostly well-formed messages from a sender allowed to send them, so the state
 * changes; also any message from any sender (mostly rejected), and alarms.
 */
const workerInputArb: fc.Arbitrary<WorkerInput> = fc.oneof(
  { arbitrary: acceptedMessageArb.map(toMessageInput), weight: 4 },
  { arbitrary: anyMessageArb.map(toMessageInput), weight: 1 },
  { arbitrary: alarmEventArb.map(toAlarmInput), weight: 1 },
);

interface RawDelivery {
  readonly input: WorkerInput;
  readonly stepMs: number;
}

const rawDeliveryArb = fc.record({ input: workerInputArb, stepMs: clockStepMsArb });

function toDeliveries(startMs: number, steps: readonly RawDelivery[]): readonly Delivery[] {
  const deliveries: Delivery[] = [];
  let nowMs = startMs;
  for (const { input, stepMs } of steps) {
    nowMs += stepMs;
    deliveries.push({ input, nowMs: nowMs === 0 ? 0 : nowMs });
  }
  return deliveries;
}

/**
 * A valid Stored_State and up to 30 inputs with non-decreasing clock readings,
 * starting at settledAtMs or up to a week before it (a backward clock), as in
 * eventSequenceArb.
 */
const workerScenarioArb: fc.Arbitrary<WorkerScenario> = fc
  .record({
    state: storedStateArb,
    backMs: fc.oneof(
      { arbitrary: fc.constant(0), weight: 3 },
      { arbitrary: fc.double({ min: 0, max: WEEK_MS, noNaN: true }), weight: 1 },
    ),
    steps: fc.array(rawDeliveryArb, { maxLength: 30 }),
  })
  .map(({ state, backMs, steps }): WorkerScenario => ({
    state,
    deliveries: toDeliveries(state.settledAtMs - backMs, steps),
  }));

/** A Stored_State as storage hands it back: written as JSON and parsed again. */
function throughStorage(state: StoredState): unknown {
  const stored: unknown = JSON.parse(JSON.stringify(state));
  return stored;
}

/** A structured clone of the value, or null when it cannot be cloned. */
function snapshot(value: unknown): { readonly value: unknown } | null {
  try {
    return { value: structuredClone(value) };
  } catch {
    return null;
  }
}

/** The Event the worker handles for an input: the alarm's own, or the validated message's. */
function eventForInput(input: WorkerInput): Event | null {
  return input.kind === 'alarm'
    ? input.event
    : validateMessage(input.message, input.sender, TEST_EXTENSION_ID);
}

/**
 * One worker replay: what storage holds and, per input, the reducer's result
 * (null for a rejected message). Nothing else carries over between inputs.
 */
interface WorkerRun {
  stored: unknown;
  readonly results: (ReduceResult | null)[];
}

function startWorker(state: StoredState): WorkerRun {
  return { stored: throughStorage(state), results: [] };
}

/**
 * Handles one input as the service worker does: validate it, read storage and
 * repair it, reduce, and write the result back through a JSON round trip. A
 * rejected message writes nothing.
 */
function workerStep(run: WorkerRun, { input, nowMs }: Delivery): void {
  const event = eventForInput(input);
  if (event === null) {
    run.results.push(null);
    return;
  }
  const result = reduceEvent(repairState(run.stored, nowMs), event, nowMs);
  run.stored = throughStorage(result.state);
  run.results.push(result);
}

function replayWorker({ state, deliveries }: WorkerScenario): WorkerRun {
  const run = startWorker(state);
  for (const delivery of deliveries) {
    workerStep(run, delivery);
  }
  return run;
}

/** Replays two scenarios at once, taking one input from each in turn. */
function replayBoth(a: WorkerScenario, b: WorkerScenario): readonly [WorkerRun, WorkerRun] {
  const runA = startWorker(a.state);
  const runB = startWorker(b.state);
  const length = Math.max(a.deliveries.length, b.deliveries.length);
  for (let index = 0; index < length; index += 1) {
    const nextA = a.deliveries[index];
    if (nextA !== undefined) {
      workerStep(runA, nextA);
    }
    const nextB = b.deliveries[index];
    if (nextB !== undefined) {
      workerStep(runB, nextB);
    }
  }
  return [runA, runB];
}

/** The final state of reducing the scenario's accepted Events with no storage in between. */
function replayInMemory({ state, deliveries }: WorkerScenario): StoredState {
  let current = state;
  for (const { input, nowMs } of deliveries) {
    const event = eventForInput(input);
    if (event !== null) {
      current = reduceEvent(current, event, nowMs).state;
    }
  }
  return current;
}

/** Every state reduceEvent returns along an event sequence. */
function replayEvents({ state, steps }: EventSequence): readonly StoredState[] {
  const states: StoredState[] = [];
  let current = state;
  for (const { event, nowMs } of steps) {
    current = reduceEvent(current, event, nowMs).state;
    states.push(current);
  }
  return states;
}

/** Replays two event sequences at once, one event from each in turn. */
function replayEventsBoth(
  a: EventSequence,
  b: EventSequence,
): readonly [readonly StoredState[], readonly StoredState[]] {
  const statesA: StoredState[] = [];
  const statesB: StoredState[] = [];
  let currentA = a.state;
  let currentB = b.state;
  const length = Math.max(a.steps.length, b.steps.length);
  for (let index = 0; index < length; index += 1) {
    const stepA = a.steps[index];
    if (stepA !== undefined) {
      currentA = reduceEvent(currentA, stepA.event, stepA.nowMs).state;
      statesA.push(currentA);
    }
    const stepB = b.steps[index];
    if (stepB !== undefined) {
      currentB = reduceEvent(currentB, stepB.event, stepB.nowMs).state;
      statesB.push(currentB);
    }
  }
  return [statesA, statesB];
}

/**
 * Along a sequence, settle and repairState give equal results for equal
 * arguments: settling a structured clone equals settling the state, and
 * repairing the state's JSON round trip gives the state back.
 */
function expectSettleAndRepairRepeat({ state, steps }: EventSequence): void {
  let current = state;
  for (const { event, nowMs } of steps) {
    expect(settle(structuredClone(current), nowMs)).toEqual(settle(current, nowMs));
    expect(repairState(throughStorage(current), nowMs)).toEqual(current);
    current = reduceEvent(current, event, nowMs).state;
  }
}

describe('reduceEvent properties', () => {
  // Feature: extension-shell, Property 1: The stored signal stays in range after any events
  // Validates: Requirements 3.6, 7.8, 1.1, 1.4
  it('Property 1: signal stays in range (ordered clock readings)', () => {
    fc.assert(
      fc.property(eventSequenceArb, ({ state, steps }) => {
        expectEveryStateValid(state, steps);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 1: The stored signal stays in range after any events
  // Validates: Requirements 3.6, 7.8, 1.1, 1.4
  it('Property 1: signal stays in range (NaN, infinite and backward clock readings)', () => {
    fc.assert(
      fc.property(anyClockSequenceArb, ({ state, steps }) => {
        expectEveryStateValid(state, steps);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 1: The stored signal stays in range after any events
  // Validates: Requirements 3.6, 7.8, 1.1, 1.4
  it('Property 1: signal stays in range (set-signal with any number in demo mode)', () => {
    fc.assert(
      fc.property(storedStateArb, anyNumberArb, clockArb, (state, signal, nowMs) => {
        const event: Event = { kind: 'set-signal', signal };
        expectEveryStateValid(withDemoMode(state), [{ event, nowMs }]);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 6: The focus bonus applies at most once and never after viewing
  // Validates: Requirements 6.6, 6.7, 6.8, 6.9, 6.10
  it('Property 6: focus bonus at most once, only at completion, never after viewing', () => {
    fc.assert(
      fc.property(focusScenarioArb, (scenario) => {
        runFocusScenario(scenario);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 6: The focus bonus applies at most once and never after viewing
  // Validates: Requirements 6.6, 6.7, 6.8, 6.9, 6.10
  it('Property 6: the generated scenarios complete sessions and abandon them by viewing', () => {
    const totals: FocusRunCounts = { completions: 0, visibleBonuses: 0, abandonedByViewing: 0 };
    for (const scenario of fc.sample(focusScenarioArb, { numRuns: PROPERTY_RUNS, seed: 6 })) {
      const counts = runFocusScenario(scenario);
      totals.completions += counts.completions;
      totals.visibleBonuses += counts.visibleBonuses;
      totals.abandonedByViewing += counts.abandonedByViewing;
    }
    expect(totals.completions).toBeGreaterThan(0);
    expect(totals.visibleBonuses).toBeGreaterThan(0);
    expect(totals.abandonedByViewing).toBeGreaterThan(0);
  });

  // Feature: extension-shell, Property 11: A hidden or untracked report never lowers the signal later
  // Validates: Requirements 10.2, 10.4
  it('Property 11: a hidden or untracked report never lowers the later signal', () => {
    // The report settles to its Effective_Time e and then only removes one
    // Tab_Entry; it never abandons a session. Settling the plain state to t
    // equals settling it to e and then to t, so both runs share e's signal and
    // focus, and from e on the run with the report counts one tab fewer: each
    // moment's Combined_Context is the same or better, the Session_End and its
    // bonus are the same, and every step is monotone in the signal it starts from.
    fc.assert(
      fc.property(hiddenReportCaseArb, (scenario) => {
        const { withReport, withoutReport } = laterSignals(scenario);
        expect(withReport).toBeGreaterThanOrEqual(withoutReport - TOLERANCE);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 11: A hidden or untracked report never lowers the signal later
  // Validates: Requirements 10.2, 10.4
  it('Property 11: the generated reports often remove a tab that would have drained', () => {
    let raised = 0;
    for (const scenario of fc.sample(hiddenReportCaseArb, { numRuns: PROPERTY_RUNS, seed: 11 })) {
      const { withReport, withoutReport } = laterSignals(scenario);
      if (withReport > withoutReport + TOLERANCE) {
        raised += 1;
      }
    }
    expect(raised).toBeGreaterThan(0);
  });

  // Feature: extension-shell, Property 12: A report changes only its own tab
  // Validates: Requirements 10.1, 10.3
  // Property 12 also covers Requirement 10.5 at the reducer level: notViewingReportArb
  // gives hidden reports (what the validator makes of a Departing_Document's report),
  // and expectOnlyOwnTabChanged asserts such a report leaves no entry for its tab
  // and every other tab equal to the settled state, so it adds or refreshes none.
  it('Property 12: a report changes only its own tab', () => {
    fc.assert(
      fc.property(reportCaseArb, (scenario) => {
        expectOnlyOwnTabChanged(scenario);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 12: A report changes only its own tab
  // Validates: Requirements 10.1, 10.3
  it('Property 12: generated reports keep other tabs and abandon sessions', () => {
    let keptOtherTab = 0;
    let replacedOwnEntry = 0;
    let abandonedSession = 0;
    for (const scenario of fc.sample(reportCaseArb, { numRuns: PROPERTY_RUNS, seed: 12 })) {
      const outcome = expectOnlyOwnTabChanged(scenario);
      keptOtherTab += outcome.keptOtherTab ? 1 : 0;
      replacedOwnEntry += outcome.replacedOwnEntry ? 1 : 0;
      abandonedSession += outcome.abandonedSession ? 1 : 0;
    }
    expect(keptOtherTab).toBeGreaterThan(0);
    expect(replacedOwnEntry).toBeGreaterThan(0);
    expect(abandonedSession).toBeGreaterThan(0);
  });

  // Feature: extension-shell, Property 13: Settings changes are all-or-nothing and keep a running session
  // Validates: Requirements 11.2, 11.3, 11.4, 11.7
  it('Property 13: a settings change applies all its fields or none', () => {
    fc.assert(
      fc.property(settingsCaseArb, (scenario) => {
        expectSettingsChange(scenario);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 13: Settings changes are all-or-nothing and keep a running session
  // Validates: Requirements 11.2, 11.3, 11.4, 11.7
  it('Property 13: a running session keeps its start and length through settings changes', () => {
    fc.assert(
      fc.property(settingsSequenceArb, (sequence) => {
        runSettingsSequence(sequence);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 13: Settings changes are all-or-nothing and keep a running session
  // Validates: Requirements 11.2, 11.3, 11.4, 11.7
  it('Property 13: generated changes are rejected, replace overrides and toggle demo mode', () => {
    let rejected = 0;
    let replacedOverrides = 0;
    let toggledDemoWhileRunning = 0;
    for (const scenario of fc.sample(settingsCaseArb, { numRuns: PROPERTY_RUNS, seed: 13 })) {
      const outcome = expectSettingsChange(scenario);
      rejected += outcome.rejected ? 1 : 0;
      replacedOverrides += outcome.replacedOverrides ? 1 : 0;
      toggledDemoWhileRunning += outcome.toggledDemoWhileRunning ? 1 : 0;
    }
    let sequenceToggles = 0;
    for (const sequence of fc.sample(settingsSequenceArb, { numRuns: PROPERTY_RUNS, seed: 13 })) {
      sequenceToggles += runSettingsSequence(sequence);
    }
    expect(rejected).toBeGreaterThan(0);
    expect(replacedOverrides).toBeGreaterThan(0);
    expect(toggledDemoWhileRunning).toBeGreaterThan(0);
    expect(sequenceToggles).toBeGreaterThan(0);
  });

  // Feature: extension-shell, Property 14: set-signal obeys demo mode
  // Validates: Requirements 11.5, 11.6
  it('Property 14: set-signal sets the value in demo mode and is ignored otherwise', () => {
    fc.assert(
      fc.property(setSignalCaseArb, (scenario) => {
        expectSetSignal(scenario);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 14: set-signal obeys demo mode
  // Validates: Requirements 11.5, 11.6
  it('Property 14: generated cases change the signal in demo mode and differ outside it', () => {
    let changedInDemo = 0;
    let ignoredOutsideDemo = 0;
    for (const scenario of fc.sample(setSignalCaseArb, { numRuns: PROPERTY_RUNS, seed: 14 })) {
      const outcome = expectSetSignal(scenario);
      changedInDemo += outcome.changedInDemo ? 1 : 0;
      ignoredOutsideDemo += outcome.ignoredOutsideDemo ? 1 : 0;
    }
    expect(changedInDemo).toBeGreaterThan(0);
    expect(ignoredOutsideDemo).toBeGreaterThan(0);
  });

  // Feature: extension-shell, Property 7: Replay is deterministic
  // Validates: Requirements 3.8, 7.3, 7.6, 7.7
  it('Property 7: worker replays of the same messages and alarms give the same state', () => {
    // Each input goes through validateMessage, repairState of the stored JSON
    // and reduceEvent, and the result is stored as JSON, as the worker does.
    // Replaying twice, with an unrelated replay in between or interleaved step
    // by step, must give identical storage and results, so nothing is held in
    // memory between calls; the inputs must come back unchanged.
    fc.assert(
      fc.property(workerScenarioArb, workerScenarioArb, (scenario, other) => {
        const stateBefore = structuredClone(scenario.state);
        const deliveriesBefore = snapshot(scenario.deliveries);
        const first = replayWorker(scenario);
        const unrelated = replayWorker(other);
        const second = replayWorker(scenario);
        const [interleaved, interleavedOther] = replayBoth(scenario, other);

        expect(second).toStrictEqual(first);
        expect(interleaved).toStrictEqual(first);
        expect(interleavedOther).toStrictEqual(unrelated);
        // Storage's JSON round trip and repair lose nothing: the same final
        // state as reducing in memory with no storage in between.
        expect(first.stored).toEqual(replayInMemory(scenario));
        expect(scenario.state).toEqual(stateBefore);
        if (deliveriesBefore !== null) {
          expect(scenario.deliveries).toEqual(deliveriesBefore.value);
        }
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 7: Replay is deterministic
  // Validates: Requirements 3.8, 7.3, 7.6, 7.7
  it('Property 7: the same Events give the same states, replayed twice or interleaved', () => {
    fc.assert(
      fc.property(eventSequenceArb, eventSequenceArb, (sequence, other) => {
        const before = structuredClone(sequence);
        const first = replayEvents(sequence);
        const unrelated = replayEvents(other);
        const second = replayEvents(sequence);
        const [interleaved, interleavedOther] = replayEventsBoth(sequence, other);

        expect(second).toStrictEqual(first);
        expect(interleaved).toStrictEqual(first);
        expect(interleavedOther).toStrictEqual(unrelated);
        expectSettleAndRepairRepeat(sequence);
        expect(sequence).toEqual(before);
      }),
      runs,
    );
  });

  // Feature: extension-shell, Property 7: Replay is deterministic
  // Validates: Requirements 3.8, 7.3, 7.6, 7.7
  it('Property 7: generated replays accept and reject messages and move the signal', () => {
    let accepted = 0;
    let rejected = 0;
    let changed = 0;
    for (const scenario of fc.sample(workerScenarioArb, { numRuns: PROPERTY_RUNS, seed: 7 })) {
      const run = replayWorker(scenario);
      for (const result of run.results) {
        if (result === null) {
          rejected += 1;
        } else {
          accepted += 1;
        }
      }
      const final = repairState(run.stored, scenario.state.settledAtMs);
      if (final.signal !== scenario.state.signal) {
        changed += 1;
      }
    }
    expect(accepted).toBeGreaterThan(0);
    expect(rejected).toBeGreaterThan(0);
    expect(changed).toBeGreaterThan(0);
  });
});
