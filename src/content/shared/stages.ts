export type Stage = 0 | 1 | 2 | 3 | 4 | 5;

/** Lower bound of stages 0, 1, 2 and 3. Each bound belongs to the better stage. */
export const STAGE_THRESHOLDS = [80, 60, 40, 20] as const;

/**
 * Maps a signal to a display stage.
 *
 * Invariants: pure and never throws; always returns exactly one integer from
 * 0 to 5; 80..100 is 0, 60..<80 is 1, 40..<60 is 2, 20..<40 is 3, above 0 and
 * below 20 is 4, exactly 0 is 5; a lower signal never gives a lower-numbered
 * stage; NaN becomes 100 and out-of-range values are clamped before mapping.
 */
export function stageForSignal(signal: number): Stage {
  const s = Number.isNaN(signal) ? 100 : Math.min(100, Math.max(0, signal));
  if (s >= STAGE_THRESHOLDS[0]) return 0;
  if (s >= STAGE_THRESHOLDS[1]) return 1;
  if (s >= STAGE_THRESHOLDS[2]) return 2;
  if (s >= STAGE_THRESHOLDS[3]) return 3;
  if (s > 0) return 4;
  return 5;
}
