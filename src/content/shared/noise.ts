/**
 * Noise_Frames: pure, seeded snow and static for the Noise_Canvas.
 *
 * Every pixel is a grey (R = G = B) between NOISE_GREY_MIN and NOISE_GREY_MAX, so a frame
 * is monochrome and its Relative_Luminance range is about 0.265, under the
 * Noise_Luminance_Cap. The figure is drawn only by moving values inside that same range.
 */

import { hash32 } from './schedule';

/** The darkest noise grey, as an sRGB code. Relative luminance ≈ 0.040. */
export const NOISE_GREY_MIN = 56;

/** The brightest noise grey, as an sRGB code. Relative luminance ≈ 0.305. */
export const NOISE_GREY_MAX = 150;

/** The largest allowed Relative_Luminance difference within one Noise_Frame. */
export const NOISE_LUMINANCE_CAP = 0.3;

/** The widest Noise_Frame, in pixels. The Noise_Canvas is scaled up to the Screen. */
export const NOISE_MAX_WIDTH = 320;

/** The tallest Noise_Frame, in pixels. */
export const NOISE_MAX_HEIGHT = 180;

/** The share of each pixel's value that is fresh noise; the rest is its left neighbour's. */
const FRESH_SHARE = 0.7;

/** The share of each fresh value taken from its scan line's own level (tuner line drift). */
const LINE_SHARE = 0.15;

/** How far the figure's head and shoulders pull a value towards 1. */
const FIGURE_LIFT = 0.25;

/** How far the figure's eye hollows pull a value towards 0. */
const EYE_DARKEN = 0.4;

/** The largest FigureMask scale; a bigger figure would stop being subtle. */
const MAX_FIGURE_SCALE = 1;

const TWO_POW_32 = 4_294_967_296;

/**
 * A seeded pseudo-random generator (mulberry32).
 *
 * Invariants: pure in the sense that it reads no clock and no random source; the seed's
 * low 32 bits pick the sequence (NaN and ±Infinity count as 0), so two generators made
 * from the same seed return the same sequence. Every value is in [0, 1).
 */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / TWO_POW_32;
  };
}

/**
 * Where the figure sits in a Noise_Frame. `cx` and `cy` are the centre of the head as
 * fractions of the frame's width and height (0 to 1); `scale` is the head height as a
 * fraction of the frame's height (above 0, at most 1). The shoulders reach below the head
 * and are cut off by the frame's bottom edge when they run past it.
 */
export interface FigureMask {
  readonly cx: number;
  readonly cy: number;
  readonly scale: number;
}

/** One Noise_Frame: RGBA bytes, row by row, `width × height × 4` long. */
export interface NoiseFrame {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray<ArrayBuffer>;
}

/** A requested size as whole pixels within 0..max; non-finite or not above 0 gives 0. */
function clampSize(size: number, max: number): number {
  if (!Number.isFinite(size) || size <= 0) return 0;
  return Math.min(Math.floor(size), max);
}

/** Hermite smoothstep from `edge0` (0) to `edge1` (1); the edges may be in either order. */
function smooth(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** The elliptical distance of `(dx, dy)` from a centre with radii `rx`, `ry` (1 on the rim). */
function ellipse(dx: number, dy: number, rx: number, ry: number): number {
  const ex = dx / rx;
  const ey = dy / ry;
  return Math.sqrt(ex * ex + ey * ey);
}

/** A figure placed in pixel space, or null when the mask is unusable. */
interface PlacedFigure {
  readonly x: number;
  readonly y: number;
  readonly unit: number;
}

function placeFigure(
  figure: FigureMask | null,
  width: number,
  height: number,
): PlacedFigure | null {
  if (figure === null) return null;
  const { cx, cy, scale } = figure;
  if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(scale)) return null;
  if (scale <= 0) return null;
  const unit = Math.min(scale, MAX_FIGURE_SCALE) * height;
  if (unit < 1) return null;
  return { x: cx * width, y: cy * height, unit };
}

/**
 * The figure's two weights at a pixel, each in [0, 1]: `lift` for the pale head and
 * shoulders, `eyes` for the dark eye hollows. Soft edges everywhere, so there is no outline.
 */
