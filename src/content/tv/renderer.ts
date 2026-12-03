/**
 * The TV_Renderer: the analog TV losing its signal, drawn inside the YouTube player (or
 * over any `<video>` or `<canvas>` on the try-it page).
 *
 * One Shadow_Host is inserted right after the player's `.html5-video-container` (or
 * appended to the mount), `position: absolute; inset: 0`, at the z-index the caller passes
 * in, so it sits above the video and below the Player_Controls (Requirement 15.2) and
 * follows the player into fullscreen (15.3). It is attached on the first frame that is not
 * idle and detached again at idle, so stage 0 adds no node at all (12.6).
 *
 * Inside the shadow root, the Screen (the video's content box) holds the layer stack,
 * bottom to top:
 * 1. the Picture_Canvas, drawn by `picture.ts` (colour wash, chroma bleed, ghost, roll);
 *    in the Frame_Fallback it is hidden and the live video shows through instead, under
 * 1a. the wash, a `backdrop-filter` layer that washes, warms and dims the live video, and
 * 1b. the edge bleed, two narrow `backdrop-filter` strips that smear colour at the edges;
 * 1c. the Sign_Off slate and 1d. the Test_Card, opaque full-Screen canvases drawn once per
 *    size in device pixels, each faded by its own Flash_Guard (see `stepSignOff`). They sit
 *    under the static, so the slate can come up unseen beneath full static, and under the
 *    scanlines and glass, so the card looks shown on the tube rather than pasted on;
 * 2. the static backing, a flat #676767 plate at the static guard's opacity;
 * 3. the snow, the Noise_Canvas in its `light` form at `max(0.7 × snow, 0.9 × static)`,
 *    or in Calm_Mode the fixed grain texture at `max(0.35 × grain, 0.9 × static)`;
 * 4. the scanlines, dark rows with a faint phosphor tint, snapped to device pixels;
 * 5. the curved glass, a radial vignette and a faint diagonal sheen at `vignette`;
 * 6. the tube corners, a dark mask with a radius of 6 % × `vignette` of the shorter side,
 *    placed over the whole Screen (`cornerMaskBox`), above every other layer.
 *
 * Calm_Mode (Requirement 5) is read from each frame's `FrameInput.calm`, so a change of
 * the Calm_Flag shows on the next frame. `tvLook` then gives 0 for every Animated_Quantity
 * and the calm `blur`, `desaturation`, `dimming` and `grain`, which grow stage by stage:
 * the picture filter (or the wash, in the Frame_Fallback and the Viewport_Screen) softens,
 * greys and dims the picture, and the Noise_Canvas holds one fixed grain texture instead
 * of snow. Nothing moves: no snow, roll, tearing, ghost, figure, rod wobble or Sign_Off,
 * and the Test_Card fades in over 1000 ms. Scanlines, glass and corners stay as they are.
 * Every Full_Frame_Element change the Calm_Flag causes (the static falling, a roll ending,
 * the slate giving way to the card) still goes through that element's Flash_Guard, and the
 * card's fade stays continuous when its length changes (`stepFade`).
 *
 * Backdrop layers: no ancestor of the wash or the edge bleed (the Screen, the wrapper, the
 * Shadow_Host) carries `opacity` below 1, `filter`, `mask` or `mix-blend-mode`, and no
 * layer in the stack uses a blend mode, so their backdrop reaches down to the page's
 * video. Their fades are `opacity` on the backdrop layers themselves.
 *
 * Every frame first reads every box it needs, then decides (pure: `tvLook`, the Schedules
 * through their Flash_Guards), then writes, and writes a style only when its value
 * changed. Nothing here plays, pauses, seeks, mutes or changes the volume or rate of the
 * video, logs, makes a request, or touches a Host_DOM node other than our own host.
 *
 * The Antenna_Control (`antenna-control.ts`) is a `TvPart` whose button sits on the shadow
 * root beside the `aria-hidden` wrapper, so it is the one injected element that takes
 * pointer events and focus. Each frame it is placed by `antennaPlacement` (`placeAntenna`
 * on the Screen, clear of `options.avoid()`), hidden on a frame with no placement or with
 * `showControl` false, and it reports each use through `options.onUse(event.timeStamp)`.
 * The frame time is the `requestAnimationFrame` timestamp (`browserRenderEnv`), which is
 * on the same performance time line as `event.timeStamp`, so uses and frames share a
 * clock. The Hiss (`hiss.ts`) is a `TvPart` with no node, built only for an
 * `HTMLVideoElement` Picture_Source.
 *
 * The Viewport_Screen (no Picture_Source: the YouTube home feed, search and the like) uses
 * a `position: fixed` Shadow_Host appended to the mount (`document.documentElement`) at the
 * caller's z-index (2000 on YouTube, below the masthead). Each frame the host is fitted to
 * `options.screen()`, snapped inwards to device pixels (`fitViewportScreen`), so no layer
 * reaches the masthead or side guide, and the Screen fills the host. It draws the
 * Frame_Fallback's stack over the live page (wash, edge bleed, Sign_Off and Test_Card,
 * static, snow, scanlines, glass, tube corners) with no Picture_Canvas and no Hiss; every
 * layer takes no pointer events, so the page stays fully usable.
 */

import { textBitmap } from '../shared/bitmap-font';
import { cssColour } from '../shared/colour';
import {
  createDisposer,
  createEl,
  createErrorGuard,
  createShadowHost,
  startFrameLoop,
  type ShadowHost,
} from '../shared/dom';
import {
  FADE_MS,
  fadeOpacity,
  guardStep,
  startGuard,
  type FlashGuard,
} from '../shared/flash-guard';
import { containRect, noNegZeroBox, viewportScreenBox, type Box } from '../shared/layout';
import {
  NOISE_CANVAS_CSS,
  createNoiseLayer,
  noiseCanvasSize,
  type CanvasSize,
  type NoiseLayer,
} from '../shared/noise-layer';
import { TV_PALETTE } from '../shared/palette';
import type { FrameInput, RendererHandle, TvRendererOptions } from '../shared/renderer-types';
import { ROLL_MS, dutySchedule, figureSchedule, rollSchedule, unit } from '../shared/schedule';
import {
  ANTENNA_CSS,
  antennaPlacement,
  createAntennaControl,
  type AntennaControl,
  type Origin,
} from './antenna-control';
import { createHiss, type Hiss } from './hiss';
import { tvLook, type TvLook } from './look';
import {
  createPicturePipeline,
  pictureCanvasSize,
  type PicturePipeline,
  type PictureSource,
} from './picture';
import { SIGN_OFF_SLATE_MS, signOffAt, signOffSlateLayout, type SignOffPhase } from './sign-off';
import {
  testCardLayout,
  type ArcShape,
  type CardLayout,
  type CardShape,
  type CircleShape,
  type LineShape,
  type RectShape,
  type TextRun,
} from './test-card';

/** The Shadow_Host's element name. */
export const TV_HOST_TAG = 'bad-reception-tv';

/** The static Schedule's base period, in ms (design: Schedules, dutySchedule). */
export const STATIC_BASE_PERIOD_MS = 2000;

/** How long the picture tears after the static falls away, in ms. */
export const TEAR_AFTER_STATIC_MS = 300;

/**
 * The snow layer's drawn opacity per unit of `snow`: 0.455 at signal 30 (`snow` 0.65), so
 * stage 3 reads as heavy snow, and at most 0.63 at signal 0 (`snow` 0.9), below
 * STATIC_SNOW_OPACITY.
 */
export const SNOW_OPACITY_SHARE = 0.7;

/**
 * The calm grain texture's drawn opacity per unit of `grain` (design: TV_Look). At the
 * calm maximum, 0.7, that is 0.245, below the 0.63 the snow reaches, so the grain is a
 * lower-contrast version of the same noise and never moves.
 */
export const GRAIN_OPACITY_SHARE = 0.35;

/**
 * How long, in ms, the Screen's Noise_Canvas size must stay the same before the calm grain
 * is redrawn at it. While a resize or fullscreen change is in progress the old grain is
 * stretched by CSS, so the texture is redrawn at most once per settled size, never per
 * frame during a drag.
 */
export const GRAIN_RESIZE_SETTLE_MS = 500;

/**
 * The snow layer's opacity with the static fully up.
 *
 * The snow is white at alpha `g` (the Noise_Canvas `light` form), so at opacity `a` over a
 * backdrop `B` (sRGB code / 255) a noise grey `g` shows as `B + a × g × (1 − B)`, the same
 * as screen blending. With g from 56/255 = 0.2196 to 150/255 = 0.5882 and the
 * Relative_Luminance L(c) = ((c + 0.055) / 1.055)^2.4:
 * - full static, over the #676767 backing (B = 0.4039): at a = 1 the greys are 0.5348 and
 *   0.7545, L 0.2477 to 0.5296, a range of 0.282, too close to the 0.3 cap; at a = 0.9
 *   they are 0.5217 and 0.7195, L 0.2347 to 0.4762, a range of 0.2415;
 * - while the static fades, the backing is part-transparent and B can be any mix of
 *   picture and grey; over a flat B the range at a = 0.9 peaks near B = 0.25 to 0.35 at
 *   about 0.246 (B = 0.25: L 0.1316 to 0.3762), and is lower for smaller `a`;
 * - snow without static is at most 0.7 × 0.9 = 0.63 opacity (signal 0); over a flat B
 *   that range peaks near B = 0.4 to 0.45 at about 0.147 (B = 0.4: greys 0.483 and
 *   0.6224, L 0.1987 to 0.3453), and at 0.455 (signal 30) it is about 0.1.
 * The same arithmetic holds in frame mode (over the Picture_Canvas) and in the
 * Frame_Fallback (over the live video), because the snow is composited the same way over
 * whatever is below it. So the on-screen noise range stays at or under about 0.25.
 */
export const STATIC_SNOW_OPACITY = 0.9;

/** The scanlines' dark-line opacity and phosphor-tint opacity at `scanlines` 1. */
export const SCANLINE_DARK_ALPHA = 0.35;
export const SCANLINE_TINT_ALPHA = 0.04;

/** Above this Screen width, in CSS px, the scanlines are 2 px every 4 instead of 1 every 3. */
export const SCANLINE_WIDE_PX = 1440;

/** The tube corners' radius at `vignette` 1, as a share of the Screen's shorter side. */
export const CORNER_SHARE = 0.06;

/** Each Frame_Fallback edge-bleed strip's width at `colourBleed` 1, as a share of the width. */
export const EDGE_BLEED_SHARE = 0.03;

/** The edge-bleed strips' backdrop filter: a short smear with the colour pushed up. */
export const EDGE_BLEED_FILTER = 'blur(2px) saturate(1.6)';

/**
 * The Frame_Fallback's warm phosphor tint at `colourWash` 1, as a `sepia` amount. It
 * stands in for the Picture_Canvas's multiply fill towards #F2F5DC.
 */
export const FALLBACK_SEPIA_SHARE = 0.25;

