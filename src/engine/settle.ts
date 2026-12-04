import type { EngineConfig } from './config';
import { completeFocusSession, type FocusSession } from './focus';
import {
  MAX_ELAPSED_MS,
  SIGNAL_MAX,
  SIGNAL_MIN,
  sanitiseSignal,
  type ViewingContext,
} from './sanitise';
import { advanceSignal } from './signal';
import { activeConfig, type StoredState, type TabEntry } from './state';
import {
  pruneWeek,
  recordFocus,
  recordViewing,
  recordZero,
  type DayRecord,
} from './week';

/**
 * How long after its last report a tab still counts as viewing: 25 s of real
 * time. Never scaled by demo mode.
 */
export const STALE_LIMIT_MS = 25_000;

/** How often a visible content script reports: 10 s of real time. Never scaled by demo mode. */
export const HEARTBEAT_MS = 10_000;

/** Replaces -0 with 0, so a stored number survives a JSON round trip unchanged. */
function noNegativeZero(value: number): number {
  return value === 0 ? 0 : value;
}

/**
 * The Effective_Time for a clock reading.
 *
 * Invariants: pure and never throws; returns the larger of nowMs and
 * state.settledAtMs; a NaN or infinite nowMs counts as settledAtMs, so the
 * result is finite for a valid Stored_State and never earlier than
 * settledAtMs (time never runs backwards in the stored state).
 */
export function effectiveTime(state: StoredState, nowMs: number): number {
  const from = state.settledAtMs;
  return noNegativeZero(Number.isFinite(nowMs) ? Math.max(nowMs, from) : from);
}

/**
 * The Combined_Context at a moment within a settled interval.
 *
 * Invariants: pure and never throws; a Tab_Entry counts at moment m when
 * m < lastReportMs + STALE_LIMIT_MS (the caller passes moments at or after
 * settledAtMs, where every Viewing_Window starts); returns 'passive' if any
 * counted entry is passive, otherwise 'intentional' if any is intentional,
 * otherwise 'away'; the result does not depend on the order of the tabs, and
 * a NaN moment counts no entry.
 */
export function combinedContextAt(
  tabs: { readonly [tabId: string]: TabEntry },
  momentMs: number,
): ViewingContext {
  let intentional = false;
  for (const entry of Object.values(tabs)) {
    if (momentMs < entry.lastReportMs + STALE_LIMIT_MS) {
      if (entry.context === 'passive') {
        return 'passive';
      }
      intentional = true;
    }
  }
  return intentional ? 'intentional' : 'away';
}

/**
 * One constant-context part of the settled interval.
 *
 * Within the engine's 365-day cap (after demo scaling) this is exactly one
 * advanceSignal call. A longer part (only an away stretch after a long gap can
 * be that long, because viewing parts last at most STALE_LIMIT_MS) continues
 * the same linear step past the cap instead of stopping at it, so splitting a
 * long gap at any moment gives the same result as settling it whole.
 */
function advancePart(
  signal: number,
  context: ViewingContext,
  elapsedMs: number,
  demoMode: boolean,
  config: EngineConfig,
): number {
  const scaledMs = demoMode ? elapsedMs * config.demoMultiplier : elapsedMs;
  if (scaledMs <= MAX_ELAPSED_MS) {
    return advanceSignal({ signal, context, elapsedMs, demoMode }, config);
  }
  const current = sanitiseSignal(signal);
  // The change over one full cap, measured from the bound it moves away from,
  // so it is clamped only when one cap already crosses the whole range.
  const start = context === 'away' ? SIGNAL_MIN : SIGNAL_MAX;
  const capped = advanceSignal(
    { signal: start, context, elapsedMs: MAX_ELAPSED_MS, demoMode: false },
    config,
  );
  const capStep = Math.abs(capped - start);
  if (capStep === 0) {
    return current;
  }
  const delta = capStep * (scaledMs / MAX_ELAPSED_MS);
  return context === 'away'
    ? Math.min(SIGNAL_MAX, current + delta)
    : Math.max(SIGNAL_MIN, current - delta);
}

interface FocusStep {
  readonly focus: FocusSession | null;
  readonly signal: number;
}

/** The Session_End of a running session, or null when there is none. */
function runningSessionEnd(focus: FocusSession | null): number | null {
  if (focus === null || focus.status !== 'running') {
    return null;
  }
  return focus.startedAtMs + focus.lengthMs;
}

/** Completes a running session whose Session_End is at or before atMs. Otherwise no change. */
function completeIfDue(step: FocusStep, atMs: number, config: EngineConfig): FocusStep {
  if (step.focus === null || step.focus.status !== 'running') {
    return step;
  }
  const result = completeFocusSession(step.focus, step.signal, atMs, config);
  return { focus: result.session, signal: result.signal };
}

