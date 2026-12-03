import { sanitiseSignal } from '../../engine';

/** Slew_Rate: the most the Displayed_Reading's signal moves per second, in signal points. */
export const SLEW_RATE = 50;

/** Burst_Onset_Rate: the slew limit at the start of a Burst, so the picture clears in 250 ms. */
export const BURST_ONSET_RATE = 400;

/** Ease_Duration: after a Burst, the target falls from 100 to the live signal over this time. */
export const EASE_MS = 2000;

/**
 * Moves the displayed signal from `previous` towards `target` by at most
 * `ratePerSecond × elapsedMs / 1000` signal points.
 *
 * Invariants:
 * - pure and never throws for any numbers, including NaN and infinities; reads no clock,
 *   timer, DOM or Chrome API;
 * - `previous` and `target` are first clamped to 0..100, with NaN as 100 (sanitiseSignal);
 * - a negative, NaN or infinite `elapsedMs` counts as 0, and a negative or NaN rate
 *   counts as 0; with no time or no rate the clamped `previous` is returned;
 * - the result is a finite signal from 0 to 100 that lies between the clamped `previous`
 *   and the clamped `target`, inclusive, so it never overshoots the target;
 * - when the target is within reach (the gap is at most the step) the result is exactly
 *   the clamped target; otherwise it moves by the full step towards the target.
 */
export function slewSignal(
  previous: number,
  target: number,
  elapsedMs: number,
  ratePerSecond: number,
): number {
  const from = sanitiseSignal(previous);
  const to = sanitiseSignal(target);
  const elapsed = Number.isFinite(elapsedMs) && elapsedMs > 0 ? elapsedMs : 0;
  const rate = ratePerSecond > 0 ? ratePerSecond : 0;
  if (elapsed === 0 || rate === 0) {
    return from;
  }
  const step = (rate * elapsed) / 1000;
  const gap = to - from;
  if (Math.abs(gap) <= step) {
    return to;
  }
  // Clamping to the target keeps rounding in `from ± step` from passing it.
  return gap > 0 ? Math.min(to, from + step) : Math.max(to, from - step);
}