/** The calm blur at `blur` 1, in CSS px (see `tvLook`). */
const CALM_BLUR_CSS_PX = 4;

/** Below this an opacity is invisible, so the layer is hidden instead of drawn. */
const MIN_OPACITY = 0.002;

/** The largest device pixel ratio used for snapping, so a broken value cannot blow up sizes. */
const MAX_DPR = 8;

/** The vignette: transparent out to 55 % of the way to the corners, then black at 0.65. */
const VIGNETTE_CLEAR_STOP = 55;
const VIGNETTE_CORNER_ALPHA = 0.65;

/** The diagonal sheen across the top-left third: white at 0.035, fading out. */
const SHEEN_ALPHA = 0.035;

/** The soft inner shadow along the tube edge, at `vignette` 1. */
const CORNER_INNER_ALPHA = 0.45;

/** A seed salt for where the post-static tearing is strongest. */
const TEAR_CENTRE_SALT = 7;

/** The longest side, in canvas pixels, of a Sign_Off slate or Test_Card canvas. */
export const MAX_CARD_CANVAS_PX = 3840;

/**
 * The snow layer's opacity cap over a fully shown slate or Test_Card, so only a faint
 * snow sits on the card. In the `light` form that adds at most 0.1 × 150 / 255 ≈ 0.06
 * of white.
 */
export const CARD_SNOW_OPACITY = 0.1;

/** How long the Test_Card fades in Calm_Mode, in ms (Requirement 5.9). */
export const CALM_TEST_CARD_FADE_MS = 1000;

// Class names of the layers inside the shadow root.
const SCREEN = 'br-screen';
const LAYER = 'br-layer';
const PICTURE = 'br-picture';
const BACKING = 'br-backing';
const WASH = 'br-wash';
const BLEED = 'br-bleed';
const BLEED_LEFT = 'br-bleed-left';
const BLEED_RIGHT = 'br-bleed-right';
const SNOW = 'br-snow';
const SCANLINES = 'br-scanlines';
const GLASS = 'br-glass';
const VIGNETTE = 'br-vignette';
const SHEEN = 'br-sheen';
const CORNERS = 'br-corners';
const CARD = 'br-card';
const SLATE = 'br-slate';
const TEST_CARD = 'br-test-card';

const BLACK = TV_PALETTE.vignetteBlack;
const SHEEN_WHITE = TV_PALETTE.sheenWhite;

/** The renderer's rules. Every colour comes from TV_PALETTE. */
const TV_CSS = [
  `.${SCREEN} { position: absolute; left: 0; top: 0; width: 0; height: 0; overflow: hidden; ` +
    'contain: layout paint style; pointer-events: none; }',
  `.${LAYER} { position: absolute; inset: 0; pointer-events: none; }`,
  `.${PICTURE} { position: absolute; inset: 0; width: 100%; height: 100%; display: block; ` +
    'image-rendering: auto; pointer-events: none; }',
  `.${BACKING} { background-color: ${cssColour(TV_PALETTE.staticBacking)}; }`,
  // The backdrop layers sample the live video under the host; see the file comment.
  `.${BLEED} { right: auto; width: 0; backdrop-filter: ${EDGE_BLEED_FILTER}; }`,
  `.${BLEED_RIGHT} { left: auto; right: 0; }`,
  `.${VIGNETTE} { background-image: radial-gradient(ellipse farthest-corner at 50% 50%, ` +
    `${cssColour(BLACK, 0)} ${VIGNETTE_CLEAR_STOP}%, ` +
    `${cssColour(BLACK, VIGNETTE_CORNER_ALPHA)} 100%); }`,
  `.${SHEEN} { background-image: linear-gradient(135deg, ` +
    `${cssColour(SHEEN_WHITE, SHEEN_ALPHA)} 0%, ` +
    `${cssColour(SHEEN_WHITE, SHEEN_ALPHA * 0.55)} 18%, ` +
    `${cssColour(SHEEN_WHITE, 0)} 34%); }`,
  // The slate and card canvases are drawn in device pixels (or a whole fraction of them),
  // so `pixelated` keeps every grating line and font pixel hard-edged.
  `.${CARD} { position: absolute; inset: 0; width: 100%; height: 100%; display: block; ` +
    'image-rendering: pixelated; pointer-events: none; }',
  NOISE_CANVAS_CSS,
  ANTENNA_CSS,
].join('\n');

// ---------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------

