/** The shortest time, in ms, between two changes of one Full_Frame_Element. */
export const GUARD_GAP_MS = 500;

/** How long, in ms, a Full_Frame_Element's on/off change is faded over in normal mode. */
export const FADE_MS = 300;

/**
 * The guard state of one Full_Frame_Element: whether it is shown, and when (in ms on the
 * renderer's own time line) `shown` last changed. `changedAtMs` is null for a fresh guard.
 */
export interface FlashGuard {
  readonly shown: boolean;
  readonly changedAtMs: number | null;
}

/** The time of the last change, or null when there is none or it is not a finite number. */
function lastChange(g: FlashGuard): number | null {
  const at = g.changedAtMs;
  return at !== null && Number.isFinite(at) ? at : null;
}

/**
 * A fresh guard for an element that starts shown or hidden.
 *
 * Invariants:
 * - pure; `shown` defaults to false and `changedAtMs` is null, so the first change is never
 *   held back and `fadeOpacity` gives the shown value's opacity (1 or 0) at every time.
 */
export function startGuard(shown = false): FlashGuard {
  return { shown, changedAtMs: null };
}

/**
 * Moves the guard towards the wanted state, refusing a change within GUARD_GAP_MS of the last.
 *
 * Invariants:
 * - pure and never throws; never mutates `g`;
 * - returns `g` itself when `wanted === g.shown`, when `nowMs` is not a finite number, or when
 *   the last change was less than GUARD_GAP_MS before `nowMs`; a time before the last change
 *   (time running backwards) counts as less than GUARD_GAP_MS after it, so it never lets a
 *   change through early;
 * - otherwise returns `{ shown: wanted, changedAtMs: nowMs }`, so every guard it builds has a
 *   finite `changedAtMs`;
 * - a guard with a null or non-finite `changedAtMs` has no last change, so its first change
 *   goes through at once;
 * - so, for non-decreasing times, the changes of `shown` are at least GUARD_GAP_MS apart (at
 *   most 3 in any closed 1000 ms window), and a wish that stays the same for GUARD_GAP_MS is
 *   shown by the end of it.
 */
export function guardStep(g: FlashGuard, wanted: boolean, nowMs: number): FlashGuard {
  if (wanted === g.shown || !Number.isFinite(nowMs)) {
    return g;
  }
  const at = lastChange(g);
  if (at !== null && !(nowMs - at >= GUARD_GAP_MS)) {
    return g;
  }
  return { shown: wanted, changedAtMs: nowMs };
}

/**
 * The element's opacity at `nowMs`, fading linearly from the old value to the shown one over
 * `fadeMs` after the last change (FADE_MS normally, 1000 for the calm Test_Card).
 *
 * Invariants:
 * - pure and never throws, for any numbers including NaN and infinities; never mutates `g`;
 * - the result is always in 0..1;
 * - with no last change (`changedAtMs` null or not finite) the result is 1 when shown and 0
 *   when hidden;
 * - otherwise it is the old value (the opposite of `shown`) at or before the change, including
 *   at a time before it, and moves monotonically towards the new value as `nowMs` grows,
 *   by at most `elapsed / fadeMs` over any `elapsed` ms, reaching the new value exactly
 *   `fadeMs` after the change and staying there;
 * - a `fadeMs` that is not a finite number above 0 means no fade: the new value from the
 *   change onwards; a NaN `nowMs` counts as long after the change.
 */
export function fadeOpacity(g: FlashGuard, nowMs: number, fadeMs: number): number {
  const target = g.shown ? 1 : 0;
  const at = lastChange(g);
  if (at === null) {
    return target;
  }
  const elapsed = nowMs - at;
  if (Number.isNaN(elapsed)) {
    return target;
  }
  const old = 1 - target;
  if (!(Number.isFinite(fadeMs) && fadeMs > 0)) {
    return elapsed >= 0 ? target : old;
  }
  const progress = Math.min(1, Math.max(0, elapsed / fadeMs));
  return old + (target - old) * progress;
}
