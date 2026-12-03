/**
 * Image reveal timing for phone mode (Requirement 21.1, 21.2).
 *
 * A feed image that first enters the viewport while `revealMs` is above 0 is covered by a
 * flat placeholder that uncovers it from the top, one row at a time, over `revealMs`. This
 * module decides the cover height and which images are revealing. It is pure: the DOM side
 * gives each image element a numeric key and passes in the current time.
 */

/** Smallest row height, in CSS pixels, that a reveal uncovers at a time. */
export const REVEAL_ROW_PX = 4;

/** Rows per image: the row height is `max(REVEAL_ROW_PX, ceil(h / REVEAL_ROWS))`. */
const REVEAL_ROWS = 40;

/** Most reveals that may be active at once. */
export const MAX_ACTIVE_REVEALS = 24;

/** Smallest image box, in CSS pixels on each side, that gets a reveal. */
export const REVEAL_MIN_IMAGE_PX = 64;

/**
 * Height in CSS pixels of the cover over the bottom of an image `elapsedMs` into a reveal
 * lasting `revealMs`.
 *
 * Invariants:
 * - The row height is `max(REVEAL_ROW_PX, ceil(imageHeight / 40))`, so at least 4 px.
 * - The result is `imageHeight` minus a whole number of rows while above 0, and is
 *   `imageHeight` at elapsed 0 or below.
 * - The result is 0 for every elapsed at or above `revealMs`.
 * - For a fixed image height and `revealMs`, the result never grows as `elapsedMs` grows.
 * - The result is always within 0 to `imageHeight`.
 * - A non-finite or non-positive `imageHeight` or `revealMs`, or a NaN or +Infinity
 *   `elapsedMs`, gives 0, so the image shows uncovered; −Infinity counts as before the start.
 */
export function revealCoverPx(imageHeight: number, elapsedMs: number, revealMs: number): number {
  if (!Number.isFinite(imageHeight) || imageHeight <= 0) return 0;
  if (!Number.isFinite(revealMs) || revealMs <= 0) return 0;
  if (Number.isNaN(elapsedMs) || elapsedMs >= revealMs) return 0;
  if (elapsedMs <= 0) return imageHeight;
  const rowPx = Math.max(REVEAL_ROW_PX, Math.ceil(imageHeight / REVEAL_ROWS));
  const rowCount = Math.ceil(imageHeight / rowPx);
  // Multiplying and dividing by positive constants keep the order of elapsed times, so
  // the uncovered row count never falls as time passes.
  const uncovered = Math.min(rowCount, Math.floor((elapsedMs * rowCount) / revealMs));
  if (uncovered >= rowCount) return 0;
  return imageHeight - uncovered * rowPx;
}

/**
 * Which images have been seen in this Visit and which are revealing.
 * `seen` holds every key ever noted; `active` maps a revealing key to its start time in ms.
 */
export interface RevealTracker {
  readonly seen: ReadonlySet<number>;
  readonly active: ReadonlyMap<number, number>;
}

/**
 * A tracker for the start of a Visit.
 *
 * Invariants: `seen` and `active` are empty, and each call returns a new tracker.
 */
export function emptyRevealTracker(): RevealTracker {
  return { seen: new Set<number>(), active: new Map<number, number>() };
}

/**
 * Notes that the image with `key` is in the viewport at `nowMs`.
 *
 * Invariants:
 * - A key already in `seen` returns `t` unchanged, so each key starts at most one reveal
 *   per Visit and a finished reveal never restarts.
 * - A new key is always added to `seen`. It also enters `active` with start `nowMs` only
 *   when `revealMs` is finite and above 0, `bigEnough` is true (the box is at least
 *   64 × 64 CSS px), `nowMs` is finite and fewer than 24 reveals are active. Otherwise it
 *   is remembered and never revealed.
 * - `active` never holds more than 24 keys, and every key in `active` is in `seen`.
 * - `t` is not changed; a new tracker is returned when anything changes.
 */
export function noteVisible(
  t: RevealTracker,
  key: number,
  nowMs: number,
  revealMs: number,
  bigEnough: boolean,
): RevealTracker {
  if (t.seen.has(key)) return t;
  const seen = new Set(t.seen);
  seen.add(key);
  const starts =
    bigEnough &&
    Number.isFinite(revealMs) &&
    revealMs > 0 &&
    Number.isFinite(nowMs) &&
    t.active.size < MAX_ACTIVE_REVEALS;
  if (!starts) return { seen, active: t.active };
  const active = new Map(t.active);
  active.set(key, nowMs);
  return { seen, active };
}

/**
 * Removes the reveals that have finished by `nowMs`.
 *
 * Invariants:
 * - A reveal stays active only while `nowMs − start` is finite and below `revealMs`.
 * - A non-finite or non-positive `revealMs` removes every active reveal, so all covers go
 *   at once when `revealMs` drops to 0.
 * - `seen` is kept as it is, so pruned keys never re-enter `active`.
 * - `t` is not changed; `t` itself is returned when nothing is removed.
 */
export function pruneDone(t: RevealTracker, nowMs: number, revealMs: number): RevealTracker {
  if (t.active.size === 0) return t;
  const live = Number.isFinite(revealMs) && revealMs > 0;
  const active = new Map<number, number>();
  for (const [key, start] of t.active) {
    const elapsed = nowMs - start;
    if (live && Number.isFinite(elapsed) && elapsed < revealMs) active.set(key, start);
  }
  if (active.size === t.active.size) return t;
  return { seen: t.seen, active };
}
