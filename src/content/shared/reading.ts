import { SIGNAL_MAX, SIGNAL_MIN, settle, type StoredState } from '../../engine';
import { STAGE_THRESHOLDS, stageForSignal, type Stage } from './stages';

/** What the effects read: the settled signal, its stage, and how far through that stage it is. */
export interface SignalReading {
  /** Finite, 0..100. */
  readonly signal: number;
  /** Always stageForSignal(signal). */
  readonly stage: Stage;
  /** 0 at the top of the stage, rising towards 1 at its bottom; 0 for stage 5. */
  readonly stageProgress: number;
}

interface StageBounds {
  readonly upper: number;
  readonly lower: number;
}

/** The signal bounds of a stage that covers a range (every stage except 5, which is exactly 0). */
function stageBounds(stage: Exclude<Stage, 5>): StageBounds {
  switch (stage) {
    case 0:
      return { upper: SIGNAL_MAX, lower: STAGE_THRESHOLDS[0] };
    case 1:
      return { upper: STAGE_THRESHOLDS[0], lower: STAGE_THRESHOLDS[1] };
    case 2:
      return { upper: STAGE_THRESHOLDS[1], lower: STAGE_THRESHOLDS[2] };
    case 3:
      return { upper: STAGE_THRESHOLDS[2], lower: STAGE_THRESHOLDS[3] };
    case 4:
      return { upper: STAGE_THRESHOLDS[3], lower: SIGNAL_MIN };
  }
}

function clampUnit(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

/**
 * Builds the Signal_Reading for a Stored_State at a clock reading.
 *
 * Invariants:
 * - pure and never throws for a valid Stored_State and any clock reading,
 *   including NaN and infinities; reads no clock, storage, timer, DOM or
 *   Chrome API; never mutates the input;
 * - signal is settle(state, nowMs).signal, finite in 0..100;
 * - stage is stageForSignal(signal);
 * - stageProgress is (upper - signal) / (upper - lower), where upper and lower
 *   are the stage's bounds from STAGE_THRESHOLDS (100 and 80 for stage 0, 20
 *   and 0 for stage 4), clamped to 0..1, and is 0 for stage 5;
 * - within one stage, a lower signal never gives a lower stageProgress.
 */
export function buildReading(state: StoredState, nowMs: number): SignalReading {
  const signal = settle(state, nowMs).signal;
  const stage = stageForSignal(signal);
  if (stage === 5) {
    return { signal, stage, stageProgress: 0 };
  }
  const { upper, lower } = stageBounds(stage);
  return { signal, stage, stageProgress: clampUnit((upper - signal) / (upper - lower)) };
}
