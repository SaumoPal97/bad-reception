/**
 * The Picture_Canvas pipeline: once per animation frame in frame mode, the TV_Renderer
 * hands this module the Picture_Source and the frame's look, and it draws the degraded
 * picture onto the Picture_Canvas (Requirements 3.6, 3.8, 3.9, 15.4, 15.5).
 *
 * Only Canvas 2D drawing and compositing are used: `drawImage`, `fillRect`, `globalAlpha`,
 * `globalCompositeOperation` and `ctx.filter` with CSS filter functions. Pixels are never
 * read back (no `getImageData`), so a cross-origin or tainted frame costs nothing and no
 * frame data leaves the page. The video element is only read from: nothing here plays,
 * pauses, seeks, mutes or changes the volume of it (Requirement 13.3).
 *
 * The order of one frame, on canvases made once and reused:
 * 1. the source is drawn into the clean canvas at the internal size, squeezed and stretched
 *    back horizontally in proportion to `colourBleed`, so fine detail smears sideways the
 *    way limited analog bandwidth does;
 * 2. the roll (Requirement 3.9): the clean frame at `offset` and at `offset − H − bar` over
 *    a #101210 blanking plate, then tearing as 12 horizontal bands shifted sideways by
 *    whole pixels;
 * 3. the colour wash filter and the chroma bleed: the washed frame split into a red copy
 *    and a cyan copy with multiply masks, and the red copy added back with `lighter`,
 *    shifted right by `colourBleed × 0.006 × W`; in Calm_Mode the same filter also carries
 *    `grayscale(desaturation)` and a blur of 4 CSS px × `blur` (Requirement 5);
 * 4. the ghost (Requirement 3.8): a softer, flatter copy shifted right by `ghostOffset × W`
 *    at a total opacity of `ghostStrength`, plus a fainter second echo further right;
 * 5. the warm, slightly green `multiply` of TV_PALETTE.phosphorWash at `colourWash`, and a
 *    `screen` of the blanking colour that lifts the blacks (Requirement 3.6).
 *
 * Edges stay clean (design step 7, Requirement 3.10): every sideways shift (the red copy,
 * the ghost and its echo, the tearing bands) is drawn through `shiftPlan`, clipped to
 * `0, 0, W, H` with no vertical offset, and the strip it leaves along the near edge is
 * filled from the edge-extended source, so no edge column ever shows only the cyan copy.
 */

import { cssColour } from '../shared/colour';
import { TV_PALETTE } from '../shared/palette';
import { TV_MAX, type TvLook } from './look';
import { rollGeometry, type RollGeometry } from './roll';

/** The Picture_Canvas's largest internal width, in canvas pixels (Requirement 15.4). */
export const PICTURE_MAX_WIDTH = 640;

/** `HTMLMediaElement.HAVE_CURRENT_DATA`, kept here so the module touches no global on load. */
const HAVE_CURRENT_DATA = 2;

/** The chroma shift at `colourBleed` 1, as a share of the internal width (about 4 px at 640). */
const BLEED_SHARE = 0.006;

/** The share of horizontal resolution lost at `colourBleed` 1, before stretching back. */
const SOFT_SHARE = 0.35;

/** The calm blur at `blur` 1, in CSS px (see `tvLook`). */
const CALM_BLUR_CSS_PX = 4;

/** The ghost's own softening: a blur in internal px, and its flatter, slightly lifted tone. */
const GHOST_BLUR = 'blur(0.75px)';
const GHOST_TONE = 'contrast(0.82) brightness(1.08)';

/**
 * How the ghost's opacity `ghostStrength` is spent: part drawn over the picture, so the
 * dark edges of the echo show, and part screened on, so its bright edges glow without
 * flattening the main picture. The two parts add up to `ghostStrength`.
 */
const GHOST_OVER_SHARE = 0.45;
const GHOST_SCREEN_SHARE = 0.55;

/** The faint second echo: its shift as a multiple of the first, and its share of the strength. */
const ECHO_SHIFT = 2.1;
const ECHO_SHARE = 0.3;

/** Below this many internal px a shift is invisible, so its draws are skipped. */
const MIN_SHIFT_PX = 0.05;

/** Below this an opacity or strength is invisible, so its draws are skipped. */
const MIN_ALPHA = 0.002;

/**
 * Channel masks for the chroma split. They multiply the video's own colours to separate
 * its red channel from its green and blue; they are never painted as a colour of ours, so
 * they are deliberately not in `ALL_COLOURS` (see `palette.ts`).
 */
