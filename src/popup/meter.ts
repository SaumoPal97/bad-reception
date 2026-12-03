/**
 * The Bitmap_Meter and the bitmap title: the popup's two pixel drawings, in the look of a
 * 1990s handset's LCD (Requirements 5.5, 5.6, 14.2, 14.3).
 *
 * The meter is the same hardware as the phone mode's Reception_Indicator: a forked antenna
 * mast, then five hard-edged bars standing on one baseline and rising left to right, the
 * first Bar_Count filled solid and the rest drawn as one-pixel outlines. Beside them the
 * Displayed_Signal is written in the shared Bitmap_Font. The title is "BAD RECEPTION" in
 * the same font. Nothing here loads a font file or web font.
 *
 * Everything is laid out on a grid of Meter_Units, one unit being one Bitmap_Font pixel.
 * A plan multiplies the grid by a whole-number `scale`, so every rectangle has whole-pixel
 * coordinates and every font pixel is a hard-edged `scale × scale` square. The plans are
 * pure. `drawMeter` and `drawTitle` pick the scale from the canvas's device pixel ratio, so
 * one plan pixel is one device pixel and the drawing is sharp on every screen; the canvas
 * keeps its CSS size near `METER_SCALE` or `TITLE_SCALE` CSS px per unit and is shown with
 * `image-rendering: pixelated`. The draw functions only clear the canvas and `fillRect`.
 *
 * Colours come only from POPUP_PALETTE: filled bars, mast and type in phosphor `green`,
 * empty-bar outlines in `dimGreen`; the canvas is transparent so the page's glass shows
 * through. No gradient, shadow or anti-aliased edge.
 */

import { GLYPH_HEIGHT, textBitmap, type TextBitmap } from '../content/shared/bitmap-font';
import { cssColour } from '../content/shared/colour';
import { POPUP_PALETTE, type PopupColourName } from './palette';
import { displayedSignal } from './text';

// ---------------------------------------------------------------------------------------
// Layout, in Meter_Units (one unit is one Bitmap_Font pixel)
// ---------------------------------------------------------------------------------------

/** How many bars the meter has. */
export const METER_BAR_COUNT = 5;

/** Each bar's width, in units. Wide enough for a one-unit outline around a hollow. */
export const METER_BAR_WIDTH = 3;

/** The gap between neighbouring bars, in units. */
export const METER_BAR_GAP = 1;

/** The bars' heights left to right, in units: strictly rising, all on one baseline. */
export const METER_BAR_HEIGHTS: readonly number[] = Object.freeze([3, 5, 7, 9, 11]);

/** The meter's height, in units: the tallest bar. */
export const METER_HEIGHT_UNITS = 11;

/** The mast's width, in units: a forked tip three columns apart on a one-unit mast. */
const MAST_WIDTH = 5;

/** The first bar's left edge, in units: one unit clear of the mast. */
export const METER_BARS_LEFT = MAST_WIDTH + 1;

/** The bars' right edge, in units. */
const BARS_RIGHT =
  METER_BARS_LEFT + METER_BAR_COUNT * METER_BAR_WIDTH + (METER_BAR_COUNT - 1) * METER_BAR_GAP;

/** The Displayed_Signal's left edge, in units: three units clear of the last bar. */
export const METER_DIGITS_LEFT = BARS_RIGHT + 3;

/**
 * Rows of a glyph above and on the baseline (the cap height). Digits and capitals have no
 * descenders, so the two descender rows are never drawn and add no blank space.
 */
export const CAP_ROWS = 7;

/** The Displayed_Signal's top edge, in units: its baseline is the bars' baseline. */
export const METER_DIGITS_TOP = METER_HEIGHT_UNITS - CAP_ROWS;

/** The widest number shown, so the canvas never changes size as the number changes. */
const DIGIT_FIELD_WIDTH = textBitmap('100').width;

/** The meter's width, in units. */
export const METER_WIDTH_UNITS = METER_DIGITS_LEFT + DIGIT_FIELD_WIDTH;

