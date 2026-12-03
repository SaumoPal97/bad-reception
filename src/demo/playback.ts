/**
 * The try-it page's decay Playback: the Playback_Function and the Playback_Clock.
 *
 * Pure and total. Uses no DOM, timer, clock or random source; the page passes in the
 * animation-frame time and the document's visibility.
 */

import { advanceSignal, type EngineConfig } from '../engine';

/** The phases of a Playback, in the only order they occur. */
export type PlaybackPhase = 'drain' | 'hold' | 'refill' | 'done';

/**
 * Hold_Duration: long enough for the TV's Sign_Off (2000 to 6000 ms) to finish.
 *
 * Invariant: 8000 ms, finite and above 0.
 */
export const HOLD_MS = 8000;

/**
 * The most the Playback_Clock advances in one frame, so a stalled tab cannot skip a phase.
 *
 * Invariant: 250 ms, finite and above 0.
 */
export const MAX_CLOCK_STEP_MS = 250;

const SIGNAL_RANGE = 100;
const MS_PER_MINUTE = 60_000;

/** The phase boundaries of a Playback, in Playback_Clock milliseconds. */
export interface PlaybackTimes {
  /** Drain_Duration. */
  readonly drainMs: number;
  /** Drain_Duration + Hold_Duration. */
  readonly holdEndMs: number;
  /** Playback_Duration (Infinity when awayRefillPerMinute is 0). */
  readonly totalMs: number;
}

/**
 * The time in Playback_Clock milliseconds to move the signal through its whole range
 * at `ratePerMinute` with demo mode on: (100 × 60000) / (rate × demoMultiplier), or
 * Infinity when the rate is not above 0 or the quotient is not finite.
 */
function rangeDurationMs(ratePerMinute: number, demoMultiplier: number): number {
  if (!(ratePerMinute > 0)) {
    return Infinity;
  }
  const ms = (SIGNAL_RANGE * MS_PER_MINUTE) / (ratePerMinute * demoMultiplier);
  return Number.isFinite(ms) ? ms : Infinity;
}

/**
 * The Drain_Duration, Hold end and Playback_Duration for a configuration.
 *
 * Invariants: pure and never throws for a valid configuration; drainMs is
 * (100 × 60000) / (passiveDrainPerMinute × demoMultiplier), finite and above 0; the
 * Refill_Duration is (100 × 60000) / (awayRefillPerMinute × demoMultiplier), or
 * Infinity when that rate is 0 or the quotient overflows; holdEndMs = drainMs + HOLD_MS;
 * totalMs = holdEndMs + Refill_Duration; DEFAULT_CONFIG gives 25000, 33000 and 133000.
 */
export function playbackTimes(config: EngineConfig): PlaybackTimes {
  const drainMs = rangeDurationMs(config.passiveDrainPerMinute, config.demoMultiplier);
  const refillMs = rangeDurationMs(config.awayRefillPerMinute, config.demoMultiplier);
  const holdEndMs = drainMs + HOLD_MS;
  return { drainMs, holdEndMs, totalMs: holdEndMs + refillMs };
}

/** One sample of a Playback. */
export interface PlaybackSample {
  /** The Demo_Signal: finite, 0..100. */
  readonly signal: number;
  readonly phase: PlaybackPhase;
}

/**
 * The Demo_Signal and phase at a Playback_Clock reading (the Playback_Function).
 *
 * Invariants:
 * - pure and total: never throws; uses no DOM, timer, clock or random source; a
 *   negative or NaN reading counts as 0, +Infinity as at or after totalMs;
 * - t < drainMs: phase drain and signal advanceSignal({ signal: 100, context:
 *   'passive', elapsedMs: t, demoMode: true }, config);
 * - drainMs <= t < holdEndMs: phase hold and signal 0;
 * - holdEndMs <= t < totalMs: phase refill and signal advanceSignal({ signal: 0,
 *   context: 'away', elapsedMs: t - holdEndMs, demoMode: true }, config);
 * - t >= totalMs: phase done and signal 100;
 * - so the signal is finite in 0..100, 100 at t = 0, 0 throughout the Hold_Phase, never
 *   rises during the Drain_Phase, never falls during the Refill_Phase, and the phase
 *   only moves forwards as t rises.
 */
export function playbackAt(config: EngineConfig, clockMs: number): PlaybackSample {
  const t = clockMs > 0 ? clockMs : 0;
  const times = playbackTimes(config);

  if (t >= times.totalMs) {
    return { signal: SIGNAL_RANGE, phase: 'done' };
  }
  if (t < times.drainMs) {
    return {
      signal: advanceSignal(
        { signal: SIGNAL_RANGE, context: 'passive', elapsedMs: t, demoMode: true },
        config,
      ),
      phase: 'drain',
    };
  }
  if (t < times.holdEndMs) {
    return { signal: 0, phase: 'hold' };
  }
  return {
    signal: advanceSignal(
      { signal: 0, context: 'away', elapsedMs: t - times.holdEndMs, demoMode: true },
      config,
    ),
    phase: 'refill',
  };
}

/** The Playback_Clock: elapsed visible time and the last frame it counted. */
export interface PlaybackClock {
  /** Finite, at least 0. */
  readonly elapsedMs: number;
  /** null after a hidden frame, after a non-finite frame time, or before the first frame. */
  readonly lastFrameMs: number | null;
}

/**
 * A clock at 0 with no frame counted yet.
 *
 * Invariants: pure; returns a new object with elapsedMs 0 and lastFrameMs null.
 */
export function startPlaybackClock(): PlaybackClock {
  return { elapsedMs: 0, lastFrameMs: null };
}

/**
 * Advances the Playback_Clock to an animation frame.
 *
 * Invariants: pure and never throws for any numbers; never mutates `clock`; while
 * `visible` is false it adds nothing and clears lastFrameMs; when lastFrameMs is null
 * (or not finite), or nowMs is before lastFrameMs, it adds nothing and records nowMs; a
 * non-finite nowMs adds nothing and clears lastFrameMs, so the next visible frame also
 * adds nothing; otherwise it adds min(nowMs - lastFrameMs, MAX_CLOCK_STEP_MS) and records
 * nowMs; elapsedMs never decreases.
 */
export function stepPlaybackClock(
  clock: PlaybackClock,
  nowMs: number,
  visible: boolean,
): PlaybackClock {
  if (!visible || !Number.isFinite(nowMs)) {
    return { elapsedMs: clock.elapsedMs, lastFrameMs: null };
  }
  const last = clock.lastFrameMs;
  if (last === null || !Number.isFinite(last) || nowMs < last) {
    return { elapsedMs: clock.elapsedMs, lastFrameMs: nowMs };
  }
  const stepMs = Math.min(nowMs - last, MAX_CLOCK_STEP_MS);
  return { elapsedMs: clock.elapsedMs + stepMs, lastFrameMs: nowMs };
}