/** The Viewing_Window ends and the Session_End strictly inside (from, to), ascending, unique. */
function breakpoints(
  tabs: { readonly [tabId: string]: TabEntry },
  sessionEndMs: number | null,
  from: number,
  to: number,
): readonly number[] {
  const points: number[] = [];
  for (const entry of Object.values(tabs)) {
    points.push(entry.lastReportMs + STALE_LIMIT_MS);
  }
  if (sessionEndMs !== null) {
    points.push(sessionEndMs);
  }
  const inside = points.filter((point) => point > from && point < to);
  inside.sort((a, b) => a - b);
  return inside.filter((point, index) => index === 0 || point !== inside[index - 1]);
}

/**
 * Settles a Stored_State to the Effective_Time of a clock reading (the Settler).
 *
 * Invariants:
 * - pure and never throws for a valid Stored_State and any clock reading,
 *   including NaN and infinities; reads no clock, storage, timer, DOM or
 *   Chrome API; never mutates the input;
 * - settledAtMs of the result is effectiveTime(state, nowMs); a NaN,
 *   infinite or earlier reading lets no time pass;
 * - the interval from settledAtMs to the Effective_Time is split at every
 *   Viewing_Window end (lastReportMs + STALE_LIMIT_MS) and at a running
 *   session's Session_End that lie strictly inside it; each part gets one
 *   advanceSignal step with its Combined_Context, settings.demoMode and the
 *   Active_Config (a part longer than the engine's 365-day cap continues the
 *   same linear step past the cap);
 * - the stale limit is real time: demo mode scales the steps, never the
 *   Viewing_Window ends or the Session_End;
 * - a running session completes with completeFocusSession at its Session_End
 *   when that lies inside the interval (steps before it, then the bonus, then
 *   steps after it), at the input settledAtMs when it is at or before it, and
 *   at the Effective_Time when it equals it; later ends leave it running;
 * - every Tab_Entry with lastReportMs + STALE_LIMIT_MS at or before the
 *   Effective_Time is removed; the others are kept unchanged;
 * - settings is returned unchanged (the same object); signal is finite in
 *   0..100; with no counted tabs the signal never falls;
 * - focusAbandonedBy is returned unchanged: the Settler never abandons a
 *   session, and one it completes was running, so for a valid Stored_State
 *   the field is already null and stays null beside the completed session;
 * - settling to t1 and then to t2 >= t1 equals settling to t2, with the
 *   signal equal within floating-point error and every other field exactly
 *   equal, and the result does not depend on the order of the tabs.
 */
export function settle(state: StoredState, nowMs: number): StoredState {
  const config = activeConfig(state.settings);
  const demoMode = state.settings.demoMode;
  const from = state.settledAtMs;
  const to = effectiveTime(state, nowMs);

  const sessionEndMs = runningSessionEnd(state.focus);

  let step: FocusStep = { focus: state.focus, signal: sanitiseSignal(state.signal) };
  let week: readonly DayRecord[] = state.week ?? [];
  const completeAt = (atMs: number): void => {
    const wasRunning = step.focus?.status === 'running';
    step = completeIfDue(step, atMs, config);
    const after: FocusSession['status'] | undefined = step.focus?.status;
    if (wasRunning && after === 'completed') {
      week = recordFocus(week, atMs);
    }
  };
  let partStart = from;
  completeAt(partStart);
  for (const partEnd of [...breakpoints(state.tabs, sessionEndMs, from, to), to]) {
    if (partEnd > partStart) {
      const context = combinedContextAt(state.tabs, partStart);
      const signal = advancePart(step.signal, context, partEnd - partStart, demoMode, config);
      week = recordViewing(week, context, partStart, partEnd);
      if (step.signal > 0 && signal === 0) {
        week = recordZero(week, partEnd);
      }
      step = { focus: step.focus, signal };
      partStart = partEnd;
    }
    completeAt(partStart);
  }

  const tabs: { [tabId: string]: TabEntry } = {};
  for (const [tabId, entry] of Object.entries(state.tabs)) {
    if (entry.lastReportMs + STALE_LIMIT_MS > to) {
      tabs[tabId] = entry;
    }
  }

  const keptWeek = pruneWeek(week, to);
  return {
    version: state.version,
    signal: noNegativeZero(sanitiseSignal(step.signal)),
    settledAtMs: to,
    tabs,
    focus: step.focus,
    focusAbandonedBy: state.focusAbandonedBy,
    settings: state.settings,
    ...(state.week === undefined && keptWeek.length === 0 ? {} : { week: keptWeek }),
  };
}
