import { STAGE_THRESHOLDS } from './stages';

/** A knot: at `signal`, the quantity is `fraction` of its maximum. */
export interface Knot {
  readonly signal: number;
  readonly fraction: number;
}

/**
 * A piecewise-linear curve through its knots. A well-formed curve has knots ordered by
 * strictly falling signal, fractions in 0..1 that never fall, a first fraction of 0, a first
 * knot at or below 80 and no slope above CONTINUITY_STEP. `checkCurve` reports any breach.
 */
export type Curve = readonly Knot[];

/** The steepest allowed slope: 0.1 of a quantity's maximum per signal point. */
export const CONTINUITY_STEP = 0.1;

/** Slack for rounding when a slope is computed from decimal knot values. */
const SLOPE_SLACK = 1e-12;

/** The kinds of problem `checkCurve` reports. */
export type CurveProblemKind =
  | 'empty'
  | 'signal-order'
  | 'fraction-range'
  | 'fraction-falls'
  | 'too-steep'
  | 'first-fraction'
  | 'first-knot-high';

/** One problem in a curve, at the knot `index` (the later knot of a pair). */
export interface CurveProblem {
  readonly kind: CurveProblemKind;
  readonly index: number;
  readonly message: string;
}

function clampSignal(signal: number): number {
  if (Number.isNaN(signal)) {
    return 100;
  }
  return Math.min(100, Math.max(0, signal));
}

function clampFraction(fraction: number): number {
  if (Number.isNaN(fraction)) {
    return 0;
  }
  return Math.min(1, Math.max(0, fraction));
}

/**
 * The curve's fraction of maximum at a signal.
 *
 * Invariants:
 * - pure and never throws, for any curve (including an empty or malformed one) and any
 *   number, including NaN and infinities; never mutates the curve;
 * - the signal is clamped to 0..100 first, and NaN counts as 100;
 * - the result is always in 0..1 (an empty curve gives 0, a NaN fraction counts as 0);
 * - at or above the first knot's signal the result is the first knot's fraction; at or below
 *   the last knot's signal it is the last knot's fraction; at a knot it is exactly that
 *   knot's fraction; between two neighbouring knots it is the straight line between them,
 *   kept within their two fractions;
 * - for a well-formed curve (see `checkCurve`), a lower signal never gives a lower result,
 *   and two signals d points apart give results at most CONTINUITY_STEP × d apart (up to
 *   floating-point rounding).
 */
export function curveAt(curve: Curve, signal: number): number {
  const s = clampSignal(signal);
  const first = curve[0];
  if (first === undefined) {
    return 0;
  }
  if (s >= first.signal) {
    return clampFraction(first.fraction);
  }
  let upper: Knot = first;
  for (let i = 1; i < curve.length; i += 1) {
    const lower = curve[i];
    if (lower === undefined) {
      break;
    }
    if (s === lower.signal) {
      return clampFraction(lower.fraction);
    }
    if (s > lower.signal) {
      const span = upper.signal - lower.signal;
      const t = span > 0 ? (upper.signal - s) / span : 1;
      const value = upper.fraction + (lower.fraction - upper.fraction) * t;
      const low = Math.min(upper.fraction, lower.fraction);
      const high = Math.max(upper.fraction, lower.fraction);
      return clampFraction(Math.min(high, Math.max(low, value)));
    }
    upper = lower;
  }
  return clampFraction(upper.fraction);
}

/**
 * Lists every way a curve breaks the knot rules, for tests to check the knot tables.
 *
 * Invariants:
 * - pure and never throws for any curve, including NaN and infinite knot values; never
 *   mutates the curve;
 * - returns an empty list exactly when the curve is non-empty, its signals strictly fall,
 *   every fraction is in 0..1, no fraction is below the one before it, no slope between
 *   neighbouring knots is above CONTINUITY_STEP (with 1e-12 slack for rounding), the first
 *   fraction is 0 and the first knot's signal is at or below STAGE_THRESHOLDS[0] (80);
 * - a NaN value counts as breaking every rule it takes part in.
 */
export function checkCurve(curve: Curve): readonly CurveProblem[] {
  const problems: CurveProblem[] = [];
  const first = curve[0];
  if (first === undefined) {
    return [{ kind: 'empty', index: 0, message: 'the curve has no knots' }];
  }
  if (first.fraction !== 0) {
    problems.push({
      kind: 'first-fraction',
      index: 0,
      message: `the first fraction is ${first.fraction}, not 0`,
    });
  }
  if (!(first.signal <= STAGE_THRESHOLDS[0])) {
    problems.push({
      kind: 'first-knot-high',
      index: 0,
      message: `the first knot is at signal ${first.signal}, above ${STAGE_THRESHOLDS[0]}`,
    });
  }
  let previous: Knot | undefined;
  for (let index = 0; index < curve.length; index += 1) {
    const knot = curve[index];
    if (knot === undefined) {
      break;
    }
    if (!(knot.fraction >= 0 && knot.fraction <= 1)) {
      problems.push({
        kind: 'fraction-range',
        index,
        message: `the fraction ${knot.fraction} is outside 0..1`,
      });
    }
    if (previous !== undefined) {
      if (!(knot.signal < previous.signal)) {
        problems.push({
          kind: 'signal-order',
          index,
          message: `the signal ${knot.signal} does not fall below ${previous.signal}`,
        });
      }
      if (!(knot.fraction >= previous.fraction)) {
        problems.push({
          kind: 'fraction-falls',
          index,
          message: `the fraction falls from ${previous.fraction} to ${knot.fraction}`,
        });
      }
      const span = previous.signal - knot.signal;
      if (span > 0) {
        const slope = (knot.fraction - previous.fraction) / span;
        if (!(slope <= CONTINUITY_STEP + SLOPE_SLACK)) {
          problems.push({
            kind: 'too-steep',
            index,
            message: `the slope ${slope} per point is above ${CONTINUITY_STEP}`,
          });
        }
      }
    }
    previous = knot;
  }
  return problems;
}