function figureWeights(
  fig: PlacedFigure,
  px: number,
  py: number,
): { readonly lift: number; readonly eyes: number } {
  const dx = (px + 0.5 - fig.x) / fig.unit;
  const dy = (py + 0.5 - fig.y) / fig.unit;
  if (Math.abs(dx) > 1.1 || dy < -0.6 || dy > 1.8) return { lift: 0, eyes: 0 };

  // A pale oval head, slightly narrower than tall.
  const head = smooth(1, 0.65, ellipse(dx, dy, 0.34, 0.5));
  // Rounded shoulders below it, dissolving into the snow further down.
  const shoulders = smooth(1, 0.7, ellipse(dx, dy - 1, 0.95, 0.5)) * smooth(1.7, 0.9, dy) * 0.85;
  const lift = Math.max(head, shoulders);

  // Two dark hollows a little above the head's middle, set slightly apart.
  const eyeY = dy + 0.08;
  const left = smooth(1, 0.35, ellipse(dx + 0.13, eyeY, 0.075, 0.06));
  const right = smooth(1, 0.35, ellipse(dx - 0.13, eyeY, 0.075, 0.06));
  return { lift, eyes: Math.max(left, right) };
}

/**
 * One Noise_Frame of monochrome analog snow.
 *
 * Invariants: pure and never throws; reads no clock and no random source; the same
 * arguments always give the same bytes, so `noiseFrame(seed, 0, w, h, null)` drawn once is
 * the calm grain texture. `width` and `height` are floored and clamped to
 * NOISE_MAX_WIDTH × NOISE_MAX_HEIGHT; a size that is 0, negative or non-finite gives an
 * empty frame (that dimension 0, `data` empty). `data.length` is `width × height × 4`.
 * Every pixel has R = G = B, a whole number in NOISE_GREY_MIN..NOISE_GREY_MAX, and
 * alpha 255, so the frame's Relative_Luminance range is at most about 0.265, under
 * NOISE_LUMINANCE_CAP. `seed` and `index` pick the frame through `hash32`.
 *
 * Each pixel is `lo + (hi − lo) × v`: `v` is 70 % fresh value and 30 % the left
 * neighbour's `v`, and each fresh value carries 15 % of its scan line's own level, so the
 * grain smears a little along the line and lines vary slightly in brightness. With a
 * usable FigureMask, `v` is pulled up to 25 % towards 1 inside the head and shoulders and
 * up to 40 % towards 0 inside the eye hollows. Both pulls keep `v` in [0, 1), so the figure
 * uses only grey levels the frame already has. A FigureMask with a non-finite field, a
 * scale not above 0, or a head under 1 pixel tall is ignored.
 */
export function noiseFrame(
  seed: number,
  index: number,
  width: number,
  height: number,
  figure: FigureMask | null,
): NoiseFrame {
  const w = clampSize(width, NOISE_MAX_WIDTH);
  const h = clampSize(height, NOISE_MAX_HEIGHT);
  if (w === 0 || h === 0) return { width: w, height: h, data: new Uint8ClampedArray(0) };

  const data = new Uint8ClampedArray(w * h * 4);
  const next = mulberry32(hash32(seed, index));
  const fig = placeFigure(figure, w, h);
  const span = NOISE_GREY_MAX - NOISE_GREY_MIN;

  for (let y = 0; y < h; y += 1) {
    const lineLevel = next();
    let left = 0;
    for (let x = 0; x < w; x += 1) {
      const fresh = (1 - LINE_SHARE) * next() + LINE_SHARE * lineLevel;
      const smeared = x === 0 ? fresh : FRESH_SHARE * fresh + (1 - FRESH_SHARE) * left;
      left = smeared;

      let v = smeared;
      if (fig !== null) {
        const { lift, eyes } = figureWeights(fig, x, y);
        v += FIGURE_LIFT * lift * (1 - v);
        v -= EYE_DARKEN * eyes * v;
      }

      const level = Math.round(NOISE_GREY_MIN + span * v);
      const grey = Math.min(NOISE_GREY_MAX, Math.max(NOISE_GREY_MIN, level));
      const i = (y * w + x) * 4;
      data[i] = grey;
      data[i + 1] = grey;
      data[i + 2] = grey;
      data[i + 3] = 255;
    }
  }

  return { width: w, height: h, data };
}
