import { SIGNAL_MAX, SIGNAL_MIN } from '../../engine';
import {
  antennaPhase,
  startAntenna,
  targetSignal,
  useControl,
  type AntennaController,
  type AntennaPhase,
} from './antenna-controller';
import { BURST_ONSET_RATE, SLEW_RATE, slewSignal } from './displayed';
import { readingForSignal, type SignalReading } from './reading';

/** The Effects' per-Visit state: the antenna and the latest Displayed_Reading signal. */
export interface EffectsModel {
  readonly antenna: AntennaController;
  /** Null before the first frame. */
  readonly displayed: { readonly signal: number; readonly atMs: number } | null;
}

/** What one animation frame draws from, plus the model to carry to the next frame. */
export interface ModelFrame {
  readonly model: EffectsModel;
  /** The Displayed_Reading. */
  readonly reading: SignalReading;
  readonly phase: AntennaPhase;
  readonly showControl: boolean;
  readonly idle: boolean;
}

/** Time after a Burst starts by which the onset rate has covered the whole signal range. */
const ONSET_MS = ((SIGNAL_MAX - SIGNAL_MIN) * 1000) / BURST_ONSET_RATE;

/**
 * Starts the Effects_Model for a new Visit (called once when a Content_Script starts).
 *
 * Invariants:
 * - pure and never throws; `antenna` is `startAntenna()`, so it holds the engine's
 *   `newVisit()` and no Burst; `displayed` is null, so the first frame starts at the live
 *   signal.
 */
export function startModel(): EffectsModel {
  return { antenna: startAntenna(), displayed: null };
}

/**
 * Advances the model to the animation frame at `nowMs` and gives the Displayed_Reading.
 *
 * Invariants:
 * - pure and never throws for any numbers, including NaN and infinities; reads no clock,
 *   storage, timer, DOM or Chrome API; never mutates its inputs; `model.antenna` is
 *   returned unchanged, so a frame cannot count a use or change the stored signal;
 * - the target is `targetSignal(model.antenna, live.signal, nowMs)`; the rate is
 *   BURST_ONSET_RATE while the phase is `burst` and SLEW_RATE otherwise;
 * - on the first frame (`displayed` null) the displayed signal is the live signal clamped
 *   to 0..100; after that it is `slewSignal(previous, target, nowMs - previous.atMs, rate)`,
 *   so a backwards, NaN or infinite frame time counts as no elapsed time and the signal
 *   stays between the previous signal and the target;
 * - while the phase is `burst` and at least 250 ms (the onset rate's time to cover 0..100)
 *   have passed since the Burst started, the displayed signal is exactly 100, so floating
 *   rounding in the summed steps cannot hold it just below 100;
 * - `reading` is `readingForSignal` of the displayed signal, so it is finite in 0..100;
 * - the new `displayed.atMs` is `nowMs` when it is finite, otherwise the previous time;
 * - `showControl` is `live.stage >= 1 || phase !== 'idle'`;
 * - `idle` is `live.stage === 0 && reading.stage === 0 && phase === 'idle'`.
 */
export function modelFrame(model: EffectsModel, live: SignalReading, nowMs: number): ModelFrame {
  const phase = antennaPhase(model.antenna, nowMs);
  const target = targetSignal(model.antenna, live.signal, nowMs);
  const rate = phase === 'burst' ? BURST_ONSET_RATE : SLEW_RATE;
  const previous = model.displayed;

  let signal =
    previous === null
      ? readingForSignal(live.signal).signal
      : slewSignal(previous.signal, target, nowMs - previous.atMs, rate);
  const burst = model.antenna.burst;
  if (phase === 'burst' && burst !== null && nowMs - burst.startMs >= ONSET_MS) {
    signal = target;
  }

  const reading = readingForSignal(signal);
  const atMs = Number.isFinite(nowMs) || previous === null ? nowMs : previous.atMs;
  return {
    model: { antenna: model.antenna, displayed: { signal: reading.signal, atMs } },
    reading,
    phase,
    showControl: live.stage >= 1 || phase !== 'idle',
    idle: live.stage === 0 && reading.stage === 0 && phase === 'idle',
  };
}

/**
 * Counts one use of the Antenna_Control or the Raise_Phone_Control at `nowMs`.
 *
 * Invariants:
 * - pure and never throws for any number, including NaN and infinities; never mutates
 *   `model`; takes and returns no stored signal, so it cannot change it;
 * - `antenna` becomes `useControl(model.antenna, nowMs)` and `displayed` is kept, so the
 *   next frame slews from where the picture is;
 * - returns `model` itself when `useControl` ignores the use (a Burst running, a
 *   non-finite time, or a time before the latest Burst's start).
 */
export function modelUse(model: EffectsModel, nowMs: number): EffectsModel {
  const antenna = useControl(model.antenna, nowMs);
  if (antenna === model.antenna) {
    return model;
  }
  return { antenna, displayed: model.displayed };
}