const RED_MASK = 'rgb(255, 0, 0)';
const CYAN_MASK = 'rgb(0, 255, 255)';

const BLANKING = cssColour(TV_PALETTE.blanking);
const PHOSPHOR_WASH = cssColour(TV_PALETTE.phosphorWash);

/** What the pipeline draws from: the live video, or a canvas on the try-it page. */
export type PictureSource = HTMLVideoElement | HTMLCanvasElement;

/** The TV_Look quantities the Picture_Canvas draws. The overlays draw the rest. */
export type PictureLook = Pick<
  TvLook,
  | 'colourWash'
  | 'dimming'
  | 'colourBleed'
  | 'ghostOffset'
  | 'ghostStrength'
  | 'blur'
  | 'desaturation'
>;

/** One frame's drawing instructions. */
export interface PictureFrame {
  readonly look: PictureLook;
  /** The roll Schedule's progress, 0..1, or null when the picture is not rolling. */
  readonly rollProgress: number | null;
  /**
   * Tearing strength, 0..1, while not rolling: the renderer sets it for the brief tearing
   * after the static falls away. Ignored during a roll, which always tears at full strength.
   */
  readonly tear: number;
  /**
   * Where tearing without a roll is strongest, as a roll progress 0..1 (0.5 puts it at
   * the middle of the picture). Defaults to 0.5.
   */
  readonly tearCentre?: number;
  /**
   * Internal canvas px per CSS px of the displayed Picture_Canvas, so the calm blur is
   * 4 CSS px × `blur` on screen. Defaults to 1.
   */
  readonly pxPerCssPx?: number;
}

/** Why a frame could not be drawn, so the renderer uses the Frame_Fallback (Requirement 15.5). */
export type PictureFailure = 'no-frame' | 'protected' | 'draw-failed';

/** The result of one `draw`. */
export type PictureResult =
  | { readonly ok: true; readonly width: number; readonly height: number }
  | { readonly ok: false; readonly reason: PictureFailure };

/** The internal size of the Picture_Canvas, in canvas pixels. */
export interface PictureSize {
  readonly width: number;
  readonly height: number;
}

/** A Picture_Canvas pipeline bound to one output canvas. */
export interface PicturePipeline {
  /** The Picture_Canvas this pipeline draws on. */
  readonly canvas: HTMLCanvasElement;
  /** Draws one frame; never throws. */
  draw(source: PictureSource, frame: PictureFrame): PictureResult;
  /** Shrinks every canvas, the Picture_Canvas included, to 0 × 0. Idempotent. */
  dispose(): void;
}

/** A finite whole number of pixels, or 0. */
function wholePx(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) return 0;
  return Math.floor(value);
}

/** A value clamped to 0..max, with non-finite values as 0. */
function clampTo(value: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(max, Math.max(0, value));
}

/**
 * The internal size of the Picture_Canvas for a source of `sourceWidth` × `sourceHeight`.
 *
 * Invariants: pure, deterministic and never throws. For a `'video'` source the width is
 * `min(640, floor(videoWidth))` and the height is `round(width × videoHeight / videoWidth)`,
 * at least 1, so the canvas keeps the video's aspect ratio and is never wider than 640 or
 * than the video itself (Requirement 15.4). A `'canvas'` source keeps its own whole-pixel
 * width and height. Both numbers are whole; a source with a width or height below 1, or
 * not finite, gives 0 × 0, which means no frame can be drawn.
 */
export function pictureCanvasSize(
  sourceWidth: number,
  sourceHeight: number,
  kind: 'video' | 'canvas',
): PictureSize {
  const sw = wholePx(sourceWidth);
  const sh = wholePx(sourceHeight);
  if (sw === 0 || sh === 0) return { width: 0, height: 0 };
  if (kind === 'canvas') return { width: sw, height: sh };
  const width = Math.min(PICTURE_MAX_WIDTH, sw);
  const height = Math.max(1, Math.round((width * sh) / sw));
  return { width, height };
}

function isVideo(source: PictureSource): source is HTMLVideoElement {
  return 'videoWidth' in source;
}

/** Why the source has no drawable frame now, or null when it has one. */
function sourceFailure(source: PictureSource): PictureFailure | null {
  if (!isVideo(source)) return null;
  if (source.mediaKeys !== null && source.mediaKeys !== undefined) return 'protected';
  if (source.readyState < HAVE_CURRENT_DATA) return 'no-frame';
  return null;
}

