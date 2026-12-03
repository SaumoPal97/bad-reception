/**
 * The Announce_Interval: the shortest time, in milliseconds, between two changes of
 * the Live_Region.
 *
 * Invariants:
 * - Always 5000.
 */
export const ANNOUNCE_INTERVAL_MS = 5000;

/** The Live_Region's state between calls: the text last put there and when. */
export interface AnnouncerState {
  /** The text currently in the Live_Region ("" before the first change). */
  readonly text: string;
  /** When that text was put there, in milliseconds (-Infinity before the first change). */
  readonly changedAtMs: number;
}

/** What `announce` decided: whether to change the Live_Region, and the state to keep. */
export interface AnnounceResult {
  readonly changed: boolean;
  readonly state: AnnouncerState;
}

/**
 * Returns the empty start: no text has been announced yet.
 *
 * Invariants:
 * - `text` is "" and `changedAtMs` is -Infinity, so the first `announce` of any
 *   non-empty text changes the Live_Region whatever the clock reading.
 * - Pure: returns a new plain object on every call.
 */
export function startAnnouncer(): AnnouncerState {
  return { text: '', changedAtMs: -Infinity };
}

/**
 * Decides whether to change the Live_Region now (the Announcer).
 *
 * Invariants:
 * - Pure and total: never throws, never mutates `state`, and uses no DOM, timer,
 *   clock or random source.
 * - Returns `{ changed: true, state: { text: want, changedAtMs: nowMs } }` exactly
 *   when `want !== state.text` and `nowMs - state.changedAtMs >= ANNOUNCE_INTERVAL_MS`;
 *   otherwise returns `{ changed: false, state }` with the same state object.
 * - So, for non-decreasing clock readings, successive changes are at least
 *   ANNOUNCE_INTERVAL_MS apart, and once the wanted text stays equal to some T from a
 *   time t onward, the Live_Region holds T from the later of t and
 *   (last change + ANNOUNCE_INTERVAL_MS) onward.
 * - The first call (from `startAnnouncer`) always changes for a non-empty `want`,
 *   even when `nowMs` is NaN or -Infinity: a state that has never changed counts as
 *   the interval having passed. After that, a NaN `nowMs` never changes the text,
 *   because the time comparison is false; a change made at a NaN reading stores NaN
 *   as `changedAtMs`, which no later reading can pass.
 */
export function announce(state: AnnouncerState, want: string, nowMs: number): AnnounceResult {
  if (want === state.text) return { changed: false, state };
  const neverChanged = state.changedAtMs === -Infinity;
  if (!neverChanged && !(nowMs - state.changedAtMs >= ANNOUNCE_INTERVAL_MS)) {
    return { changed: false, state };
  }
  return { changed: true, state: { text: want, changedAtMs: nowMs } };
}
