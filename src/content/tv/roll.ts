/**
 * The roll: the set losing vertical hold (Requirement 3.9). While `rollSchedule` gives a
 * progress, the picture slides down through the Screen by one picture height plus the
 * blanking bar, and locks back in place. The renderer draws the clean frame at `offset`
 * and again at `offset − height − barHeight`, so the dark blanking bar (the vertical
 * interval) travels through the Screen between the two copies.
 *
 * Where the picture rolls, the horizontal hold slips too: the frame is drawn in
 * `ROLL_BAND_COUNT` horizontal bands, each shifted sideways by a fixed, hash-chosen amount
 * that grows as the bar comes near it. This module is pure; the renderer does the drawing.
 */

import { unit } from '../shared/schedule';

/** The blanking bar's height as a share of the picture height. */
export const ROLL_BAR_SHARE = 0.08;

/** How many horizontal bands the tearing splits the frame into. */
export const ROLL_BAND_COUNT = 12;

/** The largest sideways shift of a band, as a share of the picture width. */
export const ROLL_MAX_TEAR = 0.04;

/**
 * How far from the bar's centre, as a share of the picture height, a band still tears.
 * Bands further away than this are not shifted.
 */
const TEAR_REACH = 0.5;

/** The fixed Seed for the band shifts, so each band always tears the same way. */
const TEAR_SEED = 0x70a11;

/**
 * Progress is snapped to this many steps before easing. The snap is monotone and the
 * smoothstep rises by more than its rounding error between neighbouring steps, so the
 * offset never falls as progress grows. A 1400 ms roll moves in 0.34 ms steps.
 */
const PROGRESS_STEPS = 4096;

/** The largest height used, so `height + barHeight` stays finite. */
const MAX_HEIGHT = Number.MAX_VALUE / 2;

/** Where the picture is during a roll. */
export interface RollGeometry {
  /** How far down the picture has moved, in px, from 0 to `height + barHeight`. */
  readonly offset: number;
  /** The blanking bar's height, in px: `ROLL_BAR_SHARE × height`. */
  readonly barHeight: number;
  /**
   * The sideways shift of each band, top band first, as a share of the picture width
   * (positive is to the right). Band `i` covers rows `i × height / ROLL_BAND_COUNT` up to
   * `(i + 1) × height / ROLL_BAND_COUNT` of the Screen.
   */
  readonly bandOffsets: readonly number[];
}

/** A value as a number in `0..max`, with non-finite values counting as 0. */
function clampTo(value: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(0, value));
}

/** The smoothstep `3p² − 2p³`: 0 at 0, 0.5 at 0.5, 1 at 1, slow at both ends. */
function smoothstep(p: number): number {
  return p * p * (3 - 2 * p);
}

/**
 * The roll at `progress` (0 at the roll's start, 1 at its end) for a picture `height`
 * px tall.
 *
 * Invariants: pure, deterministic and never throws. `progress` is clamped to 0..1 and a
 * non-finite or non-number `progress` counts as 0; a negative, non-finite or non-number
 * `height` counts as 0, and heights above `Number.MAX_VALUE / 2` count as that.
 * `barHeight` is `ROLL_BAR_SHARE × height` (8 %, so at most 0.1 × height). `offset` is
 * `smoothstep(p) × (height + barHeight)` for the progress snapped to steps of 1 / 4096,
 * so it is exactly 0 at progress 0, exactly half way at 0.5 and exactly
 * `height + barHeight` at 1, starts and ends slowly, and never decreases as progress
 * grows. At both ends the bar is just off the Screen, so the roll starts and ends on the
 * still picture; only the bar's 8 % of rows ever differs from the picture, so the roll
 * moves the picture without strobing it (Requirement 7.7).
 * `bandOffsets` has exactly `ROLL_BAND_COUNT` finite entries, each in
 * `−ROLL_MAX_TEAR..ROLL_MAX_TEAR`. Band `i`'s direction and size come from
 * `unit(TEAR_SEED, i)`, so they are the same on every call; its shift is scaled by
 * `(1 − d / 0.5)²`, where `d` is the distance from the band's centre to the bar's centre
 * as a share of the height, and is 0 when `d` is 0.5 or more. The shifts depend on the
 * progress only, not on the height.
 */
export function rollGeometry(progress: number, height: number): RollGeometry {
  const h = clampTo(height, MAX_HEIGHT);
  const p = Math.round(clampTo(progress, 1) * PROGRESS_STEPS) / PROGRESS_STEPS;
  const eased = smoothstep(p);
  const barHeight = ROLL_BAR_SHARE * h;
  const offset = eased * (h + barHeight);

  // The bar spans rows offset − barHeight to offset; its centre as a share of the height.
  const barCentre = eased * (1 + ROLL_BAR_SHARE) - ROLL_BAR_SHARE / 2;
  const bandOffsets: number[] = [];
  for (let i = 0; i < ROLL_BAND_COUNT; i += 1) {
    const bandCentre = (i + 0.5) / ROLL_BAND_COUNT;
    const nearness = Math.max(0, 1 - Math.abs(bandCentre - barCentre) / TEAR_REACH);
    const direction = 2 * unit(TEAR_SEED, i) - 1;
    // Adding 0 turns −0 (a far band with a leftward direction) into 0.
    bandOffsets.push(ROLL_MAX_TEAR * nearness * nearness * direction + 0);
  }

  return { offset, barHeight, bandOffsets };
}
