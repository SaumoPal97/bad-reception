import { SIGNAL_MAX, SIGNAL_MIN, newVisit, useAntenna, type AntennaState } from '../../engine';
import { EASE_MS } from './displayed';

/** A Burst on the renderer's time line: clear picture for `startMs <= t < endMs`. */
export interface AntennaBurst {
  readonly startMs: number;
  readonly endMs: number;
}

/**
 * The Visit's antenna state: the engine's use counter and the latest Burst with a non-zero
 * length (null before the first one). It holds no signal value and no Stored_State.
 */
export interface AntennaController {
  readonly antenna: AntennaState;
  readonly burst: AntennaBurst | null;
}

/** `burst` while a Burst runs, `ease` for EASE_MS after it ends, `idle` otherwise. */
export type AntennaPhase = 'idle' | 'burst' | 'ease';

/** Whether the Burst runs at `nowMs`; false for a NaN or infinite time. */
function isRunning(burst: AntennaBurst, nowMs: number): boolean {
  return burst.startMs <= nowMs && nowMs < burst.endMs;
}

/** The live signal clamped to 0..100, with NaN as 100 (as readingForSignal does). */
function clampSignal(signal: number): number {
  if (Number.isNaN(signal)) {
    return SIGNAL_MAX;
  }
  return Math.min(SIGNAL_MAX, Math.max(SIGNAL_MIN, signal));
}

/**
 * Starts the antenna for a new Visit (called once when a Content_Script starts).
 *
 * Invariants:
 * - pure and never throws; `antenna` is the engine's `newVisit()`, so the first counted use
 *   gives FIRST_BURST_MS; `burst` is null, so the phase is `idle` at every time.
 */
export function startAntenna(): AntennaController {
  return { antenna: newVisit(), burst: null };
}

/**
 * Counts one use of the Antenna_Control or the Raise_Phone_Control at `nowMs`.
 *
 * Invariants:
 * - pure and never throws for any number, including NaN and infinities; never mutates `c`;
 *   takes and returns no signal and no Stored_State, so it cannot change the stored signal;
 * - returns `c` itself, with the use not counted, when a Burst is running
 *   (`startMs <= nowMs < endMs`), when `nowMs` is not finite, or when `nowMs` is before the
 *   latest Burst's start (time running backwards);
 * - otherwise `antenna` becomes `useAntenna(c.antenna).state`, and when the returned
 *   `burstMs` is above 0 `burst` becomes `{ startMs: nowMs, endMs: nowMs + burstMs }`; a
 *   zero-length result keeps the previous `burst`, so a running Ease_Back carries on;
 * - so, for non-decreasing times, every Burst with a non-zero length is strictly shorter
 *   than the one before it, since `useAntenna` halves on each counted use.
 */
export function useControl(c: AntennaController, nowMs: number): AntennaController {
  if (!Number.isFinite(nowMs)) {
    return c;
  }
  const previous = c.burst;
  if (previous !== null && (isRunning(previous, nowMs) || nowMs < previous.startMs)) {
    return c;
  }
  const use = useAntenna(c.antenna);
  const burst = use.burstMs > 0 ? { startMs: nowMs, endMs: nowMs + use.burstMs } : previous;
  return { antenna: use.state, burst };
}

/**
 * The antenna phase at `nowMs`.
 *
 * Invariants:
 * - pure and never throws for any number, including NaN and infinities; never mutates `c`;
 * - `burst` while `startMs <= nowMs < endMs`; `ease` while
 *   `endMs <= nowMs < endMs + EASE_MS`; `idle` otherwise, including when `burst` is null,
 *   when `nowMs` is not finite and when `nowMs` is before the Burst's start.
 */
export function antennaPhase(c: AntennaController, nowMs: number): AntennaPhase {
  const burst = c.burst;
  if (burst === null || !Number.isFinite(nowMs)) {
    return 'idle';
  }
  if (isRunning(burst, nowMs)) {
    return 'burst';
  }
  if (burst.endMs <= nowMs && nowMs < burst.endMs + EASE_MS) {
    return 'ease';
  }
  return 'idle';
}

/**
 * The signal the Displayed_Reading moves towards at `nowMs`.
 *
 * Invariants:
 * - pure and never throws for any numbers, including NaN and infinities; never mutates `c`;
 *   the live signal is only read, so the controller cannot change it;
 * - the result is always finite and in 0..100; the live signal is first clamped to 0..100,
 *   with NaN as 100;
 * - 100 (the Clear_Reading) in the `burst` phase;
 * - in the `ease` phase, `100 - (100 - live) * (nowMs - endMs) / EASE_MS`: a straight line
 *   from 100 at the Burst end to the live signal EASE_MS later, using the live signal passed
 *   in at this frame;
 * - the clamped live signal in the `idle` phase.
 */
export function targetSignal(c: AntennaController, liveSignal: number, nowMs: number): number {
  const live = clampSignal(liveSignal);
  const phase = antennaPhase(c, nowMs);
  if (phase === 'burst') {
    return SIGNAL_MAX;
  }
  if (phase === 'ease' && c.burst !== null) {
    const fraction = Math.min(1, Math.max(0, (nowMs - c.burst.endMs) / EASE_MS));
    return clampSignal(SIGNAL_MAX - (SIGNAL_MAX - live) * fraction);
  }
  return live;
}
