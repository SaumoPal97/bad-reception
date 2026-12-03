/** The loudest the hiss may be, as a fraction of the page's own volume. */
export const HISS_MAX = 0.3;

/** Everything the hiss gain depends on, read once per frame by the TV_Renderer. */
export interface HissInput {
  /** The TV_Look `hissLevel`, from 0 to 1. */
  readonly hissLevel: number;
  /** The video element's volume, from 0 to 1. */
  readonly volume: number;
  /** True when the video is muted. */
  readonly muted: boolean;
  /** True when the video is paused. */
  readonly paused: boolean;
  /** True when the "Mute effects sound" setting is on. */
  readonly muteSetting: boolean;
  /** True when the page is visible. */
  readonly visible: boolean;
}

/** Clamps a number to 0..1, counting non-finite values (NaN, ±Infinity) as 0. */
function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * Returns the gain for the hiss, as a multiple of full scale.
 *
 * Invariants:
 * - The result is always a finite number from 0 to `HISS_MAX`.
 * - The result is never above the volume clamped to 0..1, so the hiss is never
 *   louder than the page's own sound.
 * - The result is 0 whenever the video is muted or paused, the mute setting is on
 *   or the page is hidden.
 * - Otherwise it equals `HISS_MAX × hissLevel × volume`, each clamped to 0..1 with
 *   non-finite values counted as 0.
 * - Pure: the same input always gives the same result.
 */
export function hissGain(input: HissInput): number {
  if (input.muted || input.paused || input.muteSetting || !input.visible) return 0;
  return HISS_MAX * clamp01(input.hissLevel) * clamp01(input.volume);
}
