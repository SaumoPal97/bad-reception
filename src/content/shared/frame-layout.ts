/**
 * The Frame_Layout: where the Device's Frame_Strips and the Screen go in a viewport
 * (device-frame Requirement 1). Pure: no DOM, clock, storage or Chrome API, so it runs in
 * Node tests and the Device only draws what it returns.
 */

import { noNegZero, type Box } from './layout';

/** The two Devices: the TV_Cabinet on YouTube and the Handset on Instagram and X. */
export type DeviceKind = 'tv' | 'phone';

/** The thickness of each Frame_Strip in CSS px. */
export interface StripSizes {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/**
 * The full strip sizes. TV: a 16 px bezel along the top and sides and a 56 px control
 * strip. Handset: a 10 px body edge, a 28 px top strip and a 56 px bottom strip.
 */
export const FRAME_STRIPS: Readonly<Record<DeviceKind, StripSizes>> = Object.freeze({
  tv: Object.freeze({ top: 16, right: 16, bottom: 56, left: 16 }),
  phone: Object.freeze({ top: 28, right: 10, bottom: 56, left: 10 }),
});

/** From this window size up the strips always have their full sizes (Requirement 1.4). */
export const MIN_FULL_FRAME = Object.freeze({ width: 480, height: 360 });

/** The share of the window's area the Screen keeps from MIN_FULL_FRAME up. */
export const MIN_SCREEN_SHARE_FULL = 0.7;

/** The share of each side the Screen keeps on any window (Requirement 1.5). */
export const MIN_SCREEN_SHARE_EDGE = 0.5;

/** The Screen and the four Frame_Strips, in viewport coordinates. */
export interface FrameLayout {
  /** The viewport as used: sizes below 1 or not finite count as 1, offsets as 0. */
  readonly viewport: Box;
  readonly screen: Box;
  readonly top: Box;
  readonly right: Box;
  readonly bottom: Box;
  readonly left: Box;
  /** 1 at full strip size, below 1 when the strips were shrunk. */
  readonly scale: number;
}

function side(value: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? value : 1;
}

function offset(value: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? noNegZero(value) : 0;
}

function box(left: number, top: number, width: number, height: number): Box {
  return {
    left: noNegZero(left),
    top: noNegZero(top),
    width: noNegZero(width),
    height: noNegZero(height),
  };
}

function layoutFor(viewport: Box, sizes: StripSizes): FrameLayout {
  const x = offset(viewport.left);
  const y = offset(viewport.top);
  const w = side(viewport.width);
  const h = side(viewport.height);
  const keep = 1 - MIN_SCREEN_SHARE_EDGE;
  const across = sizes.left + sizes.right;
  const down = sizes.top + sizes.bottom;
  const scale = Math.min(
    1,
    across > 0 ? (w * keep) / across : 1,
    down > 0 ? (h * keep) / down : 1,
  );
  const t = Math.floor(sizes.top * scale);
  const r = Math.floor(sizes.right * scale);
  const b = Math.floor(sizes.bottom * scale);
  const l = Math.floor(sizes.left * scale);
  const middle = h - t - b;
  return {
    viewport: box(x, y, w, h),
    screen: box(x + l, y + t, w - l - r, middle),
    top: box(x, y, w, t),
    bottom: box(x, y + h - b, w, b),
    left: box(x, y + t, l, middle),
    right: box(x + w - r, y + t, r, middle),
    scale,
  };
}

/**
 * The Frame_Layout for a Device in a viewport.
 *
 * Invariants:
 * - pure, deterministic and total: a width or height that is not finite or is below 1
 *   counts as 1, and a non-finite `left` or `top` as 0;
 * - the Screen lies inside the viewport with a positive width and height; no strip
 *   overlaps the Screen, and the strips and the Screen together tile the viewport;
 * - each strip is `floor(full size × scale)` with `scale = min(1, 0.5 W / (l + r),
 *   0.5 H / (t + b))`, so the strips only ever shrink and the Screen keeps at least
 *   MIN_SCREEN_SHARE_EDGE of the viewport's width and of its height;
 * - from MIN_FULL_FRAME (480 × 360) up, `scale` is 1, every strip has its FRAME_STRIPS
 *   size, and the Screen keeps at least MIN_SCREEN_SHARE_FULL of the viewport's area;
 * - with whole-pixel viewport sizes and offsets every edge is a whole pixel; no field is −0.
 */
export function frameLayout(kind: DeviceKind, viewport: Box): FrameLayout {
  return layoutFor(viewport, FRAME_STRIPS[kind]);
}

/**
 * The layout with no window frame (Device option `windowFrame` off): the Screen is the
 * whole viewport and every strip is empty.
 *
 * Invariants: pure and total, with the same sanitising as `frameLayout`; the Screen equals
 * the sanitised viewport; `scale` is 1; every strip has zero width or height.
 */
export function bareLayout(viewport: Box): FrameLayout {
  return layoutFor(viewport, { top: 0, right: 0, bottom: 0, left: 0 });
}