/** The title's text. */
export const TITLE_TEXT = 'BAD RECEPTION';

/** The meter's size on the page: CSS px per unit at a device pixel ratio of 1. */
export const METER_SCALE = 3;

/** The title's size on the page: CSS px per unit at a device pixel ratio of 1. */
export const TITLE_SCALE = 3;

/** The largest scale honoured, so a huge value cannot make a huge canvas. */
const MAX_SCALE = 32;

// ---------------------------------------------------------------------------------------
// Plans
// ---------------------------------------------------------------------------------------

/** What a rectangle draws. */
export type PlanPart = 'mast' | 'bar' | 'digit' | 'letter';

/** One rectangle to fill, in whole canvas pixels, with its palette colour. */
export interface PlanRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly colour: PopupColourName;
  readonly part: PlanPart;
}

/** One bar's outer box, in whole canvas pixels, and whether it is filled. */
export interface MeterBar {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly filled: boolean;
}

/** A drawing: the canvas size and the rectangles to fill, in order. */
export interface PixelPlan {
  /** The canvas width and height, in canvas pixels. */
  readonly width: number;
  readonly height: number;
  /** Canvas pixels per unit, a whole number from 1 to 32. */
  readonly scale: number;
  readonly rects: readonly PlanRect[];
}

/** The meter's drawing, plus each bar's outer box for readers and tests. */
export interface MeterPlan extends PixelPlan {
  /** The five bars, left to right. */
  readonly bars: readonly MeterBar[];
}

/**
 * A whole scale from 1 to 32.
 *
 * Invariants: pure and never throws; a value that is not finite or is below 1 gives 1;
 * any other is rounded down and clamped to 32.
 */
export function sanitiseScale(scale: number): number {
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale < 1) return 1;
  return Math.min(MAX_SCALE, Math.floor(scale));
}

/**
 * How many bars are filled for a Bar_Count.
 *
 * Invariants: pure and never throws; an integer from 0 to 5; a value that is not finite
 * gives 0; a fraction is rounded down; values outside 0..5 are clamped.
 */
export function filledBarCount(barCount: number): number {
  if (typeof barCount !== 'number' || !Number.isFinite(barCount)) return 0;
  return Math.min(METER_BAR_COUNT, Math.max(0, Math.floor(barCount)));
}

/**
 * The scale that puts one plan pixel on one device pixel for a canvas shown at `cssScale`
 * CSS px per unit.
 *
 * Invariants: pure and never throws; a whole number from 1 to 32; `cssScale` is first
 * sanitised with `sanitiseScale`; a ratio that is not finite or not above 0 counts as 1;
 * otherwise `round(cssScale × ratio)`, at least 1. At ratio 1 it equals the sanitised
 * `cssScale`, and at ratio 2 it is twice that (up to 32).
 */
export function deviceScale(cssScale: number, devicePixelRatio: number): number {
  const css = sanitiseScale(cssScale);
  const valid =
    typeof devicePixelRatio === 'number' &&
    Number.isFinite(devicePixelRatio) &&
    devicePixelRatio > 0;
  const ratio = valid ? devicePixelRatio : 1;
  return sanitiseScale(Math.max(1, Math.round(css * ratio)));
}

/** One `scale × scale` square for every lit pixel of the cap-height rows of `bitmap`. */
function glyphRects(
  bitmap: TextBitmap,
  left: number,
  top: number,
  scale: number,
  part: PlanPart,
): PlanRect[] {
  const rects: PlanRect[] = [];
  const rows = Math.min(CAP_ROWS, GLYPH_HEIGHT);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < bitmap.width; column++) {
      if (bitmap.bits[row * bitmap.width + column] !== 1) continue;
      rects.push({
        x: (left + column) * scale,
        y: (top + row) * scale,
        width: scale,
        height: scale,
        colour: 'green',
        part,
      });
    }
  }
  return rects;
}