function sourceSize(source: PictureSource): PictureSize {
  return isVideo(source)
    ? pictureCanvasSize(source.videoWidth, source.videoHeight, 'video')
    : pictureCanvasSize(source.width, source.height, 'canvas');
}

/** A number for a CSS filter function. */
function num(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/** The look with every quantity clamped to 0..TV_MAX, so a bad number draws as clear. */
function cleanLook(look: PictureLook): PictureLook {
  return {
    colourWash: clampTo(look.colourWash, TV_MAX.colourWash),
    dimming: clampTo(look.dimming, TV_MAX.dimming),
    colourBleed: clampTo(look.colourBleed, TV_MAX.colourBleed),
    ghostOffset: clampTo(look.ghostOffset, TV_MAX.ghostOffset),
    ghostStrength: clampTo(look.ghostStrength, TV_MAX.ghostStrength),
    blur: clampTo(look.blur, TV_MAX.blur),
    desaturation: clampTo(look.desaturation, TV_MAX.desaturation),
  };
}

/**
 * The colour wash as a CSS filter: saturation and contrast down with `colourWash`,
 * brightness down with `dimming`, and in Calm_Mode greyscale and, when `withBlur`, blur.
 * 'none' when clear.
 */
function washFilter(look: PictureLook, pxPerCssPx: number, withBlur = true): string {
  const w = look.colourWash;
  const parts: string[] = [];
  if (w > 0) {
    parts.push(`saturate(${num(1 - 0.7 * w)})`, `contrast(${num(1 - 0.15 * w)})`);
  }
  if (look.dimming > 0) parts.push(`brightness(${num(1 - 0.6 * look.dimming)})`);
  if (look.desaturation > 0) parts.push(`grayscale(${num(look.desaturation)})`);
  const blurPx = CALM_BLUR_CSS_PX * look.blur * pxPerCssPx;
  if (withBlur && blurPx > 0.01) parts.push(`blur(${num(blurPx)}px)`);
  return parts.length === 0 ? 'none' : parts.join(' ');
}

/**
 * Draws `src` onto `ctx` through the wash. With the calm blur, the washed picture is put
 * unblurred first and the blurred one drawn over it: a blur fades the picture out towards
 * the canvas edges, and on these opaque canvases that fringe would otherwise turn black.
 */
function drawWashed(
  ctx: CanvasRenderingContext2D,
  src: HTMLCanvasElement,
  look: PictureLook,
  pxPerCssPx: number,
  w: number,
  h: number,
): void {
  const sharp = washFilter(look, pxPerCssPx, false);
  const full = washFilter(look, pxPerCssPx);
  paint(ctx, 'copy', 1, sharp);
  ctx.drawImage(src, 0, 0, w, h);
  if (full === sharp) return;
  paint(ctx, 'source-over', 1, full);
  ctx.drawImage(src, 0, 0, w, h);
}

/** One reusable canvas and its context. */
interface Layer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
}

function layerOf(canvas: HTMLCanvasElement): Layer | null {
  const ctx = canvas.getContext('2d', { alpha: false });
  if (ctx === null) return null;
  return { canvas, ctx };
}

/** Sets the drawing state for the next operation. Every operation sets all three. */
function paint(
  ctx: CanvasRenderingContext2D,
  op: GlobalCompositeOperation,
  alpha = 1,
  filter = 'none',
): void {
  ctx.globalCompositeOperation = op;
  ctx.globalAlpha = alpha;
  if (ctx.filter !== filter) ctx.filter = filter;
}

function fill(ctx: CanvasRenderingContext2D, colour: string, w: number, h: number): void {
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, w, h);
}

/** Puts a context back to plain drawing, after a frame or a failed one. */
function resetState(ctx: CanvasRenderingContext2D): void {
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.filter = 'none';
}

/** One `drawImage` with a source and a destination rectangle, in canvas pixels. */
export interface DrawRect {
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
  readonly dx: number;
  readonly dy: number;
  readonly dw: number;
  readonly dh: number;
}

/**
 * The draws that put rows `y0` to `y0 + bandHeight` of a W × H picture back shifted
 * sideways by `shift` px: the shifted copy, and the strip it leaves along the near edge
 * filled from the edge-extended source (its first column for a shift right, its last for
 * a shift left, stretched across the strip).
 */
export interface ShiftPlan {
  /** The shifted copy, or null when the shift is the whole width or the band is empty. */
  readonly shifted: DrawRect | null;
  /** The edge strip, or null when there is no shift or the band is empty. */
  readonly strip: DrawRect | null;
}

