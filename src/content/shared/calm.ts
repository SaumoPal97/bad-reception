/**
 * Returns the Calm_Flag: whether the Effects should use their calm, motionless treatments.
 *
 * Invariants:
 * - True exactly when `prefers-reduced-motion: reduce` matches or the stored
 *   `calmEffects` setting is on; false only when both are false.
 * - Either input alone is enough to turn calm mode on; neither can turn it off
 *   while the other is true.
 * - Pure: the same inputs always give the same result.
 */
export function calmFlag(prefersReducedMotion: boolean, calmEffects: boolean): boolean {
  return prefersReducedMotion || calmEffects;
}
