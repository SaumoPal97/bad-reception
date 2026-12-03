import type { EngineConfig } from './config';
import {
  MAX_ELAPSED_MS,
  SIGNAL_MAX,
  SIGNAL_MIN,
  sanitiseContext,
  sanitiseElapsedMs,
  sanitiseSignal,
  type ViewingContext,
} from './sanitise';

export interface AdvanceInput {
  readonly signal: number;
  readonly context: ViewingContext;
  readonly elapsedMs: number;
  readonly demoMode: boolean;
}

const MS_PER_MINUTE = 60_000;

/**
 * Advances the signal by one step in one context.
 *
 * Invariants: pure and never throws; keeps no state and reads no clock; the
 * result is a finite number in 0..100; 'away' never lowers the signal and
 * 'passive' or 'intentional' never raise it; with equal inputs the passive
 * result is at most the intentional result; zero elapsed time returns the
 * sanitised signal; with demo mode on the elapsed time is multiplied by
 * config.demoMultiplier before the 365-day cap; consecutive steps in one
 * context add up (within floating-point error). It assumes a valid config.
 */
export function advanceSignal(input: AdvanceInput, config: EngineConfig): number {
  const signal = sanitiseSignal(input.signal);
  const context = sanitiseContext(input.context);

  let ms = sanitiseElapsedMs(input.elapsedMs);
  if (input.demoMode) {
    ms *= config.demoMultiplier;
  }
  ms = Math.min(ms, MAX_ELAPSED_MS);

  const minutes = ms / MS_PER_MINUTE;
  let delta: number;
  if (context === 'passive') {
    delta = -config.passiveDrainPerMinute * minutes;
  } else if (context === 'intentional') {
    delta = -config.intentionalDrainPerMinute * minutes;
  } else {
    delta = config.awayRefillPerMinute * minutes;
  }

  return Math.min(SIGNAL_MAX, Math.max(SIGNAL_MIN, signal + delta));
}
