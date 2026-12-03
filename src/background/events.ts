import {
  DEFAULT_CONFIG,
  abandonFocusSession,
  activeConfig,
  createConfig,
  sanitiseSignal,
  settle,
  startFocusSession,
  validateConfig,
  type EngineConfig,
  type FocusAbandonedBy,
  type RateOverrides,
  type Settings,
  type StoredState,
  type TabEntry,
} from '../engine';
import type { Intent } from '../intent';

/**
 * The settings an `update-settings` message may change. Every field is optional;
 * `rateOverrides`, when present, replaces the stored overrides as a whole.
 */
export interface PartialSettingsMessage {
  readonly demoMode?: boolean;
  readonly calmEffects?: boolean;
  readonly muteEffectsSound?: boolean;
  readonly phoneWindow?: boolean;
  readonly rateOverrides?: RateOverrides;
}

/** One input to the Event_Reducer: a Page_Report, a control message or an alarm. */
export type Event =
  | {
      readonly kind: 'report';
      readonly tabId: number;
      readonly intent: Intent;
      readonly visible: boolean;
    }
  | { readonly kind: 'get-state' }
  | { readonly kind: 'start-focus' }
  | { readonly kind: 'cancel-focus' }
  | { readonly kind: 'update-settings'; readonly settings: PartialSettingsMessage }
  | { readonly kind: 'set-signal'; readonly signal: number }
  | { readonly kind: 'tick' }
  | { readonly kind: 'focus-end' };

/** The next Stored_State and the response to send for the Event. */
export interface ReduceResult {
  readonly state: StoredState;
  readonly response: { readonly ok: true; readonly state: StoredState } | { readonly ok: false };
}

const CONFIG_KEYS = Object.keys(DEFAULT_CONFIG) as readonly (keyof EngineConfig)[];

/** Replaces -0 with 0, so a stored number survives a JSON round trip unchanged. */
function noNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function isConfigKey(key: string): key is keyof EngineConfig {
  return (CONFIG_KEYS as readonly string[]).includes(key);
}

/** A tab id that can be a Tab_Entry key: a safe integer of 0 or more. */
function isTabId(tabId: number): boolean {
  return Number.isSafeInteger(tabId) && tabId >= 0;
}

function isRunning(state: StoredState): boolean {
  return state.focus !== null && state.focus.status === 'running';
}

/** The tabs map with one entry removed. A new object; the input is not changed. */
function withoutTab(
  tabs: StoredState['tabs'],
  key: string,
): { readonly [tabId: string]: TabEntry } {
  const next: { [tabId: string]: TabEntry } = {};
  for (const [tabId, entry] of Object.entries(tabs)) {
    if (tabId !== key) {
      next[tabId] = entry;
    }
  }
  return next;
}

/**
 * Abandons the session when it is running and records why. Otherwise returns
 * the state unchanged (the reason is not touched).
 */
function abandonIfRunning(
  state: StoredState,
  reason: Exclude<FocusAbandonedBy, null>,
): StoredState {
  if (state.focus === null || state.focus.status !== 'running') {
    return state;
  }
  const result = abandonFocusSession(state.focus, state.signal);
  return {
    ...state,
    focus: result.session,
    focusAbandonedBy: reason,
    signal: noNegativeZero(result.signal),
  };
}

/**
 * Keeps focusAbandonedBy only beside an abandoned session, so the returned
 * state always satisfies the Stored_State invariant. For a valid input every
 * path already does this; the check only guards against an invalid one.
 */
function withReasonInvariant(state: StoredState): StoredState {
  if (state.focusAbandonedBy === null) {
    return state;
  }
  if (state.focus !== null && state.focus.status === 'abandoned') {
    return state;
  }
  return { ...state, focusAbandonedBy: null };
}

function reduceReport(
  state: StoredState,
  tabId: number,
  intent: Intent,
  visible: boolean,
): StoredState {
  if (!isTabId(tabId)) {
    return state;
  }
  const key = String(tabId);
  if (visible && intent !== 'untracked') {
    const entry: TabEntry = { context: intent, lastReportMs: state.settledAtMs };
    return abandonIfRunning({ ...state, tabs: { ...state.tabs, [key]: entry } }, 'tracked-site');
  }
  if (!Object.hasOwn(state.tabs, key)) {
    return state;
  }
  return { ...state, tabs: withoutTab(state.tabs, key) };
}

function reduceStartFocus(state: StoredState): StoredState {
  if (isRunning(state)) {
    return state;
  }
  const config = activeConfig(state.settings);
  const focusConfig: EngineConfig = state.settings.demoMode
    ? { ...config, focusSessionMinutes: config.focusSessionMinutes / config.demoMultiplier }
    : config;
  return {
    ...state,
    focus: startFocusSession(state.settledAtMs, focusConfig),
    focusAbandonedBy: null,
  };
}

