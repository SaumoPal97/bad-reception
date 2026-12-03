/**
 * The Noise_Canvas: a small canvas of snow or fixed grain that CSS scales up to the Screen.
 *
 * Noise_Frames come from the pure `noiseFrame` and are put on the canvas with
 * `putImageData`. The canvas is shown with `image-rendering: auto`, so the browser
 * smooths it as it scales up and the snow reads as soft analog grain, not hard pixels.
 * Importing this module touches no global; the size and pick helpers are pure.
 */

import { NOISE_MAX_HEIGHT, NOISE_MAX_WIDTH, noiseFrame, type FigureMask } from './noise';
import { TV_PALETTE } from './palette';
import { FIGURE_SLOT_MS, NOISE_TICK_MS, hash32, noiseTick, unit } from './schedule';

/**
 * How a Noise_Frame is put on the canvas.
 * - `grey`: opaque greys, exactly as `noiseFrame` makes them.
 * - `light`: white (TV_PALETTE.sheenWhite, #FFFFFF) with each pixel's grey code as its
 *   alpha. Drawn with normal blending at opacity `a`, this gives `B + a × g × (1 − B)` over
 *   any backdrop `B`, which is exactly `screen` blending of the grey `g` at opacity `a`
 *   (both composited in sRGB). So the snow lightens like screen-blended snow without a
 *   blend mode, and reads the same over our own Picture_Canvas, over the live video in the
 *   Frame_Fallback and over the page in the Viewport_Screen. No blend group is needed, so
 *   the Shadow_Host's stacking context cannot cut the page out from under it.
 */
export type NoiseForm = 'grey' | 'light';

const LIGHT = TV_PALETTE.sheenWhite;

/**
 * Re-encodes opaque grey RGBA bytes in the `light` form, in place: every pixel becomes
 * white with its old red value as alpha.
 *
 * Invariants: pure apart from writing `data`; never throws; touches only whole pixels
 * (a trailing partial pixel is left as it is); a grey pixel `(g, g, g, 255)` becomes
 * `(255, 255, 255, g)`, so a frame's grey range becomes the same alpha range and the
 * luminance it adds on screen is bounded exactly as screen blending of the grey is.
 */
export function toLightForm(data: Uint8ClampedArray): void {
  const end = data.length - (data.length % 4);
  for (let i = 0; i < end; i += 4) {
    const g = data[i] ?? 0;
    data[i] = LIGHT.r;
    data[i + 1] = LIGHT.g;
    data[i + 2] = LIGHT.b;
    data[i + 3] = g;
  }
}

/** How many snow frames the pool holds. */
export const NOISE_POOL_SIZE = 6;

/** Screen CSS pixels per Noise_Canvas pixel, before the width cap. */
export const NOISE_SCALE_DIVISOR = 4;

/** The class of the Noise_Canvas element. */
export const NOISE_CANVAS_CLASS = 'br-noise';

/**
 * Rules for the Noise_Canvas, for the renderer's sheet. The canvas fills its parent layer
 * and is scaled with smoothing on.
 */
export const NOISE_CANVAS_CSS =
  `.${NOISE_CANVAS_CLASS} { position: absolute; inset: 0; width: 100%; height: 100%; ` +
  'display: block; image-rendering: auto; pointer-events: none; }';

/** `noiseFrame` index of the calm grain texture (fixed, so the grain never changes). */
const GRAIN_INDEX = 0;

/** Figure frames use indices from here on, so they never repeat a pool frame. */
const FIGURE_INDEX_BASE = NOISE_POOL_SIZE;

/** A canvas size in whole pixels. */
export interface CanvasSize {
  readonly width: number;
  readonly height: number;
}

/**
 * The Noise_Canvas size for a Screen of `screenWidth × screenHeight` CSS pixels.
 *
 * Invariants: pure and never throws. A size that is not finite or not above 0 gives
 * `{ width: 0, height: 0 }`. Otherwise the width is `min(320, ceil(screenWidth / 4))`
 * and the height follows the Screen's aspect ratio (rounded, at least 1); when that height
 * would pass 180, the height is 180 and the width shrinks to keep the aspect ratio (at
 * least 1). So both are whole numbers from 1, the width is at most NOISE_MAX_WIDTH and the
 * height at most NOISE_MAX_HEIGHT.
 */
export function noiseCanvasSize(screenWidth: number, screenHeight: number): CanvasSize {
  if (!Number.isFinite(screenWidth) || !Number.isFinite(screenHeight)) {
    return { width: 0, height: 0 };
  }
  if (screenWidth <= 0 || screenHeight <= 0) return { width: 0, height: 0 };
  const scaled = Math.ceil(screenWidth / NOISE_SCALE_DIVISOR);
  let width = Math.max(1, Math.min(NOISE_MAX_WIDTH, scaled));
  let height = Math.max(1, Math.round((width * screenHeight) / screenWidth));
  if (!(height <= NOISE_MAX_HEIGHT)) {
    height = NOISE_MAX_HEIGHT;
    const keep = Math.round((height * screenWidth) / screenHeight);
    width = Math.max(1, Math.min(width, Number.isFinite(keep) ? keep : 1));
  }
  return { width, height };
}