/** A value clamped to 0..1, with non-finite values as 0. */
function clamp01(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * A device pixel ratio fit for snapping.
 *
 * Invariants: pure and never throws; a finite value above 0 is clamped to 0.5..8;
 * anything else gives 1.
 */
export function sanitiseDpr(dpr: number | undefined): number {
  if (typeof dpr !== 'number' || !Number.isFinite(dpr) || dpr <= 0) return 1;
  return Math.min(MAX_DPR, Math.max(0.5, dpr));
}

/**
 * A box with its edges moved to the nearest device pixel.
 *
 * Invariants: pure and never throws; `dpr` is sanitised with `sanitiseDpr`; each of the
 * four edges moves by at most half a device pixel, so `left × dpr`, `top × dpr`,
 * `(left + width) × dpr` and `(top + height) × dpr` are whole numbers up to float
 * rounding; width and height are never negative; a box with a non-finite field gives an
 * empty box at 0, 0.
 */
export function snapBox(box: Box, dpr: number): Box {
  const d = sanitiseDpr(dpr);
  const fields = [box.left, box.top, box.width, box.height];
  if (!fields.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  const snap = (v: number): number => Math.round(v * d) / d;
  const left = snap(box.left);
  const top = snap(box.top);
  const right = snap(box.left + Math.max(0, box.width));
  const bottom = snap(box.top + Math.max(0, box.height));
  return noNegZeroBox({
    left,
    top,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  });
}

/** The scanline rhythm, in CSS px, already snapped to whole device pixels. */
export interface ScanlinePattern {
  /** Height of each dark line. */
  readonly lineCssPx: number;
  /** Distance from one dark line to the next. */
  readonly periodCssPx: number;
}

/**
 * The scanline rhythm for a Screen `screenWidth` CSS px wide on a display of `dpr`.
 *
 * Invariants: pure and never throws. The nominal rhythm is a 1 px line every 3 px, or a
 * 2 px line every 4 px when the Screen is wider than SCANLINE_WIDE_PX (fullscreen on a big
 * display). Both lengths are then rounded to whole device pixels (the line at least 1
 * device px, the period at least one device px longer than the line), so every line
 * covers the same device rows and the pattern cannot moiré. At `dpr` 1 the result is
 * exactly the nominal rhythm.
 */
export function scanlinePattern(screenWidth: number, dpr: number): ScanlinePattern {
  const d = sanitiseDpr(dpr);
  const wide = typeof screenWidth === 'number' && screenWidth > SCANLINE_WIDE_PX;
  const line = wide ? 2 : 1;
  const period = wide ? 4 : 3;
  const lineDev = Math.max(1, Math.round(line * d));
  const periodDev = Math.max(lineDev + 1, Math.round(period * d));
  return { lineCssPx: lineDev / d, periodCssPx: periodDev / d };
}

/** A CSS length in px with at most 4 decimals. */
function cssPx(value: number): string {
  return `${Math.round(value * 10000) / 10000}px`;
}

/**
 * The scanlines' `background-image` for a rhythm: dark lines of TV_PALETTE.vignetteBlack
 * at SCANLINE_DARK_ALPHA with the lit rows between tinted TV_PALETTE.phosphorWhite at
 * SCANLINE_TINT_ALPHA. The layer's own opacity (`scanlines`) scales both.
 *
 * Invariants: pure and never throws; hard stops only, so the lines stay crisp; the string
 * depends only on the pattern, so it changes only when the rhythm does.
 */
export function scanlineImage(pattern: ScanlinePattern): string {
  const dark = cssColour(BLACK, SCANLINE_DARK_ALPHA);
  const lit = cssColour(TV_PALETTE.phosphorWhite, SCANLINE_TINT_ALPHA);
  const line = cssPx(pattern.lineCssPx);
  const period = cssPx(pattern.periodCssPx);
  return (
    `repeating-linear-gradient(to bottom, ${dark} 0px, ${dark} ${line}, ` +
    `${lit} ${line}, ${lit} ${period})`
  );
}

/**
 * The tube corners' radius in CSS px: CORNER_SHARE × `vignette` of the Screen's shorter
 * side, rounded to whole device pixels.
 *
 * Invariants: pure and never throws; 0 when `vignette` is 0 or the Screen is empty;
 * never negative; never more than 6 % of the shorter side plus half a device pixel;
 * non-finite inputs count as 0.
 */
export function cornerRadiusPx(
  vignette: number,
  width: number,
  height: number,
  dpr: number,
): number {
  const d = sanitiseDpr(dpr);
  const w = Number.isFinite(width) ? Math.max(0, width) : 0;
  const h = Number.isFinite(height) ? Math.max(0, height) : 0;
  const r = CORNER_SHARE * clamp01(vignette) * Math.min(w, h);
  return Math.round(r * d) / d;
}

/** The opacities of the overlay layers at one frame. */
export interface LayerOpacities {
  readonly backing: number;
  readonly snow: number;
  readonly scanlines: number;
  readonly glass: number;
}

/**
 * The overlay opacities for a look, the static's faded opacity and how far a Sign_Off
 * slate or Test_Card covers the Screen.
 *
 * Invariants: pure and never throws; every value is in 0..1; the backing is
 * `staticOpacity`; `snow` is the Noise_Canvas layer's opacity. Its texture part is
 * `t = max(0.7 × snow, 0.35 × grain)` (SNOW_OPACITY_SHARE, GRAIN_OPACITY_SHARE; `tvLook` keeps `snow` 0 in
 * Calm_Mode and `grain` 0 outside it, so this is the snow or the calm grain); the layer is
 * `max(t, 0.9 × staticOpacity)` (see STATIC_SNOW_OPACITY) with `cardCover` 0, so with the
 * static fully up the noise covers the Screen at 0.9 and fades with the static's guard
 * however the texture changes; as `cardCover` (clamped to 0..1, non-finite as 0) rises
 * to 1 the `t` part moves linearly down to `min(t, CARD_SNOW_OPACITY)`, so over a fully
 * shown card the noise is faint, and it is never higher than with no cover; the
 * scanlines are `scanlines` and the glass `vignette`. A stage-0 look with the static down
 * gives all zeros.
 */
export function layerOpacities(look: TvLook, staticOpacity: number, cardCover = 0): LayerOpacities {
  const s = clamp01(staticOpacity);
  const c = clamp01(cardCover);
  const snow = Math.max(
    clamp01(SNOW_OPACITY_SHARE * look.snow),
    clamp01(GRAIN_OPACITY_SHARE * look.grain),
  );
  const onCard = Math.min(snow, CARD_SNOW_OPACITY);
  return {
    backing: s,
    snow: Math.max(snow + (onCard - snow) * c, STATIC_SNOW_OPACITY * s),
    scanlines: clamp01(look.scanlines),
    glass: clamp01(look.vignette),
  };
}

/** A number for a CSS filter function, with at most 3 decimals. */
function filterNum(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/**
 * The Frame_Fallback wash's `backdrop-filter`: the Picture_Canvas's colour wash, applied
 * to the live video instead of to drawn frames.
 *
 * Invariants: pure and never throws; every quantity is clamped to 0..1 first (non-finite
 * as 0); the parts appear in this order and only when their quantity is above 0:
 * `saturate(1 − 0.7w) contrast(1 − 0.15w) sepia(0.25w)` for `w = colourWash`,
 * `brightness(1 − 0.6 × dimming)`, `grayscale(desaturation)` and `blur(4 × blur px)`
 * (blur only from 0.01 px); 'none' when every part is absent, so a clear look filters
 * nothing. `ghostStrength`, `ghostOffset`, the roll and the tearing are never part of it
 * (Requirement 15.6). Every factor stays in 0..1 and the blur in 0..4 px.
 */
export function fallbackWashFilter(look: TvLook): string {
  const w = clamp01(look.colourWash);
  const dimming = clamp01(look.dimming);
  const desaturation = clamp01(look.desaturation);
  const blurPx = CALM_BLUR_CSS_PX * clamp01(look.blur);
  const parts: string[] = [];
  if (w > 0) {
    parts.push(
      `saturate(${filterNum(1 - 0.7 * w)})`,
      `contrast(${filterNum(1 - 0.15 * w)})`,
      `sepia(${filterNum(FALLBACK_SEPIA_SHARE * w)})`,
    );
  }
  if (dimming > 0) parts.push(`brightness(${filterNum(1 - 0.6 * dimming)})`);
  if (desaturation > 0) parts.push(`grayscale(${filterNum(desaturation)})`);
  if (blurPx >= 0.01) parts.push(`blur(${filterNum(blurPx)}px)`);
  return parts.length === 0 ? 'none' : parts.join(' ');
}

/**
 * The width of each Frame_Fallback edge-bleed strip in CSS px: EDGE_BLEED_SHARE ×
 * `colourBleed` of the Screen width, rounded to whole device pixels.
 *
 * Invariants: pure and never throws; 0 when `colourBleed` is 0 or the Screen is empty;
 * never negative; never more than 3 % of the width plus half a device pixel; non-finite
 * inputs count as 0.
 */
export function edgeBleedWidthPx(colourBleed: number, screenWidth: number, dpr: number): number {
  const d = sanitiseDpr(dpr);
  const w = Number.isFinite(screenWidth) ? Math.max(0, screenWidth) : 0;
  return Math.round(EDGE_BLEED_SHARE * clamp01(colourBleed) * w * d) / d;
}

/** How far a scaled edge may sit past a whole device pixel and still count as on it. */
const SNAP_TOLERANCE = 1e-6;

/**
 * The Viewport_Screen's fixed Shadow_Host box: `raw` (the `screen()` box, in viewport
 * coordinates) with every edge moved inwards to the nearest whole device pixel.
 *
 * Invariants: pure and never throws; `dpr` is sanitised with `sanitiseDpr`; null when
 * `raw` is null, has a non-finite field, or is empty after snapping; otherwise every edge
 * of the result lies on a whole device pixel and inside `raw` (up to 1e-6 device px of
 * float tolerance), so no layer fitted to it can extend over the masthead or side guide
 * that `raw` excludes (Requirement 16.3); width and height are above 0; no field is −0
 * (`noNegZero`, Requirement 11.7).
 */
export function fitViewportScreen(raw: Box | null, dpr: number): Box | null {
  if (raw === null) return null;
  const fields = [raw.left, raw.top, raw.width, raw.height];
  if (!fields.every((v) => typeof v === 'number' && Number.isFinite(v))) return null;
  const d = sanitiseDpr(dpr);
  const inLow = (v: number): number => Math.ceil(v * d - SNAP_TOLERANCE) / d;
  const inHigh = (v: number): number => Math.floor(v * d + SNAP_TOLERANCE) / d;
  const left = inLow(raw.left);
  const top = inLow(raw.top);
  const right = inHigh(raw.left + Math.max(0, raw.width));
  const bottom = inHigh(raw.top + Math.max(0, raw.height));
  if (!(right > left && bottom > top)) return null;
  return noNegZeroBox({ left, top, width: right - left, height: bottom - top });
}

/**
 * A box with every edge moved outwards to the nearest whole device pixel: the Player_Screen
 * and the tube-corner mask use it so they cover the whole Picture_Box (Requirement 3.11).
 *
 * Invariants: pure and never throws; `dpr` is sanitised with `sanitiseDpr`; the left and
 * top edges move down to a whole device pixel and the right and bottom edges up to one,
 * each by less than one device pixel (an edge within 1e-6 device px of a whole pixel
 * stays on it), so the result contains `box` and its four edges times `dpr` are whole up
 * to float rounding; width and height are never negative; a box with a non-finite field
 * gives an empty box at 0, 0; no field is −0.
 */
export function snapBoxOut(box: Box, dpr: number): Box {
  const fields = [box.left, box.top, box.width, box.height];
  if (!fields.every((v) => typeof v === 'number' && Number.isFinite(v))) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }
  const d = sanitiseDpr(dpr);
  const outLow = (v: number): number => Math.floor(v * d + SNAP_TOLERANCE) / d;
  const outHigh = (v: number): number => Math.ceil(v * d - SNAP_TOLERANCE) / d;
  const left = outLow(box.left);
  const top = outLow(box.top);
  const right = Math.max(left, outHigh(box.left + Math.max(0, box.width)));
  const bottom = Math.max(top, outHigh(box.top + Math.max(0, box.height)));
  return noNegZeroBox({ left, top, width: right - left, height: bottom - top });
}

/**
 * The tube-corner mask's box in the Screen's own coordinates, for a Screen of `screen`'s
 * size: the whole Screen, snapped outwards to device pixels.
 *
 * Invariants: pure and never throws; the box contains `0, 0, screen.width, screen.height`
 * (`snapBoxOut`), so the mask reaches every edge of the Screen and nothing outside the
 * rounded corners shows through it; an empty or broken Screen gives an empty box at 0, 0.
 */
export function cornerMaskBox(screen: Box, dpr: number): Box {
  return snapBoxOut({ left: 0, top: 0, width: screen.width, height: screen.height }, dpr);
}

/** The renderer's own time line: the Flash_Guards and the moments they hang off. */
export interface TvTimeline {
  /** The static's Flash_Guard. */
  readonly staticGuard: FlashGuard;
  /** The roll's Flash_Guard; `changedAtMs` of a shown guard is the roll's start. */
  readonly rollGuard: FlashGuard;
  /** When the static last fell away, or null. */
  readonly staticClearedAtMs: number | null;
}

/** What the time line gives one frame. */
export interface TimelineFrame {
  readonly timeline: TvTimeline;
  /** The static's faded opacity, 0..1. */
  readonly staticOpacity: number;
  /** True while the static is shown and fully faded in. */
  readonly staticFull: boolean;
  /** The roll's progress 0..1, or null while not rolling. */
  readonly rollProgress: number | null;
  /** Tearing strength 0..1 outside a roll. */
  readonly tear: number;
  /** Where that tearing is strongest, as a roll progress 0..1. */
  readonly tearCentre: number;
  /** True when the noise should carry the figure this frame. */
  readonly figure: boolean;
}

/**
 * A fresh time line: static and roll hidden, no tearing.
 *
 * Invariants: pure; both guards are `startGuard()`, so the first change goes through at
 * once and is faded from its own time.
 */
export function startTimeline(): TvTimeline {
  return { staticGuard: startGuard(), rollGuard: startGuard(), staticClearedAtMs: null };
}

/**
 * Advances the time line to `nowMs` for a look.
 *
 * Invariants:
 * - pure and never throws; never mutates `prev`; uses only the look, the Seed and the
 *   time, so it reads no clock or storage (Requirement 1.7);
 * - the static wish is `dutySchedule(seed, staticShare, nowMs, 2000)`, or `staticWish`
 *   when that is not null (the Sign_Off forces the static up, then down), passed through
 *   the static Flash_Guard, and `staticOpacity` is that guard's `fadeOpacity` over
 *   FADE_MS, so the static changes at most every 500 ms and always fades over 300 ms
 *   whatever asked for the change (Requirements 6.6, 7.1, 7.2);
 * - a roll starts when `rollSchedule(seed, rollRate, nowMs)` is rolling and the roll guard
 *   lets it; it then runs on its own clock from 0 to 1 over ROLL_MS from the guard's
 *   change time, whatever the rate does meanwhile, so the picture never jumps mid-roll
 *   (Requirement 3.9); it stops at progress 1, or early when `calm` is set (through the
 *   guard, so not within 500 ms of its start);
 * - when the static guard turns the static off, tearing starts at strength 1 and falls
 *   linearly to 0 over TEAR_AFTER_STATIC_MS; it is 0 in Calm_Mode;
 * - `figure` is true only outside Calm_Mode, while the static is fully up and
 *   `figureSchedule(seed, figureRate, nowMs)` is on (Requirement 6.7).
 */
export function stepTimeline(
  prev: TvTimeline,
  look: TvLook,
  seed: number,
  nowMs: number,
  calm: boolean,
  staticWish: boolean | null = null,
): TimelineFrame {
  const wantStatic =
    staticWish ?? dutySchedule(seed, look.staticShare, nowMs, STATIC_BASE_PERIOD_MS);
  const staticGuard = guardStep(prev.staticGuard, wantStatic, nowMs);
  const staticOpacity = clamp01(fadeOpacity(staticGuard, nowMs, FADE_MS));
  const staticFull = staticGuard.shown && staticOpacity >= 1;
  const cleared = prev.staticGuard.shown && !staticGuard.shown ? nowMs : prev.staticClearedAtMs;

  // A running roll finishes on its own clock; a new one starts only when the Schedule says so.
  const startedAt = prev.rollGuard.shown ? prev.rollGuard.changedAtMs : null;
  let wantRoll: boolean;
  if (calm) wantRoll = false;
  else if (startedAt !== null) wantRoll = (nowMs - startedAt) / ROLL_MS < 1;
  else wantRoll = rollSchedule(seed, look.rollRate, nowMs) !== null;
  const rollGuard = guardStep(prev.rollGuard, wantRoll, nowMs);
  const rollStart = rollGuard.changedAtMs;
  const rollProgress =
    rollGuard.shown && rollStart !== null ? clamp01((nowMs - rollStart) / ROLL_MS) : null;

  let tear = 0;
  let tearCentre = 0.5;
  if (!calm && cleared !== null && Number.isFinite(cleared)) {
    const since = nowMs - cleared;
    if (since >= 0 && since < TEAR_AFTER_STATIC_MS) tear = 1 - since / TEAR_AFTER_STATIC_MS;
    tearCentre = 0.25 + 0.5 * unit(seed, Math.floor(cleared), TEAR_CENTRE_SALT);
  }

  const figure = !calm && staticFull && figureSchedule(seed, look.figureRate, nowMs);

  return {
    timeline: { staticGuard, rollGuard, staticClearedAtMs: cleared },
    staticOpacity,
    staticFull,
    rollProgress,
    tear,
    tearCentre,
    figure,
  };
}

/**
 * Whether the Picture_Canvas has anything to change about the source this frame. While it
 * has not, the canvas is hidden and the live picture shows untouched.
 *
 * Invariants: pure and never throws; false for a stage-0 look with no roll and no tear.
 */
export function pictureNeeded(look: TvLook, frame: TimelineFrame): boolean {
  return (
    look.colourBleed > 0 ||
    look.colourWash > 0 ||
    look.dimming > 0 ||
    (look.ghostStrength > 0 && look.ghostOffset > 0) ||
    look.blur > 0 ||
    look.desaturation > 0 ||
    frame.rollProgress !== null ||
    frame.tear > 0
  );
}

/** A slate or Test_Card canvas size: canvas pixels, and device pixels per canvas pixel. */
export interface CardCanvasSize {
  readonly width: number;
  readonly height: number;
  /** Whole device pixels per canvas pixel, 1 unless the Screen is bigger than the cap. */
  readonly scale: number;
}

/**
 * The canvas size for a Sign_Off slate or Test_Card on a Screen of `width` × `height`
 * CSS px on a display of `dpr`.
 *
 * Invariants: pure and never throws; `dpr` is sanitised with `sanitiseDpr`; a size that is
 * not finite or not above 0 gives `{ width: 0, height: 0, scale: 1 }`. Otherwise the
 * device size is `round(side × dpr)` (at least 1) and `scale` is the smallest whole number
 * from 1 that brings the longer device side to at most MAX_CARD_CANVAS_PX; the canvas is
 * the device size divided by `scale` and rounded (at least 1). So the canvas is never
 * longer than MAX_CARD_CANVAS_PX, and with `scale` 1 (every Screen up to 3840 device px)
 * each canvas pixel is exactly one device pixel of the snapped Screen.
 */
export function cardCanvasSize(width: number, height: number, dpr: number): CardCanvasSize {
  const d = sanitiseDpr(dpr);
  const ok = (v: number): boolean => typeof v === 'number' && Number.isFinite(v) && v > 0;
  if (!ok(width) || !ok(height)) return { width: 0, height: 0, scale: 1 };
  const devW = Math.max(1, Math.round(width * d));
  const devH = Math.max(1, Math.round(height * d));
  const scale = Math.max(1, Math.ceil(Math.max(devW, devH) / MAX_CARD_CANVAS_PX));
  return {
    width: Math.max(1, Math.round(devW / scale)),
    height: Math.max(1, Math.round(devH / scale)),
    scale,
  };
}

/**
 * How long the Test_Card fades in and out, in ms.
 *
 * Invariants: pure; FADE_MS (300) normally and CALM_TEST_CARD_FADE_MS (1000) in
 * Calm_Mode, so both are at least 250 ms (Requirements 5.9, 7.2, 17.3). This is the one
 * place the calm fade is set; `stepFade` keeps the card's opacity continuous when the
 * Calm_Flag changes mid-fade.
 */
export function testCardFadeMs(calm: boolean): number {
  return calm ? CALM_TEST_CARD_FADE_MS : FADE_MS;
}

/**
 * A Fade between hidden (0) and shown (1) whose length may change part-way: each segment
 * moves from `fromOpacity` at `fromMs` towards the shown value at 1 / `fadeMs` per ms, so
 * a whole fade from one end to the other takes `fadeMs`.
 */
export interface FadeTrack {
  /** The value the fade is heading to: the Flash_Guard's `shown`. */
  readonly shown: boolean;
  /** The opacity the current segment started from, 0..1. */
  readonly fromOpacity: number;
  /** When the current segment started, or null before the first change. */
  readonly fromMs: number | null;
  /** The current segment's length, in ms. */
  readonly fadeMs: number;
}

/**
 * A fade at rest: fully shown or fully hidden.
 *
 * Invariants: pure; `fromMs` is null, so `fadeTrackOpacity` gives 1 when shown and 0 when
 * hidden at every time, like `fadeOpacity` of a fresh guard.
 */
export function startFade(shown = false, fadeMs = FADE_MS): FadeTrack {
  return { shown, fromOpacity: shown ? 1 : 0, fromMs: null, fadeMs };
}

/**
 * The opacity of a fade at `nowMs`.
 *
 * Invariants: pure and never throws, for any numbers; always in 0..1; with no segment
 * start (`fromMs` null or not finite), or a NaN `nowMs`, it is the shown value (1 or 0);
 * at or before `fromMs` it is `fromOpacity` (clamped to 0..1); it then moves linearly
 * towards the shown value by `elapsed / fadeMs`, reaching it exactly once that covers the
 * distance and staying there; a `fadeMs` that is not a finite number above 0 means no
 * fade. When `fromOpacity` is the opposite of the shown value this is exactly
 * `fadeOpacity` of a guard that changed at `fromMs`.
 */
export function fadeTrackOpacity(track: FadeTrack, nowMs: number): number {
  const target = track.shown ? 1 : 0;
  const at = track.fromMs;
  if (at === null || !Number.isFinite(at)) return target;
  const elapsed = nowMs - at;
  if (Number.isNaN(elapsed)) return target;
  const from = clamp01(track.fromOpacity);
  if (!(Number.isFinite(track.fadeMs) && track.fadeMs > 0)) return elapsed >= 0 ? target : from;
  const moved = Math.max(0, elapsed / track.fadeMs);
  if (moved >= Math.abs(target - from)) return target;
  return target > from ? from + moved : from - moved;
}

/**
 * Moves a fade to `nowMs` for the guard's `shown` and this frame's fade length.
 *
 * Invariants:
 * - pure and never throws; never mutates `prev`;
 * - returns `prev` itself when neither `shown` nor `fadeMs` changed;
 * - when either changed at a finite `nowMs`, a new segment starts at `nowMs` from the
 *   opacity `prev` has at `nowMs`, so the opacity is continuous: a fade whose length
 *   changes mid-fade (the Calm_Flag toggled while the Test_Card fades) carries on from
 *   where it was at the new speed, and a fade that reverses mid-fade turns back from
 *   where it was instead of jumping to the far end;
 * - so between frames the opacity changes by at most `elapsed / fadeMs` for the shortest
 *   `fadeMs` used, and, called with the guard's `shown` on every frame, a new segment
 *   towards a new value starts exactly at the guard's change;
 * - at a non-finite `nowMs` the fade keeps its segment when `shown` is unchanged, and
 *   otherwise is at rest at the new value (as `fadeOpacity` is for a guard with no finite
 *   change time).
 */
export function stepFade(
  prev: FadeTrack,
  shown: boolean,
  nowMs: number,
  fadeMs: number,
): FadeTrack {
  if (shown === prev.shown && fadeMs === prev.fadeMs) return prev;
  if (!Number.isFinite(nowMs)) {
    return shown === prev.shown ? prev : startFade(shown, fadeMs);
  }
  return { shown, fromOpacity: fadeTrackOpacity(prev, nowMs), fromMs: nowMs, fadeMs };
}

/** The calm grain's resize state: the last wanted Noise_Canvas size, and since when. */
export interface GrainSizeTrack {
  readonly width: number;
  readonly height: number;
  /** When the canvas size first differed from this wanted size, or null when it matches. */
  readonly sinceMs: number | null;
}

/** A grain resize state with nothing pending. */
export function startGrainSize(): GrainSizeTrack {
  return { width: 0, height: 0, sinceMs: null };
}

/**
 * Whether the calm grain must be redrawn because the Screen's Noise_Canvas size changed.
 *
 * Invariants: pure and never throws; never mutates `prev`; `redraw` is false while
 * `wanted` is empty or equals `drawn` (the canvas's current size), or `drawn` is empty
 * (the grain sizes itself then); otherwise it is true only once `wanted` has stayed the
 * same for at least GRAIN_RESIZE_SETTLE_MS of finite, non-decreasing frame times, and the
 * pending time restarts whenever `wanted` changes. So a resize drag redraws nothing until
 * the size settles, then exactly once; the grain is never redrawn on a frame where its
 * size did not change.
 */
export function settleGrainSize(
  prev: GrainSizeTrack,
  wanted: CanvasSize,
  drawn: CanvasSize,
  nowMs: number,
): { readonly track: GrainSizeTrack; readonly redraw: boolean } {
  const rest: GrainSizeTrack = { width: wanted.width, height: wanted.height, sinceMs: null };
  const empty = (s: CanvasSize): boolean => !(s.width > 0 && s.height > 0);
  if (empty(wanted) || empty(drawn)) return { track: rest, redraw: false };
  if (wanted.width === drawn.width && wanted.height === drawn.height) {
    return { track: rest, redraw: false };
  }
  const since = prev.sinceMs;
  const same = prev.width === wanted.width && prev.height === wanted.height;
  if (!same || since === null || !Number.isFinite(since) || !Number.isFinite(nowMs)) {
    const sinceMs = Number.isFinite(nowMs) ? nowMs : null;
    return { track: { width: wanted.width, height: wanted.height, sinceMs }, redraw: false };
  }
  const elapsed = nowMs - since;
  if (elapsed >= GRAIN_RESIZE_SETTLE_MS) return { track: rest, redraw: true };
  // A time before the pending start (a reset time base) restarts the wait.
  if (elapsed < 0) return { track: { ...prev, sinceMs: nowMs }, redraw: false };
  return { track: prev, redraw: false };
}

/** The Sign_Off's state between frames. */
export interface SignOffTrack {
  /** Whether the last frame was stage 5; null before the renderer's first frame. */
  readonly wasOffAir: boolean | null;
  /**
   * When this stay in stage 5 began its Sign_Off; −Infinity when it went straight to the
   * Test_Card; null outside stage 5.
   */
  readonly startedAtMs: number | null;
  /** The slate's Flash_Guard. */
  readonly slateGuard: FlashGuard;
  /** The Test_Card's Flash_Guard. */
  readonly cardGuard: FlashGuard;
  /** The Test_Card's fade, following `cardGuard` at `testCardFadeMs(calm)`. */
  readonly cardFade: FadeTrack;
}

/** What the Sign_Off gives one frame. */
export interface SignOffFrame {
  readonly track: SignOffTrack;
  /** The Sign_Off phase, or null outside stage 5. */
  readonly phase: SignOffPhase | null;
  /**
   * What the static must do: true forces it up, false forces it down, null leaves it to
   * its Schedule. Passed to `stepTimeline`, so it still goes through the static guard.
   */
  readonly staticWish: boolean | null;
  /** The slate's faded opacity, 0..1. */
  readonly slateOpacity: number;
  /** The Test_Card's faded opacity, 0..1. */
  readonly cardOpacity: number;
}

/**
 * A fresh Sign_Off state: nothing shown.
 *
 * Invariants: pure; both guards are `startGuard()`. With `wasOffAir` null (the default,
 * for a new renderer) a first frame at stage 5 goes straight to the Test_Card; with
 * false (after idle, which is stage 0) the next stage-5 frame plays the Sign_Off.
 */
export function startSignOff(wasOffAir: boolean | null = null): SignOffTrack {
  return {
    wasOffAir,
    startedAtMs: null,
    slateGuard: startGuard(),
    cardGuard: startGuard(),
    cardFade: startFade(),
  };
}

/** True when a guard is shown and fully faded in at `nowMs`. */
function fullyIn(g: FlashGuard, nowMs: number, fadeMs: number): boolean {
  return g.shown && fadeOpacity(g, nowMs, fadeMs) >= 1;
}

/**
 * Advances the Sign_Off to `nowMs`. `offAir` is whether the Displayed_Reading is stage 5
 * (the TV_Look's `testCard`); `staticGuard` is the static's guard as the last frame left
 * it, before `stepTimeline` runs for this frame.
 *
 * Invariants:
 * - pure and never throws; never mutates its inputs; reads no clock or storage;
 * - the Sign_Off starts at `nowMs` on a frame that is stage 5 after a frame that was not,
 *   so it plays once each time the reading enters stage 5 (Requirement 17.1); a first
 *   frame at stage 5 (`wasOffAir` null), a non-finite `nowMs` at entry, and any stage-5
 *   frame in Calm_Mode go straight to the Test_Card with no Sign_Off (Requirement 5.8);
 *   so a Calm_Flag that turns on mid-Sign_Off ends it at once, with the static falling
 *   and the slate giving way to the card through their own guards, and one that turns
 *   off during a calm stay in stage 5 does not start a Sign_Off;
 *   outside stage 5 there is no phase;
 * - the phase is `signOffAt(nowMs − start)`: `static` to 1000 ms, `slate` to 3500 ms,
 *   then `testCard`; `staticWish` is true in `static`, false in `slate` and `testCard`
 *   and null outside stage 5;
 * - the Test_Card is wanted exactly in `testCard`; its opacity follows its guard through
 *   `stepFade` at `testCardFadeMs(calm)`, so it fades over 300 ms, or 1000 ms in
 *   Calm_Mode, and stays continuous when the Calm_Flag changes or the card turns back
 *   mid-fade;
 * - the slate is wanted in `slate`; it is also turned on from 700 ms into `static` once
 *   the static is fully up, so it comes up unseen under the opaque static and the
 *   static's 300 ms fade-out at 1000 ms reveals it; it stays on in `testCard` until the
 *   Test_Card, painted above it, is fully in, so neither switch shows the picture through
 *   a cross-fade; outside stage 5 it is not wanted; it fades over FADE_MS;
 * - both go through their own Flash_Guard, so each changes at most every 500 ms and
 *   always with a fade of at least 300 ms (Requirements 7.1, 7.2, 17.3). On a normal
 *   run the static goes up by 500 ms and down at 1000 ms, the slate up between 700 and
 *   1000 ms and down at 3800 ms, and the Test_Card up at 3500 ms, so no guard holds the
 *   sequence back.
 */
export function stepSignOff(
  prev: SignOffTrack,
  offAir: boolean,
  calm: boolean,
  nowMs: number,
  staticGuard: FlashGuard,
): SignOffFrame {
  let startedAtMs: number | null;
  if (!offAir) startedAtMs = null;
  else if (calm) startedAtMs = -Infinity;
  else if (prev.wasOffAir === true && prev.startedAtMs !== null) startedAtMs = prev.startedAtMs;
  else if (prev.wasOffAir === false && Number.isFinite(nowMs)) startedAtMs = nowMs;
  else startedAtMs = -Infinity;

  const elapsed = startedAtMs === null ? Number.NaN : nowMs - startedAtMs;
  const phase = startedAtMs === null ? null : signOffAt(elapsed);

  const cardGuard = guardStep(prev.cardGuard, phase === 'testCard', nowMs);
  const cardFade = stepFade(prev.cardFade, cardGuard.shown, nowMs, testCardFadeMs(calm));
  const cardOpacity = clamp01(fadeTrackOpacity(cardFade, nowMs));
  const cardFull = cardGuard.shown && cardOpacity >= 1;

  let wantSlate: boolean;
  if (phase === 'static') {
    wantSlate =
      prev.slateGuard.shown ||
      (elapsed >= SIGN_OFF_SLATE_MS - FADE_MS && fullyIn(staticGuard, nowMs, FADE_MS));
  } else if (phase === 'slate') {
    wantSlate = true;
  } else if (phase === 'testCard') {
    wantSlate = prev.slateGuard.shown && !cardFull;
  } else {
    wantSlate = false;
  }
  const slateGuard = guardStep(prev.slateGuard, wantSlate, nowMs);
  const slateOpacity = clamp01(fadeOpacity(slateGuard, nowMs, FADE_MS));

  return {
    track: { wasOffAir: offAir, startedAtMs, slateGuard, cardGuard, cardFade },
    phase,
    staticWish: phase === null ? null : phase === 'static',
    slateOpacity,
    cardOpacity,
  };
}

// ---------------------------------------------------------------------------------------
// DOM side
// ---------------------------------------------------------------------------------------

/** An opacity as a short CSS number. */
function opacityValue(value: number): string {
  return String(Math.round(clamp01(value) * 1000) / 1000);
}

/** Writes inline styles and `hidden` on our own nodes, only when the value changed. */
interface StyleWriter {
  set(el: HTMLElement, property: string, value: string): void;
  show(el: HTMLElement, shown: boolean): void;
}

function createStyleWriter(): StyleWriter {
  const styles = new WeakMap<HTMLElement, Map<string, string>>();
  const shown = new WeakMap<HTMLElement, boolean>();
  return {
    set(el, property, value) {
      let written = styles.get(el);
      if (written === undefined) {
        written = new Map();
        styles.set(el, written);
      }
      if (written.get(property) === value) return;
      written.set(property, value);
      if (value === '') el.style.removeProperty(property);
      else el.style.setProperty(property, value);
    },
    show(el, wanted) {
      if (shown.get(el) === wanted) return;
      shown.set(el, wanted);
      el.hidden = !wanted;
    },
  };
}

/** Everything a part draws from at one frame. The read phase is over when parts run. */
interface TvFrame {
  readonly nowMs: number;
  readonly input: FrameInput;
  readonly look: TvLook;
  readonly time: TimelineFrame;
  /** The Screen in the host's coordinates, snapped to device pixels. */
  readonly screen: Box;
  readonly dpr: number;
  /** Whether the Picture_Canvas shows a drawn frame this frame. */
  readonly pictureShown: boolean;
  /**
   * The Frame_Fallback's opacity 0..1: 1 while the fallback is on, else 0. Kept as a
   * number so a fade, if one is ever wanted, goes on the backdrop layers themselves.
   */
  readonly fallbackOpacity: number;
  /**
   * True on the Viewport_Screen (no Picture_Source): there is no Picture_Canvas and no
   * Hiss there (Requirements 16.2, 16.4), so audio parts must stay silent.
   */
  readonly viewport: boolean;
  /** The Sign_Off this frame: phase, slate and Test_Card opacities. */
  readonly signOff: SignOffFrame;
  /** How far the slate or Test_Card covers the Screen, 0..1 (the larger opacity). */
  readonly cover: number;
  /** Where the Antenna_Control goes, in host coordinates, or null for nowhere. */
  readonly antenna: Box | null;
}

/**
 * One piece of the layer stack. `update` runs in the write phase of every drawn frame and
 * may only write to our own nodes; `idle` runs when the renderer goes idle and the host is
 * detached; `dispose` runs once on destroy.
 */
interface TvPart {
  update(frame: TvFrame): void;
  idle(): void;
  dispose(): void;
}

/** Where parts put their elements. */
interface PartSlots {
  readonly doc: Document;
  readonly writer: StyleWriter;
  /** Adds a layer to the Screen, below the tube corners. */
  insertLayer(el: HTMLElement): void;
}

function layerEl(doc: Document, className: string): HTMLDivElement {
  return createEl(doc, 'div', { className: `${LAYER} ${className}` });
}

/**
 * The Frame_Fallback's wash and edge bleed (Requirements 15.5, 15.6). Both are
 * `backdrop-filter` layers over the live video, so they show only while the Picture_Canvas
 * is hidden; their fade is their own `opacity`, never an ancestor's.
 */
function createFallbackPart(slots: PartSlots): TvPart {
  const { doc, writer } = slots;
  const wash = layerEl(doc, WASH);
  const left = layerEl(doc, `${BLEED} ${BLEED_LEFT}`);
  const right = layerEl(doc, `${BLEED} ${BLEED_RIGHT}`);
  const all = [wash, left, right];
  for (const el of all) {
    writer.show(el, false);
    slots.insertLayer(el);
  }
  const hideAll = (): void => {
    for (const el of all) writer.show(el, false);
  };
  return {
    update(f) {
      // Under a fully shown slate or Test_Card the backdrop work would be unseen.
      const opacity = f.pictureShown || f.cover >= 1 ? 0 : clamp01(f.fallbackOpacity);
      if (opacity <= MIN_OPACITY) {
        hideAll();
        return;
      }
      const filter = fallbackWashFilter(f.look);
      if (filter === 'none') {
        writer.show(wash, false);
      } else {
        writer.set(wash, 'backdrop-filter', filter);
        writer.set(wash, 'opacity', opacityValue(opacity));
        writer.show(wash, true);
      }
      const width = edgeBleedWidthPx(f.look.colourBleed, f.screen.width, f.dpr);
      const shown = width * f.dpr >= 1;
      for (const strip of [left, right]) {
        if (shown) {
          writer.set(strip, 'width', cssPx(width));
          writer.set(strip, 'opacity', opacityValue(opacity));
        }
        writer.show(strip, shown);
      }
    },
    idle: hideAll,
    dispose() {},
  };
}

/** Adds a rectangle with rounded corners to the current path, as its own sub-path. */
function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.min(Math.max(0, radius), w / 2, h / 2);
  if (!(r > 0)) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/**
 * A rectangle: filled, or an outline `lineWidth` wide inside its edge. Square boxes are
 * whole-pixel `fillRect`s (the outline as four bars), so rules and grating bars are crisp;
 * rounded ones are one path, the outline as an even-odd ring, so nothing spills outside.
 */
function paintRect(ctx: CanvasRenderingContext2D, s: RectShape): void {
  const line = s.lineWidth;
  const outline = line > 0 && 2 * line < Math.min(s.w, s.h);
  if (s.radius <= 0) {
    if (!outline) {
      ctx.fillRect(s.x, s.y, s.w, s.h);
      return;
    }
    ctx.fillRect(s.x, s.y, s.w, line);
    ctx.fillRect(s.x, s.y + s.h - line, s.w, line);
    ctx.fillRect(s.x, s.y + line, line, s.h - 2 * line);
    ctx.fillRect(s.x + s.w - line, s.y + line, line, s.h - 2 * line);
    return;
  }
  ctx.beginPath();
  roundedRectPath(ctx, s.x, s.y, s.w, s.h, s.radius);
  if (outline) {
    const inner = Math.max(0, s.radius - line);
    roundedRectPath(ctx, s.x + line, s.y + line, s.w - 2 * line, s.h - 2 * line, inner);
  }
  ctx.fill('evenodd');
}

/** A disk, or a ring `lineWidth` wide inside the radius. */
function paintCircle(ctx: CanvasRenderingContext2D, s: CircleShape): void {
  ctx.beginPath();
  ctx.arc(s.cx, s.cy, s.r, 0, 2 * Math.PI);
  const inner = s.r - s.lineWidth;
  if (s.paint === 'stroke' && inner > 0) {
    ctx.moveTo(s.cx + inner, s.cy);
    ctx.arc(s.cx, s.cy, inner, 0, 2 * Math.PI);
  }
  ctx.fill('evenodd');
}

/** A filled disk of radius `r` about (cx, cy). */
function disk(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 2 * Math.PI);
  ctx.fill();
}

/**
 * A line with round caps. A horizontal or vertical line is a whole-pixel `fillRect` across
 * `width` rows or columns, so it lands on device pixels; from 3 px wide its round caps are
 * disks at the ends, and narrower lines get square ends `floor(width / 2)` long instead.
 * A slanted line is a stroked path.
 */
function paintLine(ctx: CanvasRenderingContext2D, s: LineShape): void {
  const w = s.width;
  const half = Math.floor(w / 2);
  const round = w >= 3;
  const ext = round ? 0 : half;
  if (s.y1 === s.y2) {
    const x0 = Math.min(s.x1, s.x2);
    const x1 = Math.max(s.x1, s.x2);
    const top = s.y1 - half;
    ctx.fillRect(x0 - ext, top, x1 - x0 + 2 * ext, w);
    if (round) {
      disk(ctx, x0, top + w / 2, w / 2);
      disk(ctx, x1, top + w / 2, w / 2);
    }
    return;
  }
  if (s.x1 === s.x2) {
    const y0 = Math.min(s.y1, s.y2);
    const y1 = Math.max(s.y1, s.y2);
    const left = s.x1 - half;
    ctx.fillRect(left, y0 - ext, w, y1 - y0 + 2 * ext);
    if (round) {
      disk(ctx, left + w / 2, y0, w / 2);
      disk(ctx, left + w / 2, y1, w / 2);
    }
    return;
  }
  ctx.beginPath();
  ctx.moveTo(s.x1, s.y1);
  ctx.lineTo(s.x2, s.y2);
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** An open arc, stroked centred on its radius with flat ends. */
function paintArc(ctx: CanvasRenderingContext2D, s: ArcShape): void {
  ctx.beginPath();
  ctx.arc(s.cx, s.cy, s.r, s.startAngle, s.endAngle);
  ctx.lineWidth = s.lineWidth;
  ctx.lineCap = 'butt';
  ctx.stroke();
}

/**
 * A Bitmap_Font text run, painted pixel by pixel: each run of lit font pixels in a row is
 * one `scale`-tall whole-pixel `fillRect`. No font is used.
 */
function paintText(ctx: CanvasRenderingContext2D, s: TextRun): void {
  const bitmap = textBitmap(s.text);
  const k = s.scale;
  for (let row = 0; row < bitmap.height; row += 1) {
    let col = 0;
    while (col < bitmap.width) {
      if (bitmap.bits[row * bitmap.width + col] !== 1) {
        col += 1;
        continue;
      }
      const from = col;
      while (col < bitmap.width && bitmap.bits[row * bitmap.width + col] === 1) col += 1;
      ctx.fillRect(s.x + from * k, s.y + row * k, (col - from) * k, k);
    }
  }
}

function paintShape(ctx: CanvasRenderingContext2D, s: CardShape): void {
  const colour = cssColour(s.colour);
  ctx.fillStyle = colour;
  ctx.strokeStyle = colour;
  switch (s.kind) {
    case 'rect':
      paintRect(ctx, s);
      return;
    case 'circle':
      paintCircle(ctx, s);
      return;
    case 'line':
      paintLine(ctx, s);
      return;
    case 'arc':
      paintArc(ctx, s);
      return;
    case 'text':
      paintText(ctx, s);
      return;
  }
}

/** Paints a whole card layout onto a canvas of exactly its size, in paint order. */
function paintCard(ctx: CanvasRenderingContext2D, layout: CardLayout): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.imageSmoothingEnabled = false;
  for (const shape of layout.shapes) paintShape(ctx, shape);
}

/** What one full-Screen card part draws and when. */
interface CardSpec {
  readonly className: string;
  readonly layout: (width: number, height: number) => CardLayout;
  /** The card's faded opacity this frame. */
  readonly opacity: (f: TvFrame) => number;
  /** Whether the card's guard is shown, so it must be ready even at opacity 0. */
  readonly wanted: (f: TvFrame) => boolean;
}

/**
 * A full-Screen card canvas: the Sign_Off slate or the Test_Card (Requirements 17.1,
 * 17.2). The canvas is sized with `cardCanvasSize` and painted from the layout at that
 * size only when the size changes, never per frame; it is shown at its guard's faded
 * opacity and freed once it is neither wanted nor visible.
 */
function createCardPart(slots: PartSlots, spec: CardSpec): TvPart {
  const { doc, writer } = slots;
  const canvas = createEl(doc, 'canvas', { className: `${CARD} ${spec.className}` });
  canvas.width = 0;
  canvas.height = 0;
  writer.show(canvas, false);
  slots.insertLayer(canvas);
  // Every layout starts with an opaque background covering the whole card.
  const ctx = canvas.getContext('2d', { alpha: false });
  let drawn = '';
  const release = (): void => {
    if (canvas.width !== 0 || canvas.height !== 0) {
      canvas.width = 0;
      canvas.height = 0;
    }
    drawn = '';
  };
  return {
    update(f) {
      const opacity = clamp01(spec.opacity(f));
      if (!spec.wanted(f) && opacity <= MIN_OPACITY) {
        writer.show(canvas, false);
        release();
        return;
      }
      const size = cardCanvasSize(f.screen.width, f.screen.height, f.dpr);
      const key = `${size.width}x${size.height}`;
      if (ctx !== null && size.width > 0 && key !== drawn) {
        canvas.width = size.width;
        canvas.height = size.height;
        paintCard(ctx, spec.layout(size.width, size.height));
        drawn = key;
      }
      const visible = drawn !== '' && opacity > MIN_OPACITY;
      if (visible) writer.set(canvas, 'opacity', opacityValue(opacity));
      writer.show(canvas, visible);
    },
    idle() {
      writer.show(canvas, false);
      release();
    },
    dispose() {
      release();
    },
  };
}

/**
 * The static backing and the Noise_Canvas (Requirements 3.7, 5.4, 6.6, 7.1, 7.2, 25.1).
 * Outside Calm_Mode the canvas carries the snow; in Calm_Mode it carries the fixed grain
 * texture, put once and not redrawn (only once more after the Screen's size settles at a
 * new size, see `settleGrainSize`), so nothing in it moves. The switch between the two
 * keeps the same noise statistics and the layer's opacity, so the static still fades with
 * its own guard however the Calm_Flag changes.
 */
function createStaticPart(slots: PartSlots, noise: NoiseLayer): TvPart {
  const { doc, writer } = slots;
  const backing = layerEl(doc, BACKING);
  const snow = layerEl(doc, SNOW);
  snow.appendChild(noise.canvas);
  for (const el of [backing, snow]) {
    writer.show(el, false);
    slots.insertLayer(el);
  }
  let grainSize = startGrainSize();
  const drawGrain = (f: TvFrame): void => {
    const { width, height } = f.screen;
    noise.drawGrain(f.nowMs, width, height);
    const drawn: CanvasSize = { width: noise.canvas.width, height: noise.canvas.height };
    const settled = settleGrainSize(grainSize, noiseCanvasSize(width, height), drawn, f.nowMs);
    grainSize = settled.track;
    if (settled.redraw) {
      // Frees the old texture so the grain is put once more at the settled size.
      noise.release();
      noise.drawGrain(f.nowMs, width, height);
    }
  };
  return {
    update(f) {
      const o = layerOpacities(f.look, f.time.staticOpacity, f.cover);
      writer.show(backing, o.backing > MIN_OPACITY);
      writer.set(backing, 'opacity', opacityValue(o.backing));
      if (o.snow > MIN_OPACITY) {
        if (f.input.calm) {
          drawGrain(f);
        } else {
          grainSize = startGrainSize();
          noise.drawSnow(f.nowMs, f.screen.width, f.screen.height, f.time.figure);
        }
        writer.set(snow, 'opacity', opacityValue(o.snow));
        writer.show(snow, true);
      } else {
        writer.show(snow, false);
      }
    },
    idle() {
      writer.show(backing, false);
      writer.show(snow, false);
      grainSize = startGrainSize();
      noise.release();
    },
    dispose() {
      noise.release();
    },
  };
}

/** The phosphor scanlines, device-pixel aligned (Requirement 3.6). */
function createScanlinePart(slots: PartSlots): TvPart {
  const { doc, writer } = slots;
  const el = layerEl(doc, SCANLINES);
  writer.show(el, false);
  slots.insertLayer(el);
  return {
    update(f) {
      const o = layerOpacities(f.look, f.time.staticOpacity);
      if (o.scanlines <= MIN_OPACITY) {
        writer.show(el, false);
        return;
      }
      writer.set(el, 'background-image', scanlineImage(scanlinePattern(f.screen.width, f.dpr)));
      writer.set(el, 'opacity', opacityValue(o.scanlines));
      writer.show(el, true);
    },
    idle() {
      writer.show(el, false);
    },
    dispose() {},
  };
}

/** The curved glass: vignette and sheen at `vignette` opacity (Requirement 3.6). */
function createGlassPart(slots: PartSlots): TvPart {
  const { doc, writer } = slots;
  const glass = layerEl(doc, GLASS);
  glass.appendChild(layerEl(doc, VIGNETTE));
  glass.appendChild(layerEl(doc, SHEEN));
  writer.show(glass, false);
  slots.insertLayer(glass);
  return {
    update(f) {
      const o = layerOpacities(f.look, f.time.staticOpacity);
      if (o.glass <= MIN_OPACITY) {
        writer.show(glass, false);
        return;
      }
      writer.set(glass, 'opacity', opacityValue(o.glass));
      writer.show(glass, true);
    },
    idle() {
      writer.show(glass, false);
    },
    dispose() {},
  };
}

/**
 * The tube corners: a rounded inset whose outer shadow darkens everything outside the
 * radius, and a soft inner shadow along the tube edge. Kept on top of every layer, and
 * placed at `cornerMaskBox` so it reaches every edge of the Screen (Requirement 3.11).
 */
function createCornerPart(writer: StyleWriter, corners: HTMLElement): TvPart {
  writer.show(corners, false);
  return {
    update(f) {
      const r = cornerRadiusPx(f.look.vignette, f.screen.width, f.screen.height, f.dpr);
      if (r * f.dpr < 1) {
        writer.show(corners, false);
        return;
      }
      const box = cornerMaskBox(f.screen, f.dpr);
      writer.set(corners, 'right', 'auto');
      writer.set(corners, 'bottom', 'auto');
      writer.set(corners, 'left', cssPx(box.left));
      writer.set(corners, 'top', cssPx(box.top));
      writer.set(corners, 'width', cssPx(box.width));
      writer.set(corners, 'height', cssPx(box.height));
      const spread = Math.ceil(r) + 2;
      const inner = Math.round(1.5 * r);
      const innerAlpha = Math.round(CORNER_INNER_ALPHA * clamp01(f.look.vignette) * 100) / 100;
      writer.set(corners, 'border-radius', cssPx(r));
      writer.set(
        corners,
        'box-shadow',
        `0 0 0 ${spread}px ${cssColour(BLACK)}, ` +
          `inset 0 0 ${inner}px ${cssColour(BLACK, innerAlpha)}`,
      );
      writer.show(corners, true);
    },
    idle() {
      writer.show(corners, false);
    },
    dispose() {},
  };
}

/**
 * The Hiss as a part (Requirement 18). Each drawn frame sends the look's `hissLevel` and
 * the frame's `muteSound` (0 on the Viewport_Screen, which has no Hiss); idle silences it,
 * so the context is suspended; dispose closes the audio output (Requirement 11.6). The
 * Hiss guards itself, so a Web Audio failure ends only the sound, never the picture.
 */
function createHissPart(hiss: Hiss): TvPart {
  return {
    update(f) {
      hiss.update(f.viewport ? 0 : f.look.hissLevel, f.input.muteSound);
    },
    idle() {
      hiss.silence();
    },
    dispose() {
      hiss.destroy();
    },
  };
}

function isVideo(source: PictureSource): source is HTMLVideoElement {
  return 'videoWidth' in source;
}

/**
 * The Antenna_Control as a part (Requirements 9.10, 10.1 to 10.6). It is shown only while
 * the frame's `showControl` is set and `placeAntenna` found a spot clear of the
 * Player_Controls; the rods' wobble follows the frame's Calm_Flag. Idle hides it.
 */
function createAntennaPart(control: AntennaControl): TvPart {
  return {
    update(f) {
      control.update({
        placement: f.antenna,
        shown: f.input.showControl,
        calm: f.input.calm,
        nowMs: f.nowMs,
      });
    },
    idle() {
      control.hide();
    },
    dispose() {
      control.dispose();
    },
  };
}

function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

/** What the read phase found. */
interface Measured {
  /** The Screen in the host's coordinates, or null when there is nothing to draw on. */
  readonly screen: Box | null;
  /**
   * The Viewport_Screen's fixed host box in viewport coordinates, or null (always null on
   * the Player_Screen, whose host fills the player).
   */
  readonly hostBox: Box | null;
  readonly dpr: number;
  /** The host's top-left in viewport coordinates, or null when it is not known. */
  readonly origin: Origin | null;
  /** The Player_Controls boxes in viewport coordinates; empty when no control is wanted. */
  readonly avoid: readonly Box[];
}

/** A handle that does nothing, for a renderer that could not be built. */
function inertHandle(): RendererHandle {
  return { wake() {}, destroy() {} };
}

/**
 * Mounts the TV_Renderer.
 *
 * Invariants:
 * - adds exactly one node to the Host_DOM, a `bad-reception-tv` Shadow_Host with
 *   `position: absolute; inset: 0` and `options.zIndex`, right after `insertAfter` while
 *   that is a child of `mount`, else at the end of `mount`; with no Picture_Source (the
 *   Viewport_Screen) the host is `position: fixed`, appended to `mount`, and fitted before
 *   every attach and on every frame to `fitViewportScreen(options.screen(), dpr)` (the
 *   viewport minus its top 56 px when `screen` is not given), so it covers nothing outside
 *   that box; a null box hides the Screen; it is attached only on frames
 *   that are not idle and detached on the first idle frame, so stage 0 draws nothing and
 *   adds no node (Requirements 12.1, 12.6, 12.7, 15.2, 15.3);
 * - draws at most once per animation frame, through `options.env`; the loop stops at idle
 *   and while the document is hidden, and `wake` restarts it (Requirements 25.2 to 25.5);
 * - each frame reads every box first (the host's or mount's box, the picture's box and
 *   media size, the device pixel ratio), then decides from `tvLook(frame.reading,
 *   frame.calm)`, the Seed and the frame time only, then writes; the Screen is
 *   `containRect` of the video's box and `videoWidth` × `videoHeight` (a canvas source
 *   uses its own box), snapped outwards to device pixels (`snapBoxOut`) so it covers the
 *   whole Picture_Box; a resize or fullscreen change is followed on the next frame
 *   (Requirements 1.7, 3.11, 8.5, 15.7);
 * - styles are written only when their value changes; every element except the
 *   Antenna_Control is inside the `aria-hidden` wrapper with `pointer-events: none`; every
 *   colour comes from the palettes in `palette.ts`; no DOM text is set, and the only
 *   lettering is Bitmap_Font pixels painted on the slate and Test_Card canvases
 *   (Requirements 10.8, 12.5, 13.2, 17.5, 23.1);
 * - the Antenna_Control is a native button on the shadow root beside the wrapper, shown
 *   only on a frame whose input has `showControl` set and for which `antennaPlacement`
 *   (the Screen's top corner, clear of every `options.avoid()` box) gives a box, and
 *   `hidden` (so out of the tab order) on any other frame and at idle; `avoid()` is read
 *   only on frames with `showControl` set; each use calls `options.onUse` once with the
 *   event's time stamp, on the same clock as the frame time; its rods wobble only outside
 *   Calm_Mode; nothing calls `focus()` (Requirements 9.10, 10.1 to 10.7);
 * - the static goes through its Flash_Guard and fades over 300 ms; the roll goes through
 *   its own guard and runs on its own clock (Requirements 7.1, 7.2, 3.9);
 * - each frame's `calm` is applied on that frame: in Calm_Mode the Noise_Canvas holds the
 *   fixed grain texture at 0.35 × `grain`, put once and redrawn only after the Screen's
 *   size settles at a new one; the picture filter and the Frame_Fallback wash carry the
 *   calm blur, greyscale and dimming; there is no roll start, tearing, figure, rod wobble
 *   or Sign_Off, and the Test_Card fades in over 1000 ms; the static falling, a running
 *   roll ending and the slate giving way still go through their Flash_Guards
 *   (Requirements 5.3, 5.4, 5.6, 5.8, 5.9, 7.1);
 * - each time the Displayed_Reading enters stage 5 the Sign_Off plays once (full static
 *   with the figure possible, the slate from 1000 ms, the Test_Card from 3500 ms), and a
 *   renderer whose first frame is stage 5 goes straight to the Test_Card; leaving stage 5
 *   fades the Test_Card out; the slate and the Test_Card each go through their own
 *   Flash_Guard (`stepSignOff`) and are full-Screen canvases repainted only when the
 *   Screen's device size changes, below the scanlines, glass and tube corners and, with the
 *   whole host, below the Player_Controls; the Viewport_Screen shows them too
 *   (Requirements 6.7, 17.1 to 17.3);
 * - the picture source is only read from; it is never played, paused, seeked, muted or
 *   changed in volume or rate, so the Test_Card leaves the audio as the user set it
 *   (Requirements 13.3, 17.6);
 * - when a frame cannot be drawn (no current frame, `mediaKeys` set, `drawImage` throws)
 *   the Frame_Fallback takes over: the Picture_Canvas is hidden so the live video shows
 *   through, under the `backdrop-filter` wash (`fallbackWashFilter`) and the two edge-bleed
 *   strips (`edgeBleedWidthPx`, EDGE_BLEED_FILTER), with the static, snow, scanlines and
 *   glass as in frame mode and no ghost, roll or tearing; drawing is retried on the frame
 *   after the next `wake`; the switch between the two goes through its own Flash_Guard, so
 *   it happens at most every 500 ms (Requirements 7.1, 15.5, 15.6);
 * - on the Viewport_Screen there is no Picture_Canvas: the Frame_Fallback's stack is drawn
 *   over the live page from the first frame, with no ghost, roll, tearing or Hiss, and
 *   reads no layout beyond `options.screen()`, the device pixel ratio and, while the
 *   control is shown, `options.avoid()` (Requirements 16.1 to 16.4);
 * - only an `HTMLVideoElement` Picture_Source gets the Hiss (`createHiss`): its own Web
 *   Audio output, created no earlier than the first trusted `pointerdown` or `keydown`,
 *   whose gain follows `hissGain` of the look's `hissLevel`, the video's volume, muted,
 *   paused and ended state, `FrameInput.muteSound` and visibility, ramped with
 *   `setTargetAtTime`; silenced and suspended at idle and while hidden, closed on destroy;
 *   a canvas source and the Viewport_Screen have none, and a Web Audio failure ends only
 *   the sound (Requirements 11.4, 11.6, 16.4, 18.1 to 18.8, 26.6);
 * - no ancestor of a backdrop layer carries `opacity` below 1, `filter`, `mask` or
 *   `mix-blend-mode`, and no layer uses a blend mode;
 * - any throw in a frame destroys the renderer and calls `options.onError` once, with no
 *   log; `destroy` is idempotent and stops the loop, removes the host and frees every
 *   canvas (Requirements 11.6, 14.7). A renderer that cannot be built calls `onError` and
 *   returns a handle that does nothing.
 */
export function mountTvRenderer(options: TvRendererOptions): RendererHandle {
  try {
    return buildTvRenderer(options);
  } catch {
    try {
      options.onError?.();
    } catch {
      // Swallowed: the Effects never raise an uncaught error or log.
    }
    return inertHandle();
  }
}

function buildTvRenderer(options: TvRendererOptions): RendererHandle {
  const { mount, env, seed } = options;
  const doc = mount.ownerDocument;
  const source = options.picture;

  const shadow: ShadowHost = createShadowHost(doc, {
    tagName: TV_HOST_TAG,
    // The Viewport_Screen uses a fixed host fitted to `screen()`; the Player_Screen, absolute.
    position: source === null ? 'fixed' : 'absolute',
    css: TV_CSS,
    zIndex: options.zIndex,
    mount,
    insertAfter: options.insertAfter ?? null,
  });

  const writer = createStyleWriter();
  const screenEl = createEl(doc, 'div', { className: SCREEN });
  writer.show(screenEl, false);
  shadow.layers.appendChild(screenEl);

  // 1. The Picture_Canvas, frame mode only.
  const pictureEl = createEl(doc, 'canvas', { className: PICTURE });
  pictureEl.width = 0;
  pictureEl.height = 0;
  writer.show(pictureEl, false);
  let pipeline: PicturePipeline | null = null;
  if (source !== null) {
    screenEl.appendChild(pictureEl);
    pipeline = createPicturePipeline(doc, pictureEl);
  }

  // The tube corners stay last; every other layer is inserted before them.
  const cornersEl = layerEl(doc, CORNERS);
  screenEl.appendChild(cornersEl);
  const slots: PartSlots = {
    doc,
    writer,
    insertLayer: (el) => {
      screenEl.insertBefore(el, cornersEl);
    },
  };

  // The snow is drawn in the `light` form (white at the grey's alpha), which composites like
  // screen blending with no blend mode; see NoiseForm and STATIC_SNOW_OPACITY.
  const noise = createNoiseLayer(doc, seed, () => env.isVisible(), 'light');
  // Layers in stacking order: the Frame_Fallback wash and edge bleed right after the
  // picture, then the Sign_Off slate and the Test_Card (above the slate, so it covers the
  // slate as it fades in), then the static, scanlines, glass and corners above the cards.
  // The Hiss follows below, and the Antenna_Control (appended to `shadow.root`, beside the
  // wrapper) once the error guard exists.
  const parts: TvPart[] = [
    createFallbackPart(slots),
    createCardPart(slots, {
      className: SLATE,
      layout: signOffSlateLayout,
      opacity: (f) => f.signOff.slateOpacity,
      wanted: (f) => f.signOff.track.slateGuard.shown,
    }),
    createCardPart(slots, {
      className: TEST_CARD,
      layout: testCardLayout,
      opacity: (f) => f.signOff.cardOpacity,
      wanted: (f) => f.signOff.track.cardGuard.shown,
    }),
    createStaticPart(slots, noise),
    createScanlinePart(slots),
    createGlassPart(slots),
    createCornerPart(writer, cornersEl),
  ];
  // The Hiss exists only for a video on the Player_Screen: never for a canvas source or the
  // Viewport_Screen (Requirements 11.4, 16.4). It adds no node.
  if (source !== null && isVideo(source)) {
    const hiss = createHiss({ video: source, seed, env });
    if (hiss !== null) parts.push(createHissPart(hiss));
  }

  let timeline = startTimeline();
  let signOff = startSignOff();
  /** Set when a frame could not be drawn; cleared by `wake` so the next frame retries. */
  let pictureFailed = false;
  let pictureDrawn = false;
  /**
   * The Frame_Fallback's Flash_Guard. Switching between the Picture_Canvas and the live
   * video is a full-frame change, so it happens at most every 500 ms even if frames come
   * and go faster; meanwhile the last drawn frame or the fallback stays up.
   */
  let fallbackGuard = startGuard();
  let destroyed = false;

  const disposer = createDisposer();
  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    disposer.dispose();
  };
  const guard = createErrorGuard(destroy, options.onError);

  // The Antenna_Control: the one focusable, pointer-taking element, beside the aria-hidden
  // wrapper. Its uses go straight to the caller with the event's time stamp.
  const antenna = createAntennaControl({
    doc,
    guard,
    onUse: (nowMs) => options.onUse(nowMs),
  });
  shadow.root.appendChild(antenna.el);
  parts.push(createAntennaPart(antenna));

  disposer.add(() => shadow.detach());
  disposer.add(() => pipeline?.dispose());
  for (const part of parts) disposer.add(() => part.dispose());

  /** The containing block: the host's own box once attached, else the mount's padding box. */
  const originBox = (): Box => {
    if (shadow.isAttached()) return boxOf(shadow.host);
    const m = boxOf(mount);
    return {
      left: m.left + mount.clientLeft,
      top: m.top + mount.clientTop,
      width: m.width,
      height: m.height,
    };
  };

  /** Read phase for the Player_Screen: the Screen in host coordinates, and the host's origin. */
  const measurePlayer = (
    picture: PictureSource,
    dpr: number,
  ): { readonly screen: Box | null; readonly origin: Origin } => {
    const origin = originBox();
    const box = boxOf(picture);
    const fitted = isVideo(picture)
      ? containRect(box, picture.videoWidth, picture.videoHeight)
      : box;
    // Snapped outwards, so the Screen covers the whole Picture_Box: a box edge at half a
    // device pixel (a centred player at a .5 px top) would otherwise round inwards and leave
    // a row of the live, unwashed video showing outside the tube corners (Requirement 3.11).
    const snapped = snapBoxOut(fitted, dpr);
    if (!(snapped.width > 0 && snapped.height > 0)) return { screen: null, origin };
    return {
      screen: {
        left: snapped.left - origin.left,
        top: snapped.top - origin.top,
        width: snapped.width,
        height: snapped.height,
      },
      origin,
    };
  };

  /**
   * Read phase for the Viewport_Screen: `options.screen()`, the viewport minus the masthead
   * and side guide, snapped inwards. Without a `screen` option the viewport is used with
   * the top 56 px left uncovered, as when no masthead is found (Requirement 16.3). Apart
   * from `options.avoid()` while the control is shown, this is the only layout read; the
   * fixed host's coordinates are viewport coordinates, so the Screen is the whole host and
   * the host's origin is the fitted box's top-left.
   */
  const measureViewport = (dpr: number): Measured => {
    const raw =
      options.screen !== undefined
        ? options.screen()
        : viewportScreenBox(env.viewport(), null, null);
    const hostBox = fitViewportScreen(raw, dpr);
    const screen =
      hostBox === null ? null : { left: 0, top: 0, width: hostBox.width, height: hostBox.height };
    const origin = hostBox === null ? null : { left: hostBox.left, top: hostBox.top };
    return { screen, hostBox, dpr, origin, avoid: [] };
  };

  /**
   * The whole read phase. The Player_Controls boxes are read only when the control is
   * wanted and there is a Screen to put it on, so a frame with no control reads no more
   * layout than before.
   */
  const measure = (wantControl: boolean): Measured => {
    const dpr = sanitiseDpr(doc.defaultView?.devicePixelRatio);
    const base: Measured =
      source === null
        ? measureViewport(dpr)
        : { ...measurePlayer(source, dpr), hostBox: null, dpr, avoid: [] };
    if (!wantControl || base.screen === null || base.origin === null) return base;
    return { ...base, avoid: options.avoid() };
  };

  /**
   * Draws the Picture_Canvas. Write phase. 'drawn' when it now holds this frame (or, under
   * fully-up static, keeps the last one), 'skipped' when the look changes nothing, and
   * 'failed' when frames cannot be drawn (now, or since the last `wake`).
   */
  const drawPicture = (
    look: TvLook,
    time: TimelineFrame,
    screen: Box,
    covered: boolean,
  ): 'drawn' | 'skipped' | 'failed' => {
    if (source === null || pipeline === null || pictureFailed) return 'failed';
    if (!pictureNeeded(look, time)) return 'skipped';
    // Under fully-up static, or a fully shown slate or Test_Card, the picture is covered;
    // keep the last frame and save the draw.
    if ((time.staticFull || covered) && pictureDrawn) return 'drawn';
    const size = isVideo(source)
      ? pictureCanvasSize(source.videoWidth, source.videoHeight, 'video')
      : pictureCanvasSize(source.width, source.height, 'canvas');
    const pxPerCssPx = size.width > 0 && screen.width > 0 ? size.width / screen.width : 1;
    const result = pipeline.draw(source, {
      look,
      rollProgress: time.rollProgress,
      tear: time.tear,
      tearCentre: time.tearCentre,
      pxPerCssPx,
    });
    if (!result.ok) {
      pictureFailed = true;
      return 'failed';
    }
    return 'drawn';
  };

  const goIdle = (): void => {
    for (const part of parts) part.idle();
    writer.show(pictureEl, false);
    writer.show(screenEl, false);
    pictureDrawn = false;
    timeline = startTimeline();
    // Idle is stage 0, so the next stage-5 frame is an entry and plays the Sign_Off.
    signOff = startSignOff(false);
    fallbackGuard = startGuard();
    shadow.detach();
  };

  const step = (nowMs: number): boolean => {
    const input = options.frame(nowMs);
    if (input.idle) {
      goIdle();
      return false;
    }

    // Read.
    const measured = measure(input.showControl);

    // Decide.
    const look = tvLook(input.reading, input.calm);
    // The Sign_Off decides first, from the static guard as the last frame left it, so it
    // can force the static up and then down through that same guard.
    const sign = stepSignOff(signOff, look.testCard, input.calm, nowMs, timeline.staticGuard);
    signOff = sign.track;
    const cover = Math.max(sign.slateOpacity, sign.cardOpacity);
    const time = stepTimeline(timeline, look, seed, nowMs, input.calm, sign.staticWish);
    timeline = time.timeline;

    // Write.
    // The Viewport_Screen's fixed host is fitted before it is attached, so it never shows
    // over the masthead or guide, even for a frame.
    if (measured.hostBox !== null) shadow.place(measured.hostBox);
    shadow.attach();
    const screen = measured.screen;
    if (screen === null) {
      writer.show(screenEl, false);
      antenna.hide();
      return true;
    }
    writer.set(screenEl, 'left', cssPx(screen.left));
    writer.set(screenEl, 'top', cssPx(screen.top));
    writer.set(screenEl, 'width', cssPx(screen.width));
    writer.set(screenEl, 'height', cssPx(screen.height));
    writer.show(screenEl, true);

    let pictureShown = false;
    let fallbackOn = true;
    if (source !== null) {
      const outcome = drawPicture(look, time, screen, cover >= 1);
      const failed = outcome === 'failed';
      fallbackGuard = guardStep(fallbackGuard, failed, nowMs);
      fallbackOn = fallbackGuard.shown;
      // While the guard holds frame mode (frames failed within 500 ms of coming back), the
      // last drawn frame stays up; while it holds the fallback, a drawn frame stays hidden.
      pictureShown = !fallbackOn && (outcome === 'drawn' || (failed && pictureDrawn));
      pictureDrawn = fallbackOn ? false : pictureShown;
      writer.show(pictureEl, pictureShown);
    }
    // The Viewport_Screen has no Picture_Canvas and always draws the fallback stack. In frame
    // mode the wash takes over from an equally washed Picture_Canvas in the same frame, so it
    // is not faded in: a fade would briefly show the live video brighter and unwashed.
    const fallbackOpacity = fallbackOn ? 1 : 0;
    const antennaBox =
      input.showControl && measured.origin !== null
        ? antennaPlacement(screen, measured.avoid, measured.origin, measured.dpr)
        : null;

    const frame: TvFrame = {
      nowMs,
      input,
      look,
      time,
      screen,
      dpr: measured.dpr,
      pictureShown,
      fallbackOpacity,
      viewport: source === null,
      signOff: sign,
      cover,
      antenna: antennaBox,
    };
    for (const part of parts) part.update(frame);
    return true;
  };

  const loop = startFrameLoop(env, step, guard);
  disposer.add(() => loop.stop());

  return {
    wake() {
      guard.run(() => {
        if (destroyed) return;
        pictureFailed = false;
        loop.wake();
      });
    },
    destroy,
  };
}
