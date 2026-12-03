export const SIGNAL_MIN = 0;
export const SIGNAL_MAX = 100;
/** Signal of a fresh install. Also the replacement for a NaN signal. */
export const FRESH_SIGNAL = 100;
/** Longest elapsed time the engine will use: 365 days in milliseconds. */
export const MAX_ELAPSED_MS = 365 * 24 * 60 * 60 * 1000;

export type ViewingContext = 'passive' | 'intentional' | 'away';

/**
 * Maps any number to a valid signal.
 *
 * Invariants: never throws; never returns NaN; the result is a finite number in
 * 0..100 inclusive; NaN becomes 100 (FRESH_SIGNAL); infinities clamp to the
 * nearest bound; values already in range are returned unchanged; idempotent.
 */
export function sanitiseSignal(value: number): number {
  if (Number.isNaN(value)) {
    return FRESH_SIGNAL;
  }
  return Math.min(SIGNAL_MAX, Math.max(SIGNAL_MIN, value));
}

/**
 * Maps any number to a usable elapsed time in milliseconds.
 *
 * Invariants: never throws; never returns NaN; the result is at least 0;
 * negative and NaN values become 0; positive values (including Infinity) are
 * returned unchanged. It does not cap: advanceSignal caps after applying the
 * demo multiplier.
 */
export function sanitiseElapsedMs(value: number): number {
  return value > 0 ? value : 0;
}

/**
 * Maps any string to a viewing context.
 *
 * Invariants: never throws; always returns one of 'passive', 'intentional' or
 * 'away'; any unknown value becomes 'away', so an unknown context never lowers
 * the signal.
 */
export function sanitiseContext(value: string): ViewingContext {
  if (value === 'passive' || value === 'intentional' || value === 'away') {
    return value;
  }
  return 'away';
}