/**
 * How to draw a band of a W × H picture shifted sideways by `shift` px with clean edges
 * (design: picture pipeline step 7, Requirement 3.10).
 *
 * Invariants: pure and never throws. `w` and `h` count only as whole numbers of at least 1
 * (otherwise both draws are null); the band is clamped to rows 0..h; a non-finite shift is
 * 0 and the shift is clamped to −w..w. Every source and destination rectangle lies inside
 * `0, 0, W, H` and every destination row range is the band itself, so nothing is drawn
 * above, below or beside the picture and no vertical offset is used. The destinations of
 * `shifted` and `strip` meet exactly at the shifted edge and together cover the band's
 * full width `0..W`, so no column of the band is left without the shifted copy's colour
 * (no red-free strip after the chroma shift); with `lighter` their anti-aliased edge
 * coverages add up to exactly one. Each copy is 1:1, never scaled, except the strip,
 * which stretches one source column across `|shift|` px.
 */
export function shiftPlan(shift: number, w: number, h: number, y0 = 0, bandHeight = h): ShiftPlan {
  const width = wholePx(w);
  const height = wholePx(h);
  if (width === 0 || height === 0) return { shifted: null, strip: null };
  const top = clampTo(y0, height);
  const bh = Math.min(clampTo(bandHeight, height), height - top);
  if (!(bh > 0)) return { shifted: null, strip: null };
  const s =
    typeof shift === 'number' && Number.isFinite(shift)
      ? Math.min(width, Math.max(-width, shift))
      : 0;
  const a = Math.abs(s);
  const rect = (sx: number, sw: number, dx: number, dw: number): DrawRect => ({
    sx,
    sy: top,
    sw,
    sh: bh,
    dx,
    dy: top,
    dw,
    dh: bh,
  });
  const kept = width - a;
  if (a === 0) return { shifted: rect(0, width, 0, width), strip: null };
  if (s > 0) {
    return {
      shifted: kept > 0 ? rect(0, kept, a, kept) : null,
      strip: rect(0, 1, 0, a),
    };
  }
  return {
    shifted: kept > 0 ? rect(a, kept, 0, kept) : null,
    strip: rect(width - 1, 1, kept, a),
  };
}

