import { curveAt, type Curve } from '../shared/curve';
import type { SignalReading } from '../shared/reading';
import { STAGE_THRESHOLDS, stageForSignal, type Stage } from '../shared/stages';

/** Filled reception bars: 5 at stage 0 down to 0 at stage 5. */
export type Bars = 0 | 1 | 2 | 3 | 4 | 5;

/**
 * How degraded the phone feed looks. Every number is a Continuous_Quantity from 0 to its
 * PHONE_MAX (postDelayMs is always 0); `bars` and `noService` are Discrete_Quantities.
 */
export interface PhoneLook {
  /** Filled reception bars, 5 − stage. */
  readonly bars: Bars;
  /** 0..1. Block size of the pixel filter is blockSizePx(pixelation) CSS px. */
  readonly pixelation: number;
  /** 0..1. Opacity of the LCD palette layer. */
  readonly monochrome: number;
  /** 0..3000 milliseconds an image takes to uncover. */
  readonly revealMs: number;
  /** Always 0 milliseconds: delayed posts are left out. */
  readonly postDelayMs: number;
  /** 0..1. Fraction of time the Searching_Panel shows. */
  readonly searchingShare: number;
  /** 0..1. Fraction of 3 CSS px blur. */
  readonly blur: number;
  /** 0..1. Fraction of full greyscale. */
  readonly desaturation: number;
  /** 0..1. Brightness is 1 − 0.6 × dimming. */
  readonly dimming: number;
  /** 0..1. Opacity factor of the fixed grain texture; drawn opacity is 0.35 × grain. */
  readonly grain: number;
  /** The No_Service_Panel is shown: exactly stage 5. */
  readonly noService: boolean;
}

/** The phone quantities that follow a knot curve, each scaled by its PHONE_MAX. */
export type PhoneCurveQuantity =
  | 'pixelation'
  | 'monochrome'
  | 'revealMs'
  | 'searchingShare'
  | 'blur'
  | 'desaturation'
  | 'dimming'
  | 'grain';

/** The maximum of each curve-driven quantity, in the unit stated on PhoneLook. */
export const PHONE_MAX: { readonly [K in PhoneCurveQuantity]: number } = {
  pixelation: 1,
  monochrome: 1,
  revealMs: 3000,
  searchingShare: 1,
  blur: 1,
  desaturation: 1,
  dimming: 1,
  grain: 1,
};

/** The knot tables of the normal and the calm Phone_Look; a quantity left out is always 0. */
export interface PhoneKnots {
  readonly normal: {
    readonly pixelation: Curve;
    readonly monochrome: Curve;
    readonly revealMs: Curve;
    readonly searchingShare: Curve;
  };
  readonly calm: {
    readonly pixelation: Curve;
    readonly monochrome: Curve;
    readonly blur: Curve;
    readonly desaturation: Curve;
    readonly dimming: Curve;
    readonly grain: Curve;
  };
}

const [T0, T1, T2, T3] = STAGE_THRESHOLDS;

const PIXELATION: Curve = [
  { signal: T1, fraction: 0 },
  { signal: T2, fraction: 0.3 },
  { signal: T3, fraction: 0.7 },
  { signal: 0, fraction: 1 },
];

/**
 * 0 at 40, 0.8 by 30 (a slope of 0.08 per point, within the Continuity_Step), so the LCD
 * palette is plainly visible by the middle of stage 3; the layer is drawn at this opacity
 * over colour, so anything much lower still leaves the picture's hues clearly visible.
 */
const MONOCHROME: Curve = [
  { signal: T2, fraction: 0 },
  { signal: 30, fraction: 0.8 },
  { signal: T3, fraction: 0.9 },
  { signal: 0, fraction: 1 },
];

/** The Phone_Look knot tables from the design, with stage bounds as STAGE_THRESHOLDS. */
export const PHONE_KNOTS: PhoneKnots = {
  normal: {
    pixelation: PIXELATION,
    monochrome: MONOCHROME,
    revealMs: [
      { signal: T0, fraction: 0 },
      { signal: T1, fraction: 0.4 },
      { signal: T2, fraction: 0.6 },
      { signal: T3, fraction: 0.8 },
      { signal: 0, fraction: 1 },
    ],
    searchingShare: [
      { signal: T3, fraction: 0 },
      { signal: 10, fraction: 0.4 },
      { signal: 0, fraction: 0.6 },
    ],
  },
  calm: {
    pixelation: PIXELATION,
    monochrome: MONOCHROME,
    blur: [
      { signal: T0, fraction: 0 },
      { signal: T1, fraction: 0.2 },
      { signal: T2, fraction: 0.35 },
      { signal: T3, fraction: 0.5 },
      { signal: 0, fraction: 0.6 },
    ],
    desaturation: [
      { signal: T0, fraction: 0 },
      { signal: T1, fraction: 0.15 },
      { signal: T2, fraction: 0.3 },
      { signal: T3, fraction: 0.45 },
      { signal: 0, fraction: 0.6 },
    ],
    dimming: [
      { signal: T0, fraction: 0 },
      { signal: T1, fraction: 0.15 },
      { signal: T2, fraction: 0.3 },
      { signal: T3, fraction: 0.5 },
      { signal: 0, fraction: 0.8 },
    ],
    grain: [
      { signal: T0, fraction: 0 },
      { signal: T1, fraction: 0.25 },
      { signal: T2, fraction: 0.4 },
      { signal: T3, fraction: 0.55 },
      { signal: 0, fraction: 0.7 },
    ],
  },
};

