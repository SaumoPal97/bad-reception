import type { Stage } from '../content/shared/stages';

/**
 * The popup's text helpers. Every function here is pure and total: it never
 * throws, keeps no state, and uses no DOM, Chrome API, timer, clock or random
 * source. Stage bounds are never written here; callers get stages from
 * stageForSignal and STAGE_THRESHOLDS in src/content/shared/stages.ts.
 */

const SIGNAL_MAX = 100;
const MS_PER_SECOND = 1000;
const MS_PER_MINUTE = 60_000;
const SECONDS_PER_MINUTE = MS_PER_MINUTE / MS_PER_SECOND;

const STAGE_NAMES: Readonly<Record<Stage, string>> = {
  0: 'Clear',
  1: 'Weak',
  2: 'Poor',
  3: 'Bad',
  4: 'Failing',
  5: 'Off-air',
};

/** Clamps to 0..100, with NaN as 100 (as stageForSignal and readingForSignal do). */
function clampSignal(signal: number): number {
  return Number.isNaN(signal) ? SIGNAL_MAX : Math.min(SIGNAL_MAX, Math.max(0, signal));
}

/** A finite, non-negative length in milliseconds; anything else counts as 0. */
function safeLengthMs(lengthMs: number): number {
  return Number.isFinite(lengthMs) && lengthMs > 0 ? lengthMs : 0;
}

/**
 * The Displayed_Signal: the whole number the popup shows.
 *
 * Invariants:
 * - pure and total; the input is first clamped to 0..100, with NaN counting
 *   as 100, -Infinity as 0 and Infinity as 100;
 * - returns 0 exactly when the clamped value is 0, 1 when it is above 0 and
 *   below 1, and Math.floor of it otherwise;
 * - always an integer from 0 to 100 (never -0), and idempotent on integers
 *   0..100;
 * - stageForSignal(displayedSignal(s)) equals stageForSignal(s) for every s,
 *   because every stage threshold is a whole number.
 */
export function displayedSignal(projectedSignal: number): number {
  const value = clampSignal(projectedSignal);
  if (value === 0) {
    return 0;
  }
  if (value < 1) {
    return 1;
  }
  return Math.floor(value);
}

/**
 * The Signal_Text: "Signal N of 100".
 *
 * Invariants: pure and total; N is displayedSignal(displayed) in base-10
 * digits, so N is always an integer 0..100 and, for a Displayed_Signal input,
 * N equals the input.
 */
export function signalText(displayed: number): string {
  return `Signal ${String(displayedSignal(displayed))} of 100`;
}

/**
 * The Stage_Name of a stage.
 *
 * Invariants: pure and total; Clear, Weak, Poor, Bad, Failing and Off-air for
 * stages 0, 1, 2, 3, 4 and 5; distinct names for distinct stages.
 */
export function stageName(stage: Stage): string {
  return STAGE_NAMES[stage];
}

/**
 * The Announce_Text for the Live_Region: "Signal N of 100, <Stage_Name>".
 *
 * Invariants: pure and total; equals signalText(displayed) + ", " +
 * stageName(stage).
 */
export function announceText(displayed: number, stage: Stage): string {
  return `${signalText(displayed)}, ${stageName(stage)}`;
}

/** What is happening to the signal now: the combined viewing context, or away. */
export type Activity = 'passive' | 'intentional' | 'away';

/**
 * The Activity_Text: one sentence about what is happening to the signal now
 * (Requirement 7).
 *
 * Invariants:
 * - pure and total; always returns one of the five Requirement 7 sentences;
 * - passive or intentional with displayedSignal(displayed) at 0 gives the
 *   no-signal-left sentence, which says the site is off the air and blocked until
 *   signal returns; above 0 gives the fast-drain sentence for passive
 *   and the slow-drain sentence for intentional;
 * - away gives the refilling sentence when the projected signal (clamped to
 *   0..100, NaN as 100) is below 100, and the full-signal sentence at 100.
 */
export function activityText(
  activity: Activity,
  displayed: number,
  projectedSignal: number,
): string {
  if (activity === 'passive' || activity === 'intentional') {
    if (displayedSignal(displayed) === 0) {
      return 'No signal left: the site is off the air and blocked until signal returns. It refills while you are away from tracked sites.';
    }
    return activity === 'passive'
      ? 'Draining fast: a feed, Short or autoplay is on screen.'
      : 'Draining slowly: a video you chose is on screen.';
  }
  if (clampSignal(projectedSignal) < SIGNAL_MAX) {
    return 'Refilling while you are away from tracked sites.';
  }
  return 'Full signal. Nothing is draining.';
}

/**
 * Countdown_Seconds: the whole seconds left in a running session.
 *
 * Invariants:
 * - pure and total; equals ceil(clamp(startedAtMs + lengthMs - settledAtMs,
 *   0, lengthMs) / 1000) for finite inputs with lengthMs > 0;
 * - a non-finite or non-positive lengthMs counts as 0, and a remaining time
 *   that is NaN counts as 0, so the result is always a finite integer;
 * - always at least 0 and at most ceil(lengthMs / 1000) (never -0);
 * - for fixed startedAtMs and lengthMs, never increases as settledAtMs grows.
 */