/** Which pool frame a tick draws, and the wrap-around offset it is drawn at. */
export interface NoisePick {
  /** Pool index, 0 to NOISE_POOL_SIZE − 1. */
  readonly index: number;
  /** Offset in pixels, 0 to width − 1 (0 for an empty size). */
  readonly dx: number;
  /** Offset in pixels, 0 to height − 1 (0 for an empty size). */
  readonly dy: number;
}

/**
 * The pool frame and offset for a noise tick.
 *
 * Invariants: pure and never throws; the same arguments always give the same pick;
 * `index` is `hash32(seed, tick) mod NOISE_POOL_SIZE`; `dx` is
 * `hash32(seed, tick, 1) mod width` and `dy` is `hash32(seed, tick, 2) mod height`, each 0
 * when that dimension is not a whole number above 0. Seeded offsets differ from tick to
 * tick, so a pool of 6 frames never visibly loops.
 */
export function noisePick(seed: number, tick: number, size: CanvasSize): NoisePick {
  const index = hash32(seed, tick) % NOISE_POOL_SIZE;
  const w = Number.isInteger(size.width) && size.width > 0 ? size.width : 0;
  const h = Number.isInteger(size.height) && size.height > 0 ? size.height : 0;
  const dx = w > 0 ? hash32(seed, tick, 1) % w : 0;
  const dy = h > 0 ? hash32(seed, tick, 2) % h : 0;
  return { index, dx, dy };
}

/**
 * Where the figure sits for the figure slot holding `nowMs`.
 *
 * Invariants: pure and never throws; the mask is the same for every time in one
 * FIGURE_SLOT_MS slot, so the figure holds still for its whole 250 ms appearance; a
 * non-finite or negative time counts as 0. The head is off-centre: `cx` is in
 * [0.22, 0.34) or [0.66, 0.78), `cy` in [0.3, 0.5) and `scale` in [0.26, 0.34).
 */
export function figureMaskFor(seed: number, nowMs: number): FigureMask {
  const t = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : 0;
  const slot = Math.floor(t / FIGURE_SLOT_MS);
  const across = 0.12 * unit(seed, slot, 4);
  const cx = unit(seed, slot, 3) < 0.5 ? 0.22 + across : 0.66 + across;
  const cy = 0.3 + 0.2 * unit(seed, slot, 5);
  const scale = 0.26 + 0.08 * unit(seed, slot, 6);
  return { cx, cy, scale };
}

/** A Noise_Canvas with its frame pool. */
export interface NoiseLayer {
  /** The canvas element, class NOISE_CANVAS_CLASS; the renderer places and fades it. */
  readonly canvas: HTMLCanvasElement;
  /**
   * Snow for the animation frame at `nowMs`, for a Screen of the given CSS size. `figure`
   * is true when the figure schedule is on and the static is fully up.
   */
  drawSnow(nowMs: number, screenWidth: number, screenHeight: number, figure: boolean): void;
  /** The fixed calm grain texture. Drawn once; later calls do nothing until snow replaces it. */
  drawGrain(nowMs: number, screenWidth: number, screenHeight: number): void;
  /** Frees the pool and shrinks the canvas to nothing. The layer may be drawn again later. */
  release(): void;
}

/**
 * Builds a Noise_Canvas in `doc`, detached.
 *
 * Invariants:
 * - while `isVisible()` is false, `drawSnow` and `drawGrain` generate nothing and draw
 *   nothing;
 * - at most one Noise_Frame is generated per animation frame (per distinct `nowMs`),
 *   across both methods: the pool of NOISE_POOL_SIZE frames is filled lazily, one frame
 *   per call, and the figure and grain frames count too;
 * - `drawSnow` puts a new Noise_Frame on the canvas only when `noiseTick(nowMs)` differs
 *   from the tick of the last one it put and at least NOISE_TICK_MS (84 ms) has passed
 *   since that put, so any 13 draws span at least 1008 ms and at most 12 new frames are
 *   drawn in any closed 1000 ms window, whatever the frame rate. The frame is the pool
 *   frame `noisePick(seed, tick, size)` picks (or a ready one while the pool fills), put
 *   with its wrap-around offset by up to four clipped `putImageData` calls; while
 *   `figure` is true it is instead a fresh frame with `figureMaskFor(seed, nowMs)`, put
 *   with no offset;
 * - the canvas size is `noiseCanvasSize` of the Screen, at most 320 × 180; a size change
 *   clears the canvas and the pool, and the next tick draws at the new size;
 * - `drawGrain` puts `noiseFrame(seed, 0, …)` once and then does nothing until a snow
 *   frame replaces it or the layer is released, so the calm grain never changes between
 *   frames; it keeps the current canvas size (CSS stretches it) and sizes the canvas only
 *   when it has none;
 * - with `form` `grey` (the default) the canvas is opaque and frames are put as made;
 *   with `light` the canvas has alpha and every frame is put through `toLightForm`;
 * - the canvas never reads pixels back; if the 2D context is unavailable nothing is
 *   drawn and nothing throws.
 */
