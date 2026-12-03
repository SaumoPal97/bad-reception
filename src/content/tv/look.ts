import { curveAt, type Curve, type Knot } from '../shared/curve';
import type { SignalReading } from '../shared/reading';
import { STAGE_THRESHOLDS, stageForSignal } from '../shared/stages';

/**
 * How degraded the TV picture is. Every number is a Continuous_Quantity from 0 to its
 * TV_MAX value; `testCard` is a Discrete_Quantity. The units are stated on `tvLook`.
 */
export interface TvLook {
  readonly snow: number;
  readonly colourBleed: number;
  readonly ghostOffset: number;
  readonly ghostStrength: number;
  readonly scanlines: number;
  readonly colourWash: number;
  readonly vignette: number;
  readonly rollRate: number;
  readonly staticShare: number;
  readonly hissLevel: number;
  readonly figureRate: number;
  readonly blur: number;
  readonly desaturation: number;
  readonly dimming: number;
  readonly grain: number;
  readonly testCard: boolean;
}

/** The Continuous_Quantities of the TV_Look. */
export type TvQuantity = Exclude<keyof TvLook, 'testCard'>;

/** One knot curve per Continuous_Quantity. */
export type TvCurves = { readonly [K in TvQuantity]: Curve };

/** Every Continuous_Quantity of the TV_Look, in table order. */
export const TV_QUANTITIES: readonly TvQuantity[] = [
  'snow',
  'colourBleed',
  'ghostOffset',
  'ghostStrength',
  'scanlines',
  'colourWash',
  'vignette',
  'rollRate',
  'staticShare',
  'hissLevel',
  'figureRate',
  'blur',
  'desaturation',
  'dimming',
  'grain',
];

/** The Animated_Quantities of the TV_Look, which are 0 in Calm_Mode. */
export const TV_ANIMATED_QUANTITIES: readonly TvQuantity[] = [
  'snow',
  'ghostStrength',
  'rollRate',
  'staticShare',
  'figureRate',
];

/** The maximum of each Continuous_Quantity, in the unit stated on `tvLook`. */
export const TV_MAX: { readonly [K in TvQuantity]: number } = {
  snow: 1,
  colourBleed: 1,
  ghostOffset: 0.03,
  ghostStrength: 0.5,
  scanlines: 1,
  colourWash: 1,
  vignette: 1,
  rollRate: 6,
  staticShare: 1,
  hissLevel: 1,
  figureRate: 2,
  blur: 1,
  desaturation: 1,
  dimming: 1,
  grain: 1,
};

/** The stage bounds 80, 60, 40 and 20, so the stage numbers live only in stages.ts. */
const T0 = STAGE_THRESHOLDS[0];
const T1 = STAGE_THRESHOLDS[1];
const T2 = STAGE_THRESHOLDS[2];
const T3 = STAGE_THRESHOLDS[3];

/** Builds a curve from `[signal, fraction]` pairs, ordered by falling signal. */
function curve(...points: readonly (readonly [number, number])[]): Curve {
  return points.map(([signal, fraction]): Knot => ({ signal, fraction }));
}

/** A quantity that is 0 at every signal. */
const NEVER: Curve = curve([T0, 0]);

const NORMAL: TvCurves = {
  snow: curve([T0, 0], [T1, 0.15], [T2, 0.35], [30, 0.65], [T3, 0.8], [0, 0.9]),
  colourBleed: curve([T0, 0], [T1, 0.3], [T2, 0.6], [T3, 0.85], [0, 1]),
  ghostOffset: curve([T1, 0], [T2, 0.5], [T3, 0.8], [0, 1]),
  ghostStrength: curve([T1, 0], [T2, 0.5], [T3, 0.8], [0, 1]),
  scanlines: curve([T0, 0], [T1, 0.2], [T2, 0.6], [T3, 0.85], [0, 1]),
  colourWash: curve([T1, 0], [T2, 0.5], [T3, 0.75], [0, 0.9]),
  vignette: curve([T0, 0], [T1, 0.5], [T2, 0.7], [T3, 0.85], [0, 1]),
  rollRate: curve([T2, 0], [T3, 0.5], [0, 1]),
  staticShare: curve([25, 0], [15, 0.5], [5, 0.8], [0, 0.9]),
  hissLevel: curve([T2, 0], [T3, 0.6], [0, 1]),
  figureRate: curve([T3, 0], [10, 0.5], [0, 1]),
  blur: NEVER,
  desaturation: NEVER,
  dimming: curve([T2, 0], [T3, 0.25], [0, 0.4]),
  grain: NEVER,
};