/**
 * A plain copy of the overrides when every field is a finite EngineConfig number
 * and createConfig of them passes validateConfig, otherwise null.
 */
function acceptedOverrides(overrides: RateOverrides): RateOverrides | null {
  const copy: { [field: string]: number } = {};
  const partial: { -readonly [K in keyof EngineConfig]?: number } = {};
  for (const [key, value] of Object.entries(overrides)) {
    if (!isConfigKey(key) || !Number.isFinite(value)) {
      return null;
    }
    const field = noNegativeZero(value);
    copy[key] = field;
    partial[key] = field;
  }
  return validateConfig(createConfig(partial)).ok ? copy : null;
}

function reduceUpdateSettings(state: StoredState, change: PartialSettingsMessage): StoredState {
  let rateOverrides = state.settings.rateOverrides;
  if (change.rateOverrides !== undefined) {
    const accepted = acceptedOverrides(change.rateOverrides);
    if (accepted === null) {
      return state;
    }
    rateOverrides = accepted;
  }
  const settings: Settings = {
    demoMode: change.demoMode ?? state.settings.demoMode,
    calmEffects: change.calmEffects ?? state.settings.calmEffects,
    muteEffectsSound: change.muteEffectsSound ?? state.settings.muteEffectsSound,
    phoneWindow: change.phoneWindow ?? state.settings.phoneWindow,
    rateOverrides,
  };
  return { ...state, settings };
}

function reduceSetSignal(state: StoredState, signal: number): StoredState {
  if (!state.settings.demoMode) {
    return state;
  }
  return { ...state, signal: noNegativeZero(sanitiseSignal(signal)) };
}

/** Compile-time check that every Event kind has a case. */
function unhandledEvent(event: never): void {
  void event;
}

function apply(state: StoredState, event: Event): StoredState {
  switch (event.kind) {
    case 'report':
      return reduceReport(state, event.tabId, event.intent, event.visible);
    case 'start-focus':
      return reduceStartFocus(state);
    case 'cancel-focus':
      return abandonIfRunning(state, 'cancel');
    case 'update-settings':
      return reduceUpdateSettings(state, event.settings);
    case 'set-signal':
      return reduceSetSignal(state, event.signal);
    case 'get-state':
    case 'tick':
    case 'focus-end':
      return state;
    default:
      unhandledEvent(event);
      return state;
  }
}

/**
 * Handles one Event (the Event_Reducer).
 *
 * Invariants:
 * - pure and never throws for a valid Stored_State, any Event and any clock
 *   reading, including NaN and infinities; reads only its arguments and uses no
 *   Chrome API, DOM, storage, timer or clock; never mutates its inputs;
 * - always settles first with settle(state, nowMs), so the result's settledAtMs
 *   is the Effective_Time, then applies the one event to the settled state;
 * - a Viewing report (visible, intent passive or intentional) sets that tab's
 *   Tab_Entry to the intent and the Effective_Time, and abandons a session that
 *   is still running after settling (no bonus is ever given for it);
 * - a hidden or untracked report removes that tab's Tab_Entry if present;
 *   a report changes no other tab (apart from the Settler's pruning), and a
 *   report whose tabId is not a safe integer of 0 or more only settles;
 * - start-focus starts a session at the Effective_Time only when none is
 *   running, with lengthMs the Active_Config's focusSessionMinutes x 60000,
 *   divided by demoMultiplier when demo mode is on;
 * - cancel-focus abandons a running session and keeps the settled signal;
 * - update-settings sets each field the message holds and keeps the others;
 *   rateOverrides replace the stored ones as a whole, and when they are not all
 *   finite EngineConfig fields or fail validateConfig after createConfig, none
 *   of the message is applied; a running session's lengthMs never changes;
 * - set-signal sets the sanitised signal only with demo mode on;
 * - get-state, tick and focus-end only settle (a due focus bonus is applied by
 *   the Settler, so it is added at most once whichever event comes first);
 * - focusAbandonedBy is set to cancel when cancel-focus abandons a running
 *   session, to tracked-site when a Viewing report abandons one, and to null
 *   when start-focus starts one; every other event (and a cancel-focus or
 *   start-focus that changes no session) leaves the settled value; every
 *   returned state has focusAbandonedBy null unless focus is an abandoned
 *   session (a state that breaks this on input is corrected on output);
 * - the returned state satisfies Requirement 1 (signal finite in 0..100) and
 *   the response is { ok: true, state } with that same state.
 */
export function reduceEvent(state: StoredState, event: Event, nowMs: number): ReduceResult {
  const next = withReasonInvariant(apply(settle(state, nowMs), event));
  return { state: next, response: { ok: true, state: next } };
}