export function createNoiseLayer(
  doc: Document,
  seed: number,
  isVisible: () => boolean,
  form: NoiseForm = 'grey',
): NoiseLayer {
  const canvas = doc.createElement('canvas');
  canvas.className = NOISE_CANVAS_CLASS;
  canvas.width = 0;
  canvas.height = 0;
  const light = form === 'light';
  const ctx = canvas.getContext('2d', { alpha: light });

  let pool: ImageData[] = [];
  let grain: ImageData | null = null;
  let grainShown = false;
  let lastTick: number | null = null;
  let lastDrawMs: number | null = null;
  let lastGenerationMs: number | null = null;

  const canGenerate = (nowMs: number): boolean => lastGenerationMs !== nowMs;

  /**
   * True when at least NOISE_TICK_MS has passed since the last snow draw. Frames sample the
   * tick late by up to one frame, so a tick change alone could let 13 draws fall in a
   * closed 1000 ms window; this spacing makes any 13 draws span at least 1008 ms. A time
   * before the last draw (a reset time base) counts as spaced, so the layer cannot freeze.
   */
  const spacedFromLastDraw = (nowMs: number): boolean => {
    if (lastDrawMs === null) return true;
    const elapsed = nowMs - lastDrawMs;
    return !(elapsed >= 0 && elapsed < NOISE_TICK_MS);
  };

  const generate = (
    context: CanvasRenderingContext2D,
    nowMs: number,
    index: number,
    figure: FigureMask | null,
  ): ImageData | null => {
    lastGenerationMs = nowMs;
    const frame = noiseFrame(seed, index, canvas.width, canvas.height, figure);
    if (frame.width === 0 || frame.height === 0) return null;
    const image = context.createImageData(frame.width, frame.height);
    image.data.set(frame.data);
    if (light) toLightForm(image.data);
    return image;
  };

  const resize = (size: CanvasSize): void => {
    if (canvas.width === size.width && canvas.height === size.height) return;
    canvas.width = size.width;
    canvas.height = size.height;
    pool = [];
    grain = null;
    grainShown = false;
  };

  const putWrapped = (
    context: CanvasRenderingContext2D,
    image: ImageData,
    dx: number,
    dy: number,
  ): void => {
    context.putImageData(image, dx, dy);
    if (dx > 0) context.putImageData(image, dx - image.width, dy);
    if (dy > 0) context.putImageData(image, dx, dy - image.height);
    if (dx > 0 && dy > 0) context.putImageData(image, dx - image.width, dy - image.height);
  };

  const fillPool = (context: CanvasRenderingContext2D, nowMs: number): void => {
    if (pool.length >= NOISE_POOL_SIZE || !canGenerate(nowMs)) return;
    const image = generate(context, nowMs, pool.length, null);
    if (image !== null) pool.push(image);
  };

  return {
    canvas,
    drawSnow(nowMs, screenWidth, screenHeight, figure) {
      if (ctx === null || !isVisible()) return;
      const size = noiseCanvasSize(screenWidth, screenHeight);
      if (size.width === 0) return;
      resize(size);
      const tick = noiseTick(nowMs);
      if (tick !== lastTick && spacedFromLastDraw(nowMs)) {
        if (figure && canGenerate(nowMs)) {
          const image = generate(ctx, nowMs, FIGURE_INDEX_BASE + tick, figureMaskFor(seed, nowMs));
          if (image !== null) {
            ctx.putImageData(image, 0, 0);
            lastTick = tick;
            lastDrawMs = nowMs;
            grainShown = false;
          }
        } else {
          if (pool.length === 0) fillPool(ctx, nowMs);
          const pick = noisePick(seed, tick, size);
          const image = pool[pick.index] ?? pool[pick.index % Math.max(1, pool.length)];
          if (image !== undefined) {
            putWrapped(ctx, image, pick.dx, pick.dy);
            lastTick = tick;
            lastDrawMs = nowMs;
            grainShown = false;
          }
        }
      }
      fillPool(ctx, nowMs);
    },
    drawGrain(nowMs, screenWidth, screenHeight) {
      if (ctx === null || !isVisible() || grainShown) return;
      if (canvas.width === 0 || canvas.height === 0) {
        const size = noiseCanvasSize(screenWidth, screenHeight);
        if (size.width === 0) return;
        resize(size);
      }
      if (grain === null) {
        const fromPool = pool[GRAIN_INDEX];
        if (fromPool !== undefined) grain = fromPool;
        else if (canGenerate(nowMs)) grain = generate(ctx, nowMs, GRAIN_INDEX, null);
      }
      if (grain === null) return;
      ctx.putImageData(grain, 0, 0);
      grainShown = true;
    },
    release() {
      pool = [];
      grain = null;
      grainShown = false;
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}