export function countdownSeconds(
  startedAtMs: number,
  lengthMs: number,
  settledAtMs: number,
): number {
  const length = safeLengthMs(lengthMs);
  const remaining = startedAtMs + length - settledAtMs;
  const clamped = Number.isNaN(remaining) ? 0 : Math.min(length, Math.max(0, remaining));
  const seconds = Math.ceil(clamped / MS_PER_SECOND);
  return seconds === 0 ? 0 : seconds;
}

/**
 * The Countdown text: "M:SS left".
 *
 * Invariants: pure and total; built from countdownSeconds of the same
 * arguments, with M the whole minutes and SS the remaining seconds padded to
 * two digits, followed by " left" (for example "18:42 left", "0:01 left").
 */
export function countdownText(startedAtMs: number, lengthMs: number, settledAtMs: number): string {
  const total = countdownSeconds(startedAtMs, lengthMs, settledAtMs);
  const minutes = Math.floor(total / SECONDS_PER_MINUTE);
  const seconds = total % SECONDS_PER_MINUTE;
  return `${String(minutes)}:${String(seconds).padStart(2, '0')} left`;
}

/**
 * The Session_Length_Text of a session length.
 *
 * Invariants: pure and total; a non-finite or non-positive length counts as 0;
 * "N-minute" when the length is a whole number of minutes (N = length /
 * 60000), otherwise "N-second" with N = ceil(length / 1000).
 */
export function sessionLengthText(lengthMs: number): string {
  const length = safeLengthMs(lengthMs);
  if (length % MS_PER_MINUTE === 0) {
    return `${String(length / MS_PER_MINUTE)}-minute`;
  }
  return `${String(Math.ceil(length / MS_PER_SECOND))}-second`;
}

/**
 * The Outcome_Text for the most recent focus session that is not running
 * (Requirement 10).
 *
 * Invariants:
 * - pure and total; always returns one of the five Requirement 10 sentences;
 * - null focus gives "No focus session yet.";
 * - a completed session gives the completed sentence with focusBonus written
 *   by String (no trailing zeros), stated with the 100 cap;
 * - an abandoned session gives the cancel, tracked-site or plain abandoned
 *   sentence for focusAbandonedBy cancel, tracked-site or null.
 */
export function outcomeText(
  focus: { readonly status: 'completed' | 'abandoned' } | null,
  focusAbandonedBy: 'cancel' | 'tracked-site' | null,
  focusBonus: number,
): string {
  if (focus === null) {
    return 'No focus session yet.';
  }
  if (focus.status === 'completed') {
    return `Last session completed and added up to ${String(focusBonus)} signal (the maximum is 100).`;
  }
  if (focusAbandonedBy === 'cancel') {
    return 'Last session abandoned: you cancelled it. No signal was added.';
  }
  if (focusAbandonedBy === 'tracked-site') {
    return 'Last session abandoned: you opened a tracked site during it. No signal was added.';
  }
  return 'Last session abandoned. No signal was added.';
}

/**
 * The focus hint for the current Focus_Action and demo mode
 * (Requirement 8.8 to 8.10).
 *
 * Invariants:
 * - pure and total; always returns one of the three Requirement 8 hints;
 * - cancel gives the abandon warning whatever demo mode is;
 * - start with demo mode on gives "Demo mode: a M-minute session runs in S
 *   seconds." with M = String(focusSessionMinutes) and S the demo length in
 *   seconds rounded up (a non-finite S is written as given);
 * - start with demo mode off gives the stay-away hint.
 */
export function focusHint(
  action: 'start' | 'cancel',
  demoMode: boolean,
  focusSessionMinutes: number,
  demoLengthSeconds: number,
): string {
  if (action === 'cancel') {
    return 'Opening a tracked site before the session ends abandons it.';
  }
  if (demoMode) {
    const seconds = Number.isFinite(demoLengthSeconds)
      ? Math.ceil(demoLengthSeconds)
      : demoLengthSeconds;
    return `Demo mode: a ${String(focusSessionMinutes)}-minute session runs in ${String(seconds)} seconds.`;
  }
  return 'Stay away from tracked sites until the session ends to get signal back.';
}

/**
 * The Demo_Label.
 *
 * Invariants: pure and total; null exactly when demoMode is false; otherwise
 * "Demo mode is on: time runs N times faster." with N = String(demoMultiplier),
 * so N has no trailing zeros (60 is "60", 2.5 is "2.5").
 */
export function demoLabel(demoMode: boolean, demoMultiplier: number): string | null {
  if (!demoMode) {
    return null;
  }
  return `Demo mode is on: time runs ${String(demoMultiplier)} times faster.`;
}
