import type { EngineConfig } from './config';
import { SIGNAL_MAX, sanitiseSignal } from './sanitise';

export type FocusSession =
  | { readonly status: 'running'; readonly startedAtMs: number; readonly lengthMs: number }
  | { readonly status: 'completed'; readonly startedAtMs: number; readonly lengthMs: number }
  | { readonly status: 'abandoned'; readonly startedAtMs: number; readonly lengthMs: number };

export interface FocusResult {
  readonly session: FocusSession;
  readonly signal: number;
}

const MS_PER_MINUTE = 60_000;

/**
 * Starts a focus session.
 *
 * Invariants: pure and never throws; reads no clock (the time is an argument);
 * returns a running session that holds the start time and a copy of the
 * configured length in milliseconds, so a later settings change does not
 * alter it; a non-finite start time is stored as 0.
 */
export function startFocusSession(nowMs: number, config: EngineConfig): FocusSession {
  return {
    status: 'running',
    startedAtMs: Number.isFinite(nowMs) ? nowMs : 0,
    lengthMs: config.focusSessionMinutes * MS_PER_MINUTE,
  };
}

/**
 * Completes a focus session and applies the bonus.
 *
 * Invariants: pure and never throws; only a running session with
 * nowMs >= startedAtMs + lengthMs completes, and then the result signal is
 * min(100, sanitised signal + focusBonus); every other case returns the same
 * session and the sanitised signal, so the bonus applies at most once and
 * never before the full length has passed; the result signal is in 0..100.
 */
export function completeFocusSession(
  session: FocusSession,
  signal: number,
  nowMs: number,
  config: EngineConfig,
): FocusResult {
  const current = sanitiseSignal(signal);
  if (session.status !== 'running' || !(nowMs >= session.startedAtMs + session.lengthMs)) {
    return { session, signal: current };
  }
  return {
    session: { status: 'completed', startedAtMs: session.startedAtMs, lengthMs: session.lengthMs },
    signal: Math.min(SIGNAL_MAX, current + config.focusBonus),
  };
}

/**
 * Abandons a focus session. No bonus is ever given.
 *
 * Invariants: pure and never throws; a running session becomes abandoned;
 * a completed or abandoned session is returned unchanged; the result signal
 * is the sanitised input signal, never raised.
 */
export function abandonFocusSession(session: FocusSession, signal: number): FocusResult {
  const current = sanitiseSignal(signal);
  if (session.status !== 'running') {
    return { session, signal: current };
  }
  return {
    session: { status: 'abandoned', startedAtMs: session.startedAtMs, lengthMs: session.lengthMs },
    signal: current,
  };
}
