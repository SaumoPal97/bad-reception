/**
 * The shortest time, in milliseconds, between two changes of the Stage_Announcer's
 * live region (Requirement 16.4).
 *
 * Invariants:
 * - Always 1000.
 */
export const STAGE_ANNOUNCE_INTERVAL_MS = 1000;

/** The Stage_Announcer's state between frames: the text last put in the region and when. */
export interface StageAnnouncerState {
  /** The text now in the live region ("" before the first change). */
  readonly text: string;
  /** When that text was put there, in milliseconds (-Infinity before the first change). */
  readonly changedAtMs: number;
}

/** What `announceStage` decided: whether the live region changes, and the state to keep. */
export interface StageAnnounceResult {
  readonly changed: boolean;
  readonly state: StageAnnouncerState;
}

/**
 * Returns the empty start: nothing has been announced yet.
 *
 * Invariants:
 * - `text` is "" and `changedAtMs` is -Infinity, so the first `announceStage` of any
 *   non-empty text at any finite time changes the region (finite − (−Infinity) is
 *   +Infinity, which passes the interval).
 * - Pure: returns a new plain object on every call.
 */
export function startStageAnnouncer(): StageAnnouncerState {
  return { text: '', changedAtMs: -Infinity };
}

/**
 * Decides whether the Stage_Announcer's live region changes now.
 *
 * Invariants:
 * - Pure and total: never throws, never mutates `state`, and uses no DOM, timer, clock
 *   or random source.
 * - Returns `{ changed: true, state: { text: want, changedAtMs: nowMs } }` exactly when
 *   `want !== state.text`, `nowMs` is finite and
 *   `nowMs - state.changedAtMs >= STAGE_ANNOUNCE_INTERVAL_MS`; otherwise returns
 *   `{ changed: false, state }` with the same state object.
 * - A NaN or ±Infinity `nowMs` never changes the region, so a stored `changedAtMs` is
 *   always finite or the starting -Infinity.
 * - So, for non-decreasing times, successive changes are at least
 *   STAGE_ANNOUNCE_INTERVAL_MS apart; and once `want` equals some T at every call from
 *   a time t onwards and finite calls keep arriving, the region holds T at every call
 *   from the later of t and (the last change before t) + STAGE_ANNOUNCE_INTERVAL_MS.
 */
export function announceStage(
  state: StageAnnouncerState,
  want: string,
  nowMs: number,
): StageAnnounceResult {
  if (
    want !== state.text &&
    Number.isFinite(nowMs) &&
    nowMs - state.changedAtMs >= STAGE_ANNOUNCE_INTERVAL_MS
  ) {
    return { changed: true, state: { text: want, changedAtMs: nowMs } };
  }
  return { changed: false, state };
}