/** The forked mast, in units: like the phone's Reception_Indicator mast. */
const MAST_UNITS: readonly { x: number; y: number; width: number; height: number }[] =
  Object.freeze([
    { x: 0, y: 0, width: 1, height: 1 },
    { x: 4, y: 0, width: 1, height: 1 },
    { x: 1, y: 1, width: 1, height: 1 },
    { x: 3, y: 1, width: 1, height: 1 },
    { x: 2, y: 2, width: 1, height: METER_HEIGHT_UNITS - 2 },
  ]);

/** A bar's box without its `filled` flag. */
function barBox(bar: MeterBar): { x: number; y: number; width: number; height: number } {
  return { x: bar.x, y: bar.y, width: bar.width, height: bar.height };
}

/** The four sides of a hollow bar, each one scale pixel thick. */
function outlineRects(bar: MeterBar, s: number): PlanRect[] {
  const side = (x: number, y: number, width: number, height: number): PlanRect => ({
    x,
    y,
    width,
    height,
    colour: 'dimGreen',
    part: 'bar',
  });
  const inner = bar.height - 2 * s;
  return [
    side(bar.x, bar.y, bar.width, s),
    side(bar.x, bar.y + bar.height - s, bar.width, s),
    side(bar.x, bar.y + s, s, inner),
    side(bar.x + bar.width - s, bar.y + s, s, inner),
  ];
}

/**
 * The Bitmap_Meter's drawing for a Bar_Count and a Displayed_Signal at a scale.
 *
 * Invariants:
 * - pure and never throws, for any numbers including NaN and infinities;
 * - `scale` is `sanitiseScale(scale)`; the size is `METER_WIDTH_UNITS × scale` by
 *   `METER_HEIGHT_UNITS × scale`, the same for every Bar_Count and number;
 * - `bars` holds five bars left to right, `METER_BAR_WIDTH × scale` wide with
 *   `METER_BAR_GAP × scale` between neighbours, of strictly rising heights
 *   `METER_BAR_HEIGHTS × scale`, all ending on the bottom edge; the first
 *   `filledBarCount(barCount)` are filled and the rest are not (Requirement 5.5);
 * - each filled bar is one `green` rectangle the size of its box; each empty bar is four
 *   `dimGreen` rectangles one scale pixel thick around a hollow (Requirement 5.5);
 * - the mast is `green`, left of the first bar and clear of it;
 * - the number is `displayedSignal(displayed)` (so an integer 0..100, NaN as 100) written
 *   with `textBitmap`, its left edge at `METER_DIGITS_LEFT` and its baseline on the bars'
 *   baseline; every lit font pixel is one `green` `scale × scale` square (Requirement 5.6);
 * - every rectangle has whole-number coordinates, positive size and lies inside the
 *   canvas; every colour is a POPUP_PALETTE name.
 */
export function meterPlan(barCount: number, displayed: number, scale: number): MeterPlan {
  const s = sanitiseScale(scale);
  const filled = filledBarCount(barCount);
  const rects: PlanRect[] = [];

  for (const unit of MAST_UNITS) {
    rects.push({
      x: unit.x * s,
      y: unit.y * s,
      width: unit.width * s,
      height: unit.height * s,
      colour: 'green',
      part: 'mast',
    });
  }

  const bars: MeterBar[] = METER_BAR_HEIGHTS.map((height, i) => ({
    x: (METER_BARS_LEFT + i * (METER_BAR_WIDTH + METER_BAR_GAP)) * s,
    y: (METER_HEIGHT_UNITS - height) * s,
    width: METER_BAR_WIDTH * s,
    height: height * s,
    filled: i < filled,
  }));
  for (const bar of bars) {
    if (bar.filled) {
      rects.push({ ...barBox(bar), colour: 'green', part: 'bar' });
    } else {
      rects.push(...outlineRects(bar, s));
    }
  }

  const digits = textBitmap(String(displayedSignal(displayed)));
  rects.push(...glyphRects(digits, METER_DIGITS_LEFT, METER_DIGITS_TOP, s, 'digit'));

  return {
    width: METER_WIDTH_UNITS * s,
    height: METER_HEIGHT_UNITS * s,
    scale: s,
    rects,
    bars,
  };
}