const BARS_FOR_STAGE: { readonly [S in Stage]: Bars } = { 0: 5, 1: 4, 2: 3, 3: 2, 4: 1, 5: 0 };

/** Block sizes run from 2 CSS px just above 0 to 12 CSS px at full pixelation. */
const BLOCK_MIN_PX = 2;
const BLOCK_RANGE_PX = 10;

function clampSignal(signal: number): number {
  if (Number.isNaN(signal)) {
    return 100;
  }
  return Math.min(100, Math.max(0, signal));
}

/**
 * The Phone_Look for a Signal_Reading.
 *
 * Invariants:
 * - pure and never throws for any reading, including a NaN or infinite signal; keeps no
 *   state; uses no DOM, Chrome API, timer, clock or random source;
 * - reads only `reading.signal`, clamped to 0..100 with NaN as 100, and derives the stage
 *   with stageForSignal, so a mismatched `stage` or `stageProgress` cannot change the result;
 * - each curve quantity is PHONE_MAX[q] × curveAt(curve, signal), so it is finite, in
 *   0..PHONE_MAX[q], never lower for a lower signal, and moves by at most 0.1 of its
 *   maximum per signal point; units: `pixelation`, `monochrome`, `searchingShare`, `blur`,
 *   `desaturation`, `dimming` and `grain` are fractions 0..1, `revealMs` is 0..3000 ms;
 * - every curve quantity is 0 at signal 80 and above (stage 0), in both modes;
 * - `bars` is 5 − stage (5, 4, 3, 2, 1, 0 for stages 0 to 5); `noService` is exactly stage 5;
 *   `postDelayMs` is always 0 ms, as delayed posts are left out;
 * - normal mode: `revealMs` is above 0 below 80, `pixelation` above 0 below 60,
 *   `monochrome` above 0 below 40 and at least 0.8 at 30 and below, `searchingShare` above 0
 *   below 20; `blur`, `desaturation`, `dimming` and `grain` are 0;
 * - calm mode: the Animated_Quantities `revealMs`, `postDelayMs` and `searchingShare` are 0;
 *   `pixelation` and `monochrome` follow the same curves as in normal mode, and `blur`,
 *   `desaturation`, `dimming` and `grain` follow the calm curves, all above 0 below 80.
 */
export function phoneLook(reading: SignalReading, calm: boolean): PhoneLook {
  const signal = clampSignal(reading.signal);
  const stage = stageForSignal(signal);
  const bars = BARS_FOR_STAGE[stage];
  const noService = stage === 5;
  if (calm) {
    const k = PHONE_KNOTS.calm;
    return {
      bars,
      pixelation: PHONE_MAX.pixelation * curveAt(k.pixelation, signal),
      monochrome: PHONE_MAX.monochrome * curveAt(k.monochrome, signal),
      revealMs: 0,
      postDelayMs: 0,
      searchingShare: 0,
      blur: PHONE_MAX.blur * curveAt(k.blur, signal),
      desaturation: PHONE_MAX.desaturation * curveAt(k.desaturation, signal),
      dimming: PHONE_MAX.dimming * curveAt(k.dimming, signal),
      grain: PHONE_MAX.grain * curveAt(k.grain, signal),
      noService,
    };
  }
  const k = PHONE_KNOTS.normal;
  return {
    bars,
    pixelation: PHONE_MAX.pixelation * curveAt(k.pixelation, signal),
    monochrome: PHONE_MAX.monochrome * curveAt(k.monochrome, signal),
    revealMs: PHONE_MAX.revealMs * curveAt(k.revealMs, signal),
    postDelayMs: 0,
    searchingShare: PHONE_MAX.searchingShare * curveAt(k.searchingShare, signal),
    blur: 0,
    desaturation: 0,
    dimming: 0,
    grain: 0,
    noService,
  };
}

/**
 * The block size of the phone pixel filter, in CSS pixels, for a `pixelation` fraction.
 *
 * Invariants:
 * - pure and never throws for any number;
 * - 0 (no pixel filter) when `pixelation` is 0, below 0 or NaN;
 * - otherwise 2 + round(10 × pixelation), with `pixelation` capped at 1, so a whole number
 *   of CSS pixels from 2 (just above 0) to 12 (at 1 and above);
 * - never smaller for a larger `pixelation`.
 */
export function blockSizePx(pixelation: number): number {
  if (!(pixelation > 0)) {
    return 0;
  }
  const p = Math.min(1, pixelation);
  return BLOCK_MIN_PX + Math.round(BLOCK_RANGE_PX * p);
}