const CALM: TvCurves = {
  snow: NEVER,
  colourBleed: NORMAL.colourBleed,
  ghostOffset: NORMAL.ghostOffset,
  ghostStrength: NEVER,
  scanlines: NORMAL.scanlines,
  colourWash: NORMAL.colourWash,
  vignette: NORMAL.vignette,
  rollRate: NEVER,
  staticShare: NEVER,
  hissLevel: NORMAL.hissLevel,
  figureRate: NEVER,
  blur: curve([T0, 0], [T1, 0.25], [T2, 0.45], [T3, 0.65], [0, 0.8]),
  desaturation: curve([T0, 0], [T1, 0.2], [T2, 0.45], [T3, 0.7], [0, 0.9]),
  dimming: curve([T0, 0], [T1, 0.1], [T2, 0.25], [T3, 0.45], [0, 0.6]),
  grain: curve([T0, 0], [T1, 0.25], [T2, 0.4], [T3, 0.55], [0, 0.7]),
};

/**
 * The knot tables of the TV_Look, as fractions of TV_MAX, for normal and Calm_Mode. In the
 * calm table every Animated_Quantity is the all-zero curve.
 */
export const TV_KNOTS: { readonly normal: TvCurves; readonly calm: TvCurves } = {
  normal: NORMAL,
  calm: CALM,
};

function clampSignal(signal: number): number {
  if (Number.isNaN(signal)) {
    return 100;
  }
  return Math.min(100, Math.max(0, signal));
}

/**
 * The TV_Look for a Signal_Reading and the Calm_Flag.
 *
 * Units (each quantity is TV_MAX[q] × curveAt(curve, signal)):
 * - snow, max 1: opacity factor of the snow layer; drawn opacity is 0.7 × snow (`snow` is
 *   0.65 at signal 30 and 0.9 at signal 0, so stage 3 reads as heavy snow);
 * - colourBleed, max 1: chroma offset as a fraction of 0.6 % of the Picture_Canvas width;
 * - ghostOffset, max 0.03: fraction of the Screen width the ghost is shifted right;
 * - ghostStrength, max 0.5: opacity of the ghost copy;
 * - scanlines, max 1: opacity factor; dark line opacity is 0.35 × scanlines;
 * - colourWash, max 1: 0 is true colours, 1 is saturation × 0.3 and whites multiplied by
 *   (0.94, 1, 0.86);
 * - vignette, max 1: opacity of the curved-glass layer; corner radius is 6 % × vignette of
 *   the shorter side;
 * - rollRate, max 6: rolls per minute;
 * - staticShare, max 1: fraction of time full static covers the picture;
 * - hissLevel, max 1: hiss loudness before volume scaling;
 * - figureRate, max 2: figure appearances per minute;
 * - blur, max 1: fraction of a 4 CSS px blur;
 * - desaturation, max 1: fraction of full greyscale;
 * - dimming, max 1: brightness is 1 − 0.6 × dimming;
 * - grain, max 1: opacity factor of the fixed grain texture; drawn opacity is 0.35 × grain;
 * - testCard: the Test_Card is shown.
 *
 * Invariants:
 * - pure and never throws; keeps no state; uses no DOM, Chrome API, timer, clock or random
 *   source; never mutates the reading;
 * - reads only `reading.signal`, clamped to 0..100 with NaN as 100, so a `stage` or
 *   `stageProgress` that disagrees with the signal cannot change the result;
 * - every number is finite and in 0..TV_MAX[q];
 * - at signal 80 and above (stage 0) every number is 0 and testCard is false, in both modes;
 * - a lower signal never gives a lower value of any quantity, and two signals d points apart
 *   give values at most 0.1 × d × TV_MAX[q] apart;
 * - testCard is true exactly when stageForSignal(signal) is 5 (signal 0), in both modes;
 * - with `calm` true, snow, ghostStrength, rollRate, staticShare and figureRate are 0, and
 *   blur, desaturation, dimming and grain follow the calm curves, all above 0 below 80;
 * - with `calm` false, blur, desaturation and grain are 0.
 */
export function tvLook(reading: SignalReading, calm: boolean): TvLook {
  const signal = clampSignal(reading.signal);
  const curves = calm ? TV_KNOTS.calm : TV_KNOTS.normal;
  const at = (q: TvQuantity): number => {
    if (calm && TV_ANIMATED_QUANTITIES.includes(q)) {
      return 0;
    }
    return TV_MAX[q] * curveAt(curves[q], signal);
  };
  return {
    snow: at('snow'),
    colourBleed: at('colourBleed'),
    ghostOffset: at('ghostOffset'),
    ghostStrength: at('ghostStrength'),
    scanlines: at('scanlines'),
    colourWash: at('colourWash'),
    vignette: at('vignette'),
    rollRate: at('rollRate'),
    staticShare: at('staticShare'),
    hissLevel: at('hissLevel'),
    figureRate: at('figureRate'),
    blur: at('blur'),
    desaturation: at('desaturation'),
    dimming: at('dimming'),
    grain: at('grain'),
    testCard: stageForSignal(signal) === 5,
  };
}