/** The title's bitmap, made once: the text never changes. */
const TITLE_BITMAP = textBitmap(TITLE_TEXT);

/**
 * The bitmap title's drawing: "BAD RECEPTION" in the Bitmap_Font at a scale.
 *
 * Invariants: pure and never throws; `scale` is `sanitiseScale(scale)`; the size is
 * `textBitmap(TITLE_TEXT).width × scale` by `CAP_ROWS × scale` (capitals have no
 * descenders); every lit font pixel is one `green` `scale × scale` square with
 * whole-number coordinates inside the canvas, in reading order (Requirements 14.2, 14.3).
 */
export function titlePlan(scale: number): PixelPlan {
  const s = sanitiseScale(scale);
  return {
    width: TITLE_BITMAP.width * s,
    height: CAP_ROWS * s,
    scale: s,
    rects: glyphRects(TITLE_BITMAP, 0, 0, s, 'letter'),
  };
}

// ---------------------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------------------

/** The canvas's device pixel ratio, or 1 when it has no window or a broken ratio. */
function ratioOf(canvas: HTMLCanvasElement): number {
  const ratio = canvas.ownerDocument?.defaultView?.devicePixelRatio;
  return typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
}

/** A CSS length in px with at most 4 decimals. */
function px(value: number): string {
  return `${Math.round(value * 10000) / 10000}px`;
}

/**
 * Sizes the canvas to the plan (one plan pixel per device pixel, the CSS size the plan
 * divided by the ratio), clears it and fills the plan's rectangles in order. Does nothing
 * when the canvas has no 2D context.
 */
function paint(canvas: HTMLCanvasElement, plan: PixelPlan, ratio: number): void {
  if (canvas.width !== plan.width) canvas.width = plan.width;
  if (canvas.height !== plan.height) canvas.height = plan.height;
  canvas.style.width = px(plan.width / ratio);
  canvas.style.height = px(plan.height / ratio);
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  ctx.clearRect(0, 0, plan.width, plan.height);
  let current: PopupColourName | null = null;
  for (const r of plan.rects) {
    if (r.colour !== current) {
      current = r.colour;
      ctx.fillStyle = cssColour(POPUP_PALETTE[r.colour]);
    }
    ctx.fillRect(r.x, r.y, r.width, r.height);
  }
}

/**
 * Draws the five bars and the Displayed_Signal onto the meter canvas (Requirements 5.5,
 * 5.6).
 *
 * Invariants: draws exactly `meterPlan(barCount, displayed, deviceScale(METER_SCALE,
 * ratio))`, where `ratio` is the canvas window's `devicePixelRatio` (1 when missing or
 * broken); the canvas's pixel size is the plan's size and its CSS size is that divided by
 * the ratio, so each plan pixel is one device pixel; the canvas is cleared, then filled
 * with `fillRect` only. Never throws for any numbers; does nothing more when the canvas
 * has no 2D context. Reads no storage or clock.
 */
export function drawMeter(canvas: HTMLCanvasElement, barCount: number, displayed: number): void {
  const ratio = ratioOf(canvas);
  paint(canvas, meterPlan(barCount, displayed, deviceScale(METER_SCALE, ratio)), ratio);
}

/**
 * Draws the bitmap title "BAD RECEPTION" onto the title canvas (Requirements 14.2, 14.3).
 *
 * Invariants: draws exactly `titlePlan(deviceScale(TITLE_SCALE, ratio))`, sized, cleared
 * and filled as in `drawMeter`. Never throws; does nothing more when the canvas has no 2D
 * context.
 */
export function drawTitle(canvas: HTMLCanvasElement): void {
  const ratio = ratioOf(canvas);
  paint(canvas, titlePlan(deviceScale(TITLE_SCALE, ratio)), ratio);
}