/** Draws a ShiftPlan of `src` onto `ctx` in the current drawing state. */
function drawPlan(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, plan: ShiftPlan): void {
  for (const r of [plan.shifted, plan.strip]) {
    if (r === null) continue;
    ctx.drawImage(src, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
  }
}

function resize(canvas: HTMLCanvasElement, width: number, height: number): void {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

/**
 * Draws `src` in horizontal bands shifted by `geometry.bandOffsets × W × strength`, each
 * through `shiftPlan`, so the end a band's shift leaves is filled from that band's own
 * edge column instead of a bar of another colour. The shifts are whole pixels, so the two
 * draws of a band meet on a pixel boundary with no blended seam.
 */
function drawTorn(
  dst: Layer,
  src: HTMLCanvasElement,
  geometry: RollGeometry,
  strength: number,
  w: number,
  h: number,
): void {
  const ctx = dst.ctx;
  paint(ctx, 'source-over');
  fill(ctx, BLANKING, w, h);
  const bands = geometry.bandOffsets.length;
  for (let i = 0; i < bands; i += 1) {
    const y0 = Math.round((i * h) / bands);
    const y1 = Math.round(((i + 1) * h) / bands);
    const bh = y1 - y0;
    if (bh <= 0) continue;
    const dx = Math.round((geometry.bandOffsets[i] ?? 0) * w * strength);
    drawPlan(ctx, src, shiftPlan(dx, w, h, y0, bh));
  }
}

/**
 * Makes a Picture_Canvas pipeline that draws on `canvas`, with its scratch canvases made
 * once from `doc` and reused on every frame.
 *
 * Invariants:
 * - `draw` never throws. It returns `{ ok: false, reason }` and leaves the Picture_Canvas
 *   as it was or partly drawn when: the source is a video with `mediaKeys` set
 *   (`'protected'`), a video with `readyState` below HAVE_CURRENT_DATA or a source whose
 *   size gives 0 × 0 (`'no-frame'`), or a context is missing or any drawing call throws
 *   (`'draw-failed'`). The renderer then hides the Picture_Canvas for the Frame_Fallback
 *   (Requirement 15.5). Otherwise it returns `{ ok: true }` with the internal size.
 * - The Picture_Canvas and every scratch canvas are sized by `pictureCanvasSize`, so the
 *   internal width is at most 640 and at most the video's width (Requirement 15.4); they
 *   are resized only when that size changes, and no canvas is made after construction.
 * - Only `drawImage`, `fillRect` and the `globalAlpha`, `globalCompositeOperation`,
 *   `filter`, `fillStyle` and smoothing state are used; pixels are never read back, and
 *   the source is never played, paused, seeked, muted or changed.
 * - Every quantity of `frame.look` is clamped to 0..TV_MAX; a clear look with no roll and
 *   no tear draws the source unchanged at the internal size.
 * - The colours painted are TV_PALETTE.blanking (blanking bar, the plate under the torn
 *   bands, black lift) and TV_PALETTE.phosphorWash (warm multiply); the red and cyan masks
 *   only multiply the video's own colours.
 * - With `rollProgress` p, the frame is drawn at `rollGeometry(p, H).offset` and again one
 *   picture height plus the bar above it, with the bar between, and torn at full strength;
 *   only the bar's rows are not picture, so the roll moves the picture without strobing it
 *   (Requirement 7.7). Without a roll, `tear` above 0 tears the still frame at that
 *   strength, strongest around `tearCentre`.
 * - The ghost appears only while `ghostStrength` and `ghostOffset` are above 0; its total
 *   opacity is `ghostStrength` and it is shifted right by `ghostOffset × W` (3.8).
 * - Every sideways shift is drawn through `shiftPlan`: inside `0, 0, W, H`, with no
 *   vertical offset outside the roll, and with the strip it leaves filled from the
 *   edge-extended source, so every column has all three channels (3.10).
 * - The calm `blur` (4 CSS px × `blur`, through `pxPerCssPx`), `desaturation` and
 *   `dimming` are part of the wash filter; the blurred picture is drawn over an unblurred
 *   washed copy, so the canvas edges never darken (Requirement 5).
 * - The drawing state of every context is reset to source-over, alpha 1 and no filter at
 *   the end of each `draw`, failed or not.
 * - After `dispose`, every canvas is 0 × 0 and `draw` returns `'draw-failed'`.
 */
export function createPicturePipeline(doc: Document, canvas: HTMLCanvasElement): PicturePipeline {
  const out = layerOf(canvas);
  const scratch = (): Layer | null => layerOf(doc.createElement('canvas'));
  const clean = scratch();
  const rolled = scratch();
  const torn = scratch();
  const washed = scratch();
  const red = scratch();
  const ghost = scratch();
  const all = [out, clean, rolled, torn, washed, red, ghost];
  const layers: Layer[] | null = all.every((l): l is Layer => l !== null) ? all : null;
  let disposed = false;

  const render = (source: PictureSource, frame: PictureFrame, w: number, h: number): void => {
    if (
      out === null ||
      clean === null ||
      rolled === null ||
      torn === null ||
      washed === null ||
      red === null ||
      ghost === null
    ) {
      throw new Error('no context');
    }
    for (const l of [out, clean, rolled, torn, washed, red, ghost]) {
      resize(l.canvas, w, h);
      l.ctx.imageSmoothingEnabled = true;
      l.ctx.imageSmoothingQuality = 'low';
    }
    const look = cleanLook(frame.look);
    const ratio = frame.pxPerCssPx;
    const pxPerCss =
      typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0 ? Math.min(4, ratio) : 1;

    // 1. Source into the clean frame, softened sideways in proportion to the bleed.
    const softWidth = Math.max(1, Math.round(w * (1 - SOFT_SHARE * look.colourBleed)));
    if (softWidth < w) {
      paint(washed.ctx, 'copy');
      washed.ctx.drawImage(source, 0, 0, softWidth, h);
      paint(clean.ctx, 'copy');
      clean.ctx.drawImage(washed.canvas, 0, 0, softWidth, h, 0, 0, w, h);
    } else {
      paint(clean.ctx, 'copy');
      clean.ctx.drawImage(source, 0, 0, w, h);
    }

    // 2. Roll and tearing.
    let picture = clean.canvas;
    let tearStrength = clampTo(frame.tear, 1);
    let geometry: RollGeometry | null = null;
    if (frame.rollProgress !== null) {
      geometry = rollGeometry(frame.rollProgress, h);
      tearStrength = 1;
      const ctx = rolled.ctx;
      paint(ctx, 'source-over');
      fill(ctx, BLANKING, w, h);
      ctx.drawImage(clean.canvas, 0, geometry.offset, w, h);
      ctx.drawImage(clean.canvas, 0, geometry.offset - h - geometry.barHeight, w, h);
      picture = rolled.canvas;
    } else if (tearStrength > 0) {
      geometry = rollGeometry(clampTo(frame.tearCentre ?? 0.5, 1), h);
    }
    if (geometry !== null && tearStrength > 0) {
      drawTorn(torn, picture, geometry, tearStrength, w, h);
      picture = torn.canvas;
    }

    // 3. Colour wash and chroma bleed onto the Picture_Canvas.
    const wash = washFilter(look, pxPerCss);
    const bleedPx = look.colourBleed * BLEED_SHARE * w;
    if (bleedPx >= MIN_SHIFT_PX) {
      drawWashed(washed.ctx, picture, look, pxPerCss, w, h);
      paint(red.ctx, 'copy');
      red.ctx.drawImage(washed.canvas, 0, 0);
      paint(red.ctx, 'multiply');
      fill(red.ctx, RED_MASK, w, h);
      paint(out.ctx, 'copy');
      out.ctx.drawImage(washed.canvas, 0, 0);
      paint(out.ctx, 'multiply');
      fill(out.ctx, CYAN_MASK, w, h);
      paint(out.ctx, 'lighter');
      // Shifted right, with the strip it leaves at the left edge-extended from the red
      // copy's first column, so no column is left with only the cyan copy (3.10).
      drawPlan(out.ctx, red.canvas, shiftPlan(bleedPx, w, h));
    } else {
      drawWashed(out.ctx, picture, look, pxPerCss, w, h);
    }

    // 4. Ghost: the multipath echo, softer and flatter, with a fainter second echo. Its own
    //    blur is drawn over an unblurred copy so its edges never fade towards black, and
    //    each echo fills the strip its shift leaves from its first column (3.10).
    const ghostPx = look.ghostOffset * w;
    const strength = look.ghostStrength;
    if (strength >= MIN_ALPHA && ghostPx >= MIN_SHIFT_PX) {
      const withWash = (f: string): string => (wash === 'none' ? f : `${wash} ${f}`);
      paint(ghost.ctx, 'copy', 1, withWash(GHOST_TONE));
      ghost.ctx.drawImage(picture, 0, 0, w, h);
      paint(ghost.ctx, 'source-over', 1, withWash(`${GHOST_BLUR} ${GHOST_TONE}`));
      ghost.ctx.drawImage(picture, 0, 0, w, h);
      const near = shiftPlan(ghostPx, w, h);
      paint(out.ctx, 'source-over', GHOST_OVER_SHARE * strength);
      drawPlan(out.ctx, ghost.canvas, near);
      paint(out.ctx, 'screen', GHOST_SCREEN_SHARE * strength);
      drawPlan(out.ctx, ghost.canvas, near);
      paint(out.ctx, 'screen', ECHO_SHARE * strength);
      drawPlan(out.ctx, ghost.canvas, shiftPlan(ghostPx * ECHO_SHIFT, w, h));
    }

    // 5. Warm, slightly green phosphor whites, and slightly lifted blacks.
    if (look.colourWash >= MIN_ALPHA) {
      paint(out.ctx, 'multiply', look.colourWash);
      fill(out.ctx, PHOSPHOR_WASH, w, h);
      paint(out.ctx, 'screen', look.colourWash);
      fill(out.ctx, BLANKING, w, h);
    }
  };

  const resetAll = (): void => {
    if (layers === null) return;
    for (const l of layers) {
      try {
        resetState(l.ctx);
      } catch {
        // Swallowed: a failed frame is reported through the result, never thrown.
      }
    }
  };

  return {
    canvas,
    draw(source, frame) {
      if (disposed || layers === null) return { ok: false, reason: 'draw-failed' };
      try {
        const failure = sourceFailure(source);
        if (failure !== null) return { ok: false, reason: failure };
        const size = sourceSize(source);
        if (size.width === 0 || size.height === 0) return { ok: false, reason: 'no-frame' };
        render(source, frame, size.width, size.height);
        return { ok: true, width: size.width, height: size.height };
      } catch {
        return { ok: false, reason: 'draw-failed' };
      } finally {
        resetAll();
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const l of all) {
        if (l === null) continue;
        try {
          resize(l.canvas, 0, 0);
        } catch {
          // Swallowed: tearing down must finish quietly.
        }
      }
    },
  };
}
