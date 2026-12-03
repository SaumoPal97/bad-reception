/**
 * The Phone_Renderer: an old mobile phone losing its network, drawn over a social feed (or
 * over any scrolling element on the try-it page).
 *
 * One Shadow_Host is appended to the mount (`document.documentElement`, or the try-it
 * page's container), `position: fixed; inset: 0` (Requirement 19.1). It is attached on the
 * first frame that is not idle and detached again at idle, so stage 0 adds no node at all
 * (12.6). Each frame reads the Feed_Region's box, intersects it with the viewport and cuts
 * the Navigation_Element boxes out of it with `cutAround`, giving the *feed area*
 * (`phoneFeedArea`). Every feed layer is positioned to the feed area, so the overlay
 * follows scrolling and resizing within one animation frame (19.4). With no Feed_Region,
 * or an empty feed area, no feed layer is drawn (19.5).
 *
 * Feed layers, bottom to top:
 * 1. the pixel layer, `backdrop-filter: url(#br-pixelate)` while `pixelation` > 0, with
 *    the filter's block size set to `blockSizePx(pixelation)` (2 to 12 CSS px) (4.6);
 * 2. the LCD layer, `backdrop-filter: url(#br-lcd)` at opacity `monochrome` (4.7); its
 *    backdrop already holds the pixel layer's output, so the two compose;
 * 3. the calm layer, `backdrop-filter: blur() grayscale() brightness()` from the calm
 *    quantities, and above it the fixed grain texture at 0.35 × `grain`, scaled up with
 *    `image-rendering: pixelated` so it reads as LCD dither (the TV's snow stays smooth);
 * 4. the image reveal layer: one pooled flat #C4CCAE cover per active reveal (at most 24)
 *    over the bottom `revealCoverPx` of the image's box, snapped outwards to whole device
 *    pixels and clipped to the feed area, with a 1 px #2B3326 drawing front on its top
 *    edge, so each picture arrives top-down, row by row (Requirement 21);
 * 5. the Searching_Panel and the No_Service_Panel (`panels.ts`): opaque flat #C4CCAE fills
 *    of the feed area, the Searching_Panel with a centred bordered inner panel
 *    (`searchingPanelLayout`) and the No_Service_Panel with its Message centred, in
 *    Bitmap_Font pixels, each at its own Flash_Guard's 300 ms fade (Requirements 7.1, 7.2,
 *    22).
 * Above the feed area, still inside the `aria-hidden` wrapper, sits the calm searching
 * label (`panels.ts`): in Calm_Mode at stage 4 a static 24 px LCD-pale plate with
 * SEARCHING at 2×, left of the Reception_Indicator or below it (`calmLabelBox`), faded in
 * and out by its own Flash_Guard, in place of the Searching_Panel (Requirement 5.7).
 *
 * Calm_Mode (Requirements 5.3, 5.5, 5.7, 5.8): the Calm_Flag is read from each frame's
 * input, so a change applies on the next frame. The calm layer and grain are filled from
 * `phoneLook(reading, true)`; no reveal cover and no Searching_Panel show; the indicator
 * does not step up when used. The stages stay distinct through the bars, the static
 * pixelation and LCD palette, blur, greyscale, dimming and grain growing with the stage,
 * the calm label at stage 4 and the No_Service_Panel at stage 5. Every full-feed panel
 * change still goes through its Flash_Guard.
 * The Reception_Indicator (the Raise_Phone_Control, `indicator.ts`) is a part whose
 * button sits on the shadow root beside the `aria-hidden` wrapper, so it is the one
 * injected element that takes pointer events and focus. Each frame it is placed by
 * `indicatorPlacement` (`placeIndicator` at the top right of the feed area, or of the
 * viewport with no Feed_Region, clear of `options.avoid()`), shows the Displayed_Reading's
 * `bars`, is hidden while `showControl` is false, and reports each use through
 * `options.onUse(event.timeStamp)`, on the same clock as the frame time. With a
 * Feed_Region (or a `screen`) the indicator and the calm label are kept by
 * `confineIndicator` and `confineToArea` wholly inside the feed area's visible part, and
 * hidden when they do not fit, so no phone layer is ever drawn outside that box, even when
 * it is scrolled partly or wholly out of the viewport.
 *
 * Pixel_Fallback: at mount the filter `<svg>` is built in the shadow root first, then
 * `pixelFilterUsable(shadow.root, options.pixelFilter)` (the Pixel_Filter_Check) runs once.
 * When it is false, our `<svg>` is removed again, the pixel and LCD layers are never
 * created, and the calm layer is filled from `phoneLook(reading, true)` in normal mode
 * too, so the stages still differ through blur, greyscale, dimming and grain (19.3, 19.7).
 *
 * Backdrop layers: no ancestor of a backdrop layer (the feed area, the wrapper, the
 * Shadow_Host) carries `opacity` below 1, `filter`, `mask`, `mix-blend-mode`,
 * `will-change` or a transform, so their backdrop reaches the page. Opacity goes on the
 * backdrop layers themselves. The SVG with both filters is inside the same shadow root, so
 * `url(#…)` resolves there (19.2).
 *
 * Every frame first reads every box it needs, then decides (pure: `phoneLayerPlan`), then
 * writes, and writes a style only when its value changed. Every layer has
 * `pointer-events: none`, so the feed stays scrollable and clickable. Flat colours only:
 * no gradients and no shadows anywhere (4.5). Nothing here logs, makes a request, or
 * touches a Host_DOM node other than our own host.
 */

import { cssColour } from '../shared/colour';
import {
  createDisposer,
  createEl,
  createErrorGuard,
  createShadowHost,
  startFrameLoop,
  type ErrorGuard,
  type ShadowHost,
} from '../shared/dom';
import {
  INDICATOR_HEIGHT,
  INDICATOR_WIDTH,
  cutAround,
  noNegZeroBox,
  type Box,
} from '../shared/layout';
import { LCD_PALETTE } from '../shared/palette';
import {
  NOISE_CANVAS_CLASS,
  NOISE_CANVAS_CSS,
  createNoiseLayer,
  type NoiseLayer,
} from '../shared/noise-layer';
import { startGuard, type FlashGuard } from '../shared/flash-guard';
import type { SignalReading } from '../shared/reading';
import type { FrameInput, PhoneRendererOptions, RendererHandle } from '../shared/renderer-types';
import {
  LCD_FILTER_ID,
  PIXELATE_FILTER_ID,
  createPhoneFilters,
  pixelFilterUsable,
  type PhoneFilters,
} from './filters';
import {
  INDICATOR_CSS,
  createReceptionIndicator,
  indicatorPlacement,
  type IndicatorOrigin,
  type IndicatorPlacement,
  type ReceptionIndicator,
} from './indicator';
import { blockSizePx, phoneLook, type PhoneLook } from './look';
import {
  PANELS_CSS,
  calmLabelBox,
  calmLabelLayout,
  createCalmLabel,
  createPhonePanel,
  startPanels,
  stepCalmLabel,
  stepPanels,
  type CalmLabelLayout,
  type PanelState,
} from './panels';
import {
  REVEAL_MIN_IMAGE_PX,
  emptyRevealTracker,
  noteVisible,
  pruneDone,
  revealCoverPx,
  type RevealTracker,
} from './reveal';

/** The Shadow_Host's element name. */
export const PHONE_HOST_TAG = 'bad-reception-phone';

/** The grain layer's drawn opacity per unit of `grain`. */
export const GRAIN_OPACITY_SHARE = 0.35;

/** The calm blur at `blur` 1, in CSS px (see PhoneLook). */
export const CALM_BLUR_MAX_PX = 3;

/** Below this an opacity is invisible, so the layer is hidden instead of drawn. */
const MIN_OPACITY = 0.002;

/** The largest device pixel ratio used for snapping, so a broken value cannot blow up sizes. */
const MAX_DPR = 8;

/** How far a scaled edge may sit past a whole device pixel and still count as on it. */
const SNAP_TOLERANCE = 1e-6;

// Class names of the layers inside the shadow root.
const FEED = 'br-feed';
const LAYER = 'br-layer';
const PIXEL = 'br-pixel';
const LCD = 'br-lcd-layer';
const CALM = 'br-calm';
const GRAIN = 'br-grain';
const REVEAL = 'br-reveal';
const COVER = 'br-cover';

/** The IntersectionObserver threshold at which a feed image counts as in the viewport. */
const REVEAL_THRESHOLD = 0.01;

/** The reveal cover's flat fill (LCD pale) and its 1 px drawing front (LCD dark). */
const COVER_FILL = cssColour(LCD_PALETTE.pale);
const COVER_FRONT = cssColour(LCD_PALETTE.dark);

/** The renderer's rules. No gradients, no shadows, no blend modes. */
const PHONE_CSS = [
  `.${FEED} { position: absolute; left: 0; top: 0; width: 0; height: 0; pointer-events: none; }`,
  `.${LAYER} { position: absolute; inset: 0; pointer-events: none; }`,
  `.${PIXEL} { backdrop-filter: url(#${PIXELATE_FILTER_ID}); }`,
  `.${LCD} { backdrop-filter: url(#${LCD_FILTER_ID}); }`,
  `.${REVEAL} { overflow: hidden; }`,
  // The flat placeholder of a picture still arriving; its top border is the drawing front.
  `.${COVER} { position: absolute; left: 0; top: 0; width: 0; height: 0; pointer-events: none; }`,
  `.${COVER} { box-sizing: border-box; background: ${COVER_FILL}; }`,
  `.${COVER} { border-top: 0 solid ${COVER_FRONT}; }`,
  NOISE_CANVAS_CSS,
  // Phone mode reads as a flat LCD: the fixed grain is scaled up with hard pixel edges, like
  // LCD dither, not smoothed like the TV's analog snow (which keeps `image-rendering: auto`).
  `.${GRAIN} .${NOISE_CANVAS_CLASS} { image-rendering: pixelated; }`,
  PANELS_CSS,
  INDICATOR_CSS,
].join('\n');

// ---------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------

/** A value clamped to 0..1, with non-finite values as 0. */
function clamp01(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function finiteBox(box: Box): boolean {
  const fields = [box.left, box.top, box.width, box.height];
  return fields.every((v) => Number.isFinite(v));
}

/**
 * A device pixel ratio fit for snapping.
 *
 * Invariants: pure and never throws; a finite value above 0 is clamped to 0.5..8;
 * anything else gives 1.
 */
export function sanitisePhoneDpr(dpr: number | undefined): number {
  if (typeof dpr !== 'number' || !Number.isFinite(dpr) || dpr <= 0) return 1;
  return Math.min(MAX_DPR, Math.max(0.5, dpr));
}

/**
 * The feed area, in viewport coordinates: the Feed_Region's box intersected with the
 * viewport, with every `avoid` box cut away by `cutAround`, then with every edge moved
 * inwards to the nearest whole device pixel.
 *
 * Invariants:
 * - pure and never throws; `dpr` is sanitised with `sanitisePhoneDpr`;
 * - null when `feed` is null, when `feed` or `viewport` has a non-finite field, or when
 *   nothing with a positive area is left;
 * - otherwise the result lies inside both `feed` and `viewport` (up to 1e-6 device px of
 *   float tolerance), intersects no box in `avoid` (Requirement 13.1), has its edges on
 *   whole device pixels and a width and height above 0;
 * - with no overlapping avoid box and a feed wholly in the viewport on whole device
 *   pixels, the result is the feed box itself;
 * - no field of the result is −0 (`noNegZero`, Requirement 11.7).
 */
export function phoneFeedArea(
  feed: Box | null,
  viewport: Box,
  avoid: readonly Box[],
  dpr: number,
): Box | null {
  if (feed === null || !finiteBox(feed) || !finiteBox(viewport)) return null;
  const left = Math.max(feed.left, viewport.left);
  const top = Math.max(feed.top, viewport.top);
  const right = Math.min(feed.left + Math.max(0, feed.width), viewport.left + viewport.width);
  const bottom = Math.min(feed.top + Math.max(0, feed.height), viewport.top + viewport.height);
  if (!(right > left && bottom > top)) return null;
  const cut = cutAround({ left, top, width: right - left, height: bottom - top }, avoid);
  if (!(cut.width > 0 && cut.height > 0)) return null;
  const d = sanitisePhoneDpr(dpr);
  const inLow = (v: number): number => Math.ceil(v * d - SNAP_TOLERANCE) / d;
  const inHigh = (v: number): number => Math.floor(v * d + SNAP_TOLERANCE) / d;
  const l = inLow(cut.left);
  const t = inLow(cut.top);
  const r = inHigh(cut.left + cut.width);
  const b = inHigh(cut.top + cut.height);
  if (!(r > l && b > t)) return null;
  return noNegZeroBox({ left: l, top: t, width: r - l, height: b - t });
}

/** A number for a CSS filter function, with at most 3 decimals. */
function filterNum(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/**
 * The calm layer's `backdrop-filter` for a look.
 *
 * Invariants: pure and never throws; each quantity is clamped to 0..1 first (non-finite as
 * 0); the parts appear in this order and only when their quantity is above 0:
 * `blur(3 × blur px)` (only from 0.01 px), `grayscale(desaturation)` and
 * `brightness(1 − 0.6 × dimming)`; 'none' when every part is absent, so a normal-mode look
 * (whose calm quantities are 0) filters nothing. The blur stays in 0..3 px and the other
 * factors in 0..1.
 */
export function phoneCalmFilter(look: PhoneLook): string {
  const blurPx = CALM_BLUR_MAX_PX * clamp01(look.blur);
  const desaturation = clamp01(look.desaturation);
  const dimming = clamp01(look.dimming);
  const parts: string[] = [];
  if (blurPx >= 0.01) parts.push(`blur(${filterNum(blurPx)}px)`);
  if (desaturation > 0) parts.push(`grayscale(${filterNum(desaturation)})`);
  if (dimming > 0) parts.push(`brightness(${filterNum(1 - 0.6 * dimming)})`);
  return parts.length === 0 ? 'none' : parts.join(' ');
}

/**
 * Float tolerance when checking that a placed box lies inside the feed area, in CSS px.
 */
const INSIDE_TOLERANCE = 1e-6;

/** True when `inner` lies wholly inside `outer` (edges may touch), up to float tolerance. */
function insideBox(inner: Box, outer: Box): boolean {
  if (!finiteBox(inner) || !finiteBox(outer)) return false;
  return (
    inner.left >= outer.left - INSIDE_TOLERANCE &&
    inner.top >= outer.top - INSIDE_TOLERANCE &&
    inner.left + inner.width <= outer.left + outer.width + INSIDE_TOLERANCE &&
    inner.top + inner.height <= outer.top + outer.height + INSIDE_TOLERANCE
  );
}

/**
 * Keeps a box drawn beside the feed (the calm searching label) inside the feed area.
 *
 * `box` and `area` are in viewport coordinates; `anchored` is true when the renderer has a
 * Feed_Region (or a `screen`) box this frame, even one wholly outside the viewport.
 *
 * Invariants: pure and never throws; null when `box` is null; `box` unchanged when
 * `anchored` is false (no Feed_Region: the viewport is the anchor, Requirement 19.5);
 * otherwise `box` exactly when `area` is not null and `box` lies wholly inside it, else
 * null. So with a Feed_Region nothing is ever drawn outside the part of it that is in
 * the viewport (try-it-page task 26.2).
 */
export function confineToArea(box: Box | null, anchored: boolean, area: Box | null): Box | null {
  if (box === null) return null;
  if (!anchored) return box;
  if (area === null) return null;
  return insideBox(box, area) ? box : null;
}

/**
 * Keeps the Reception_Indicator inside the feed area.
 *
 * `placement` is `indicatorPlacement`'s result (in the Shadow_Host's coordinates),
 * `origin` the host's top-left and `area` the feed area, both in viewport coordinates.
 *
 * Invariants: pure and never throws; null when `placement` is null; `placement` unchanged
 * when `anchored` is false (Requirement 19.5); otherwise null unless `area` is not null and
 * the INDICATOR_WIDTH × INDICATOR_HEIGHT box at the placement lies wholly inside `area`, in
 * which case the same left and top are returned, with `lift` kept only when the box moved
 * up by `lift` is still inside `area` (else 0). So with a Feed_Region the control, raised
 * or not, is never drawn outside the part of it that is in the viewport, and it is hidden
 * when that part is too small or empty (try-it-page task 26.2).
 */
export function confineIndicator(
  placement: IndicatorPlacement | null,
  anchored: boolean,
  area: Box | null,
  origin: IndicatorOrigin,
): IndicatorPlacement | null {
  if (placement === null) return null;
  if (!anchored) return placement;
  if (area === null) return null;
  const box: Box = {
    left: placement.left + origin.left,
    top: placement.top + origin.top,
    width: INDICATOR_WIDTH,
    height: INDICATOR_HEIGHT,
  };
  if (!insideBox(box, area)) return null;
  const lifted: Box = { ...box, top: box.top - placement.lift };
  return insideBox(lifted, area) ? placement : { ...placement, lift: 0 };
}

/** The feed layers a renderer creates. */
export type FeedLayerKind = 'pixel' | 'lcd' | 'calm' | 'grain';

/**
 * The feed layers created at mount, bottom to top.
 *
 * Invariants: pure; with the SVG filters usable, `pixel`, `lcd`, `calm`, `grain`; in the
 * Pixel_Fallback only `calm` and `grain`, so no element ever references a filter that is
 * not used (Requirement 19.3).
 */
export function feedLayerKinds(filterUsable: boolean): readonly FeedLayerKind[] {
  return filterUsable ? ['pixel', 'lcd', 'calm', 'grain'] : ['calm', 'grain'];
}

/** What the feed layers draw at one frame. */
export interface PhoneLayerPlan {
  /** The pixel filter's block size in CSS px, or 0 when the pixel layer is hidden. */
  readonly blockSize: number;
  /** The LCD layer's opacity 0..1; 0 hides it. */
  readonly lcdOpacity: number;
  /** The calm layer's `backdrop-filter`, or 'none' when it is hidden. */
  readonly calmFilter: string;
  /** The grain layer's opacity 0..1; 0 hides it. */
  readonly grainOpacity: number;
}

/**
 * The feed layers' plan for a reading.
 *
 * Invariants:
 * - pure and never throws; reads only the reading, the Calm_Flag and `filterUsable`, so it
 *   reads no clock or storage (Requirement 1.7);
 * - with `filterUsable`, the look is `phoneLook(reading, calm)`: `blockSize` is
 *   `blockSizePx(pixelation)` (0, or 2 to 12 growing with `pixelation`), `lcdOpacity` is
 *   `monochrome`, `calmFilter` is `phoneCalmFilter(look)` and `grainOpacity` is
 *   0.35 × `grain`; in normal mode the calm quantities are 0, so the calm layer is hidden;
 * - without `filterUsable` (the Pixel_Fallback), `blockSize` and `lcdOpacity` are 0 and the
 *   calm layer and grain come from `phoneLook(reading, true)` whatever `calm` is
 *   (Requirement 19.3);
 * - every opacity is in 0..1; at signal 80 and above everything is 0 or 'none'.
 */
export function phoneLayerPlan(
  reading: SignalReading,
  calm: boolean,
  filterUsable: boolean,
): PhoneLayerPlan {
  if (!filterUsable) {
    const treatment = phoneLook(reading, true);
    return {
      blockSize: 0,
      lcdOpacity: 0,
      calmFilter: phoneCalmFilter(treatment),
      grainOpacity: clamp01(GRAIN_OPACITY_SHARE * treatment.grain),
    };
  }
  const look = phoneLook(reading, calm);
  return {
    blockSize: blockSizePx(look.pixelation),
    lcdOpacity: clamp01(look.monochrome),
    calmFilter: phoneCalmFilter(look),
    grainOpacity: clamp01(GRAIN_OPACITY_SHARE * look.grain),
  };
}

/** One reveal cover, in the feed area's own coordinates. */
export interface RevealCover {
  /** The cover's box, relative to the feed area's top-left corner. */
  readonly box: Box;
  /** True when the cover's top edge (the drawing front) is inside the feed area. */
  readonly front: boolean;
}

/**
 * Where the reveal cover goes over one image: the bottom `coverPx` of the image's box
 * (so the picture shows from the top down), with every edge moved outwards to a whole
 * device pixel, then clipped to the feed area.
 *
 * Invariants:
 * - pure and never throws; `dpr` is sanitised with `sanitisePhoneDpr`;
 * - null when any field of `image` or `area` is not finite, when `coverPx` is not finite
 *   or not above 0, when the image box has no area, or when nothing is left after clipping;
 * - `coverPx` is capped at the image height, so the cover never reaches above the image
 *   (up to the outward snap of under one device pixel);
 * - the box (offset by `area`'s corner) lies inside `area`, has a width and height above
 *   0 and, for an `area` on whole device pixels, has its edges on whole device pixels;
 * - the cover's bottom edge is the image's bottom edge snapped outwards, unless clipped;
 * - `front` is true exactly when the snapped top edge is not cut off by the area.
 */
export function revealCoverBox(
  image: Box,
  coverPx: number,
  area: Box,
  dpr: number,
): RevealCover | null {
  if (!finiteBox(image) || !finiteBox(area)) return null;
  if (!Number.isFinite(coverPx) || coverPx <= 0) return null;
  if (!(image.width > 0 && image.height > 0)) return null;
  const d = sanitisePhoneDpr(dpr);
  const outLow = (v: number): number => Math.floor(v * d + SNAP_TOLERANCE) / d;
  const outHigh = (v: number): number => Math.ceil(v * d - SNAP_TOLERANCE) / d;
  const height = Math.min(coverPx, image.height);
  const bottomEdge = image.top + image.height;
  const sLeft = outLow(image.left);
  const sTop = outLow(bottomEdge - height);
  const sRight = outHigh(image.left + image.width);
  const sBottom = outHigh(bottomEdge);
  const left = Math.max(sLeft, area.left);
  const top = Math.max(sTop, area.top);
  const right = Math.min(sRight, area.left + area.width);
  const bottom = Math.min(sBottom, area.top + area.height);
  if (!(right > left && bottom > top)) return null;
  const box: Box = noNegZeroBox({
    left: left - area.left,
    top: top - area.top,
    width: right - left,
    height: bottom - top,
  });
  return { box, front: sTop >= area.top };
}

// ---------------------------------------------------------------------------------------
// DOM side
// ---------------------------------------------------------------------------------------

/** An opacity as a short CSS number. */
function opacityValue(value: number): string {
  return String(Math.round(clamp01(value) * 1000) / 1000);
}

/** A CSS length in px with at most 4 decimals. */
function cssPx(value: number): string {
  return `${Math.round(value * 10000) / 10000}px`;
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
interface PhoneFrame {
  readonly nowMs: number;
  readonly input: FrameInput;
  /** `phoneLook(reading, calm)`: bars, reveal, searching and No_Service. */
  readonly look: PhoneLook;
  readonly plan: PhoneLayerPlan;
  /** The feed area in the host's coordinates, or null when no feed layer is drawn. */
  readonly area: Box | null;
  /** The feed area in viewport coordinates, or null. */
  readonly areaInViewport: Box | null;
  /** The Feed_Region while it is connected, else null. */
  readonly feed: HTMLElement | null;
  readonly viewport: Box;
  readonly dpr: number;
  /**
   * Where the Reception_Indicator goes (`indicatorPlacement`), or null when it is not shown
   * this frame (`showControl` false, or no spot clear of navigation).
   */
  readonly indicator: IndicatorPlacement | null;
  /**
   * Where the calm searching label would go (`calmLabelBox` beside the indicator), in the
   * host's coordinates, or null when the indicator is not shown or no spot is clear.
   */
  readonly calmLabel: Box | null;
}

/**
 * One piece of the overlay. `read` (optional) runs in the read phase of every drawn frame,
 * after the shared boxes are measured, and may only read the Host_DOM; `update` runs in
 * the write phase of every drawn frame and may only write to our own nodes; `idle` runs
 * when the renderer goes idle and the host is detached; `dispose` runs once on destroy.
 */
interface PhonePart {
  read?(frame: PhoneReadInput): void;
  update(frame: PhoneFrame): void;
  idle(): void;
  dispose(): void;
}

/** What a part's read phase gets. */
interface PhoneReadInput {
  readonly nowMs: number;
  readonly look: PhoneLook;
  /** The Feed_Region while it is connected, else null. */
  readonly feed: HTMLElement | null;
}

/** Where parts put their elements. */
interface PartSlots {
  readonly doc: Document;
  readonly writer: StyleWriter;
  /** Adds a layer to the feed area, above every layer added before it. */
  insertFeedLayer(el: HTMLElement): void;
  /**
   * Adds a control (the Raise_Phone_Control, task 17.5) or a label to the shadow root,
   * beside the `aria-hidden` wrapper, so it can take pointer events and focus.
   */
  addControl(el: HTMLElement): void;
  /**
   * Adds an element inside the `aria-hidden` wrapper, above the feed area, positioned in
   * the host's coordinates (the calm searching label).
   */
  addLayer(el: HTMLElement): void;
}

function layerEl(doc: Document, className: string): HTMLDivElement {
  return createEl(doc, 'div', { className: `${LAYER} ${className}` });
}

/**
 * The pixel and LCD layers (Requirements 4.6, 4.7). Built only when the SVG filters are
 * usable. The block size goes to the shared filter, whose attributes change only when the
 * block size does.
 *
 * Both are appended to the feed area in this order, after the `<svg>` with the filters is
 * in the shadow root, so the LCD layer paints above the pixel layer and its backdrop holds
 * the blocks. The LCD opacity goes on the LCD layer itself (never on an ancestor, which
 * would become the Backdrop Root), to three decimals, on every frame its value changes.
 * The layer blends the four-tone palette over the colour picture at that opacity, so at
 * 0.5 about half of each hue is still showing; `monochrome` reaches 0.8 by signal 30 for
 * the palette to read plainly.
 */
function createFilterPart(slots: PartSlots, filters: PhoneFilters): PhonePart {
  const { doc, writer } = slots;
  const pixel = layerEl(doc, PIXEL);
  const lcd = layerEl(doc, LCD);
  for (const el of [pixel, lcd]) {
    writer.show(el, false);
    slots.insertFeedLayer(el);
  }
  const hideAll = (): void => {
    writer.show(pixel, false);
    writer.show(lcd, false);
  };
  return {
    update(f) {
      if (f.area === null) {
        hideAll();
        return;
      }
      const block = f.plan.blockSize;
      if (block >= 2) filters.setBlockSize(block);
      writer.show(pixel, block >= 2);
      const lcdOpacity = clamp01(f.plan.lcdOpacity);
      if (lcdOpacity > MIN_OPACITY) writer.set(lcd, 'opacity', opacityValue(lcdOpacity));
      writer.show(lcd, lcdOpacity > MIN_OPACITY);
    },
    idle: hideAll,
    dispose() {},
  };
}

/**
 * The calm layer and the fixed grain (Requirements 19.2, 19.3): the calm treatment in
 * Calm_Mode, and the Pixel_Fallback in normal mode when the SVG filters are not usable.
 * The grain is drawn once (`drawGrain`) and never changes between frames.
 */
function createCalmPart(slots: PartSlots, noise: NoiseLayer): PhonePart {
  const { doc, writer } = slots;
  const calm = layerEl(doc, CALM);
  const grain = layerEl(doc, GRAIN);
  grain.appendChild(noise.canvas);
  for (const el of [calm, grain]) {
    writer.show(el, false);
    slots.insertFeedLayer(el);
  }
  return {
    update(f) {
      const area = f.area;
      if (area === null) {
        writer.show(calm, false);
        writer.show(grain, false);
        return;
      }
      const filter = f.plan.calmFilter;
      if (filter !== 'none') writer.set(calm, 'backdrop-filter', filter);
      writer.show(calm, filter !== 'none');
      const grainOpacity = clamp01(f.plan.grainOpacity);
      if (grainOpacity > MIN_OPACITY) {
        noise.drawGrain(f.nowMs, area.width, area.height);
        writer.set(grain, 'opacity', opacityValue(grainOpacity));
        writer.show(grain, true);
      } else {
        writer.show(grain, false);
      }
    },
    idle() {
      writer.show(calm, false);
      writer.show(grain, false);
      noise.release();
    },
    dispose() {
      noise.release();
    },
  };
}

/**
 * The Reception_Indicator / Raise_Phone_Control as a part (Requirements 9.11, 10.1 to 10.5,
 * 20.1 to 20.4). It is shown only while the frame's `showControl` is set and
 * `indicatorPlacement` found a spot clear of navigation, with the Displayed_Reading's
 * `bars` filled; the step-up after a use follows the frame's Calm_Flag. Idle hides it.
 */
function createIndicatorPart(control: ReceptionIndicator): PhonePart {
  return {
    update(f) {
      control.update({
        placement: f.indicator,
        shown: f.input.showControl,
        calm: f.input.calm,
        bars: f.look.bars,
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

/** An image that entered the viewport, waiting for the next frame's clock. */
interface RevealSighting {
  readonly key: number;
  readonly el: Element;
  readonly big: boolean;
}

/**
 * The image reveal covers (Requirements 21.1 to 21.4). Each image element gets a numeric
 * key through a WeakMap. Images are found with `findImages(feed)` once when a feed is
 * watched and again whenever the MutationObserver on the feed reports added nodes, and are
 * watched by an IntersectionObserver on the viewport. A first sighting is kept until the
 * next frame and noted there with the frame's clock (`noteVisible`); a sighting while the
 * renderer is idle is noted as seen with no reveal, so images shown at stage 0 never
 * reveal later. Each frame the read phase reads the boxes of the active reveals only; the
 * write phase places one pooled flat cover per reveal over the bottom `revealCoverPx` of
 * the image, clipped to the feed area, with a 1 px dark drawing front on its top edge.
 * When `revealMs` drops to 0, `pruneDone` ends every reveal and all covers go at once.
 * Both observers only read the Host_DOM; neither adds attributes, classes or styles to it.
 */
function createRevealPart(
  slots: PartSlots,
  findImages: (feed: HTMLElement) => readonly HTMLImageElement[],
  initialFeed: HTMLElement | null,
  guard: ErrorGuard,
): PhonePart {
  const { doc, writer } = slots;
  const layer = layerEl(doc, REVEAL);
  writer.show(layer, false);
  slots.insertFeedLayer(layer);

  const keys = new WeakMap<Element, number>();
  let nextKey = 1;
  let observed = new WeakSet<Element>();
  let tracker: RevealTracker = emptyRevealTracker();
  let pending: RevealSighting[] = [];
  const activeEls = new Map<number, Element>();
  const boxes = new Map<number, Box>();
  const pool: HTMLDivElement[] = [];
  let idleNow = false;
  let watchedFeed: HTMLElement | null = null;

  const onIntersect = (entries: readonly IntersectionObserverEntry[]): void => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      const key = keys.get(el);
      if (key === undefined) continue;
      io?.unobserve(el);
      if (idleNow) {
        tracker = noteVisible(tracker, key, 0, 0, false);
        continue;
      }
      const r = entry.boundingClientRect;
      const big = r.width >= REVEAL_MIN_IMAGE_PX && r.height >= REVEAL_MIN_IMAGE_PX;
      pending.push({ key, el, big });
    }
  };

  const scan = (feed: HTMLElement): void => {
    const watcher = io;
    if (watcher === null) return;
    for (const img of findImages(feed)) {
      if (observed.has(img)) continue;
      let key = keys.get(img);
      if (key === undefined) {
        key = nextKey;
        nextKey += 1;
        keys.set(img, key);
      }
      if (tracker.seen.has(key)) continue;
      observed.add(img);
      watcher.observe(img);
    }
  };

  const onMutate = (records: readonly MutationRecord[]): void => {
    if (watchedFeed === null) return;
    if (records.some((r) => r.addedNodes.length > 0)) scan(watchedFeed);
  };

  const view = doc.defaultView;
  let io: IntersectionObserver | null = null;
  let mo: MutationObserver | null = null;
  if (
    view !== null &&
    typeof view.IntersectionObserver === 'function' &&
    typeof view.MutationObserver === 'function'
  ) {
    io = new view.IntersectionObserver(guard.wrap(onIntersect), {
      root: null,
      threshold: REVEAL_THRESHOLD,
    });
    mo = new view.MutationObserver(guard.wrap(onMutate));
  }

  /** Watches `feed`, dropping the old feed's observations when the feed was replaced. */
  const watch = (feed: HTMLElement | null): void => {
    if (feed === watchedFeed) return;
    mo?.disconnect();
    io?.disconnect();
    observed = new WeakSet<Element>();
    watchedFeed = feed;
    const watcher = mo;
    if (feed === null || watcher === null) return;
    watcher.observe(feed, { childList: true, subtree: true });
    scan(feed);
  };
  watch(initialFeed);

  const coverAt = (i: number): HTMLDivElement => {
    const existing = pool[i];
    if (existing !== undefined) return existing;
    const el = createEl(doc, 'div', { className: COVER });
    writer.show(el, false);
    layer.appendChild(el);
    pool.push(el);
    return el;
  };

  const hideFrom = (first: number): void => {
    for (let i = first; i < pool.length; i += 1) {
      const el = pool[i];
      if (el !== undefined) writer.show(el, false);
    }
  };

  const dropActive = (): void => {
    for (const key of activeEls.keys()) {
      if (!tracker.active.has(key)) activeEls.delete(key);
    }
  };

  return {
    read(r) {
      idleNow = false;
      watch(r.feed);
      const revealMs = r.look.revealMs;
      for (const s of pending) {
        const wasActive = tracker.active.has(s.key);
        tracker = noteVisible(tracker, s.key, r.nowMs, revealMs, s.big);
        if (!wasActive && tracker.active.has(s.key)) activeEls.set(s.key, s.el);
      }
      pending = [];
      tracker = pruneDone(tracker, r.nowMs, revealMs);
      dropActive();
      boxes.clear();
      for (const [key, el] of activeEls) {
        if (el.isConnected) boxes.set(key, boxOf(el));
      }
    },
    update(f) {
      const area = f.areaInViewport;
      // Calm_Mode shows no reveal covers: its revealMs is 0, and this holds on the very
      // frame the Calm_Flag turns on (Requirement 5.3).
      if (f.input.calm || f.area === null || area === null || activeEls.size === 0) {
        hideFrom(0);
        writer.show(layer, false);
        return;
      }
      let used = 0;
      for (const [key, start] of tracker.active) {
        const box = boxes.get(key);
        if (box === undefined) continue;
        const coverPx = revealCoverPx(box.height, f.nowMs - start, f.look.revealMs);
        const cover = revealCoverBox(box, coverPx, area, f.dpr);
        if (cover === null) continue;
        const el = coverAt(used);
        used += 1;
        writer.set(el, 'left', cssPx(cover.box.left));
        writer.set(el, 'top', cssPx(cover.box.top));
        writer.set(el, 'width', cssPx(cover.box.width));
        writer.set(el, 'height', cssPx(cover.box.height));
        writer.set(el, 'border-top-width', cover.front ? '1px' : '0px');
        writer.show(el, true);
      }
      hideFrom(used);
      writer.show(layer, used > 0);
    },
    idle() {
      idleNow = true;
      for (const s of pending) tracker = noteVisible(tracker, s.key, 0, 0, false);
      pending = [];
      tracker = pruneDone(tracker, 0, 0);
      activeEls.clear();
      boxes.clear();
      hideFrom(0);
      writer.show(layer, false);
    },
    dispose() {
      mo?.disconnect();
      io?.disconnect();
      watchedFeed = null;
      pending = [];
      activeEls.clear();
      boxes.clear();
    },
  };
}

function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

/**
 * The Searching_Panel and the No_Service_Panel (Requirements 22.1 to 22.4, 7.1, 7.2): two
 * feed layers above the reveal covers, the No_Service_Panel on top. Each frame
 * `stepPanels` steps both Flash_Guards from the Displayed_Reading's look, the Calm_Flag,
 * the Seed and the frame time; each panel is drawn at its guard's 300 ms `fadeOpacity`
 * over the feed area, which has navigation cut away. With no feed area neither is wanted,
 * so they fade out. Idle hides both and starts fresh guards.
 */
function createPanelPart(slots: PartSlots, seed: number): PhonePart {
  const searching = createPhonePanel(slots.doc, 'searching');
  const noService = createPhonePanel(slots.doc, 'noService');
  slots.insertFeedLayer(searching.el);
  slots.insertFeedLayer(noService.el);
  let state: PanelState = startPanels();
  return {
    update(f) {
      const step = stepPanels(state, {
        look: f.look,
        calm: f.input.calm,
        seed,
        nowMs: f.nowMs,
        hasArea: f.area !== null,
      });
      state = step.state;
      searching.update({ area: f.area, opacity: step.searchingOpacity, dpr: f.dpr });
      noService.update({ area: f.area, opacity: step.noServiceOpacity, dpr: f.dpr });
    },
    idle() {
      state = startPanels();
      searching.hide();
      noService.hide();
    },
    dispose() {
      searching.dispose();
      noService.dispose();
    },
  };
}

/**
 * The calm searching label (Requirement 5.7): in Calm_Mode at stage 4 the static SEARCHING
 * plate beside the Reception_Indicator takes the Searching_Panel's place. Each frame
 * `stepCalmLabel` steps its Flash_Guard from the look, the Calm_Flag and whether
 * `calmLabelBox` found a spot, and the plate is drawn at the guard's 300 ms fade. It is
 * inside the `aria-hidden` wrapper, so it carries no name and takes no pointer events.
 * Idle hides it and starts a fresh guard.
 */
function createCalmLabelPart(slots: PartSlots, layout: CalmLabelLayout): PhonePart {
  const label = createCalmLabel(slots.doc, layout);
  slots.addLayer(label.el);
  let state: FlashGuard = startGuard();
  return {
    update(f) {
      const step = stepCalmLabel(state, {
        look: f.look,
        calm: f.input.calm,
        placed: f.calmLabel !== null,
        nowMs: f.nowMs,
      });
      state = step.state;
      label.update({ box: f.calmLabel, opacity: step.opacity, dpr: f.dpr });
    },
    idle() {
      state = startGuard();
      label.hide();
    },
    dispose() {
      label.dispose();
    },
  };
}

/** A handle that does nothing, for a renderer that could not be built. */
function inertHandle(): RendererHandle {
  return { wake() {}, destroy() {} };
}

/**
 * Mounts the Phone_Renderer.
 *
 * Invariants:
 * - adds exactly one node to the Host_DOM, a `bad-reception-phone` Shadow_Host with
 *   `position: fixed; inset: 0` (and `options.zIndex` when given) at the end of `mount`;
 *   it is attached only on frames that are not idle and detached on the first idle frame,
 *   so stage 0 draws nothing and adds no node (Requirements 12.1, 12.6, 12.7, 19.1);
 * - draws at most once per animation frame, through `options.env`; the loop stops at idle
 *   and while the document is hidden, and `wake` restarts it (Requirements 25.2 to 25.5);
 * - each frame reads every box first (the Feed_Region's box, the viewport, the
 *   Navigation_Element boxes from `avoid()`, the host's origin, the
 *   device pixel ratio), then decides from `phoneLayerPlan(frame.reading, frame.calm,
 *   usable)` only, then writes; the feed area is `phoneFeedArea`, so a scroll, move or
 *   resize is followed on the next frame and no layer covers navigation (Requirements 1.7,
 *   8.5, 13.1, 19.4); with no Feed_Region, a disconnected one or an empty feed area, no
 *   feed layer is shown (19.5);
 * - `usable` is `pixelFilterUsable(shadow.root, options.pixelFilter)`, decided once at
 *   mount after the `<svg>` with `br-pixelate` and `br-lcd` is in the shadow root (it is not
 *   built at all when `options.pixelFilter` is `false`); when it is false that `<svg>` is
 *   removed, the pixel and LCD layers are never created and the calm layer is filled from
 *   `phoneLook(reading, true)` (19.3, 19.7); when true the `<svg>` stays inside the shadow
 *   root, so the filters apply only through our own elements (19.2);
 * - no ancestor of a backdrop layer carries `opacity` below 1, `filter`, `mask`,
 *   `mix-blend-mode`, `will-change` or a transform; every layer is inside the `aria-hidden`
 *   wrapper with `pointer-events: none`; no gradient, shadow or blend mode is used
 *   (Requirements 4.5, 12.5, 13.2);
 * - the Reception_Indicator, a `button` named "Raise phone", is the one element outside
 *   the wrapper and the one that takes pointer events; it is shown only while
 *   `showControl` is set and `indicatorPlacement` finds a spot clear of every `avoid()`
 *   box, with `phoneLook(reading, calm).bars` filled, and each click on it calls
 *   `options.onUse(event.timeStamp)` once (Requirements 9.11, 10.1 to 10.5, 20.1 to 20.4);
 *   with a Feed_Region or `screen` box it is shown only wholly inside the feed area, so
 *   it is hidden while that box is out of the viewport (`confineIndicator`);
 * - styles are written only when their value changes; the Feed_Region and every other
 *   Host_DOM node are only read from;
 * - feed images (`options.images(feed)`, once when the feed is watched and on every
 *   MutationObserver batch with added nodes) are watched by an IntersectionObserver on the
 *   viewport; a first sighting is noted at the next frame's time with `noteVisible`, so
 *   each element reveals at most once per mount; covers follow the image boxes every
 *   frame, are clipped to the feed area and all go when `revealMs` is 0; a replaced or
 *   disconnected Feed_Region is unwatched and the new one watched; both observers only
 *   read and are disconnected on destroy (Requirements 21.1 to 21.4);
 * - the No_Service_Panel shows while `noService` is true and the Searching_Panel while
 *   `dutySchedule(seed, searchingShare, t, 6000)` says showing, the Calm_Flag is false and
 *   `noService` is false; each goes through its own Flash_Guard and fades over 300 ms, and
 *   both fill the feed area only, so no Navigation_Element is covered (Requirements 7.1,
 *   7.2, 22.1 to 22.4);
 * - in Calm_Mode no reveal cover shows and the Searching_Panel never shows; at stage 4 the
 *   calm searching label shows beside the indicator at a `calmLabelBox` spot clear of
 *   every `avoid()` box, through its own Flash_Guard, and is hidden at once when no such
 *   spot exists; it is inside the `aria-hidden` wrapper and holds no DOM text
 *   (Requirements 5.3, 5.7, 24.1);
 * - any throw in a frame destroys the renderer and calls `options.onError` once, with no
 *   log; `destroy` is idempotent and stops the loop, removes the host and frees the grain
 *   canvas (Requirements 11.2, 11.5, 11.6). A renderer that cannot be built calls `onError`
 *   and returns a handle that does nothing.
 */
export function mountPhoneRenderer(options: PhoneRendererOptions): RendererHandle {
  try {
    return buildPhoneRenderer(options);
  } catch {
    try {
      options.onError?.();
    } catch {
      // Swallowed: the Effects never raise an uncaught error or log.
    }
    return inertHandle();
  }
}

function buildPhoneRenderer(options: PhoneRendererOptions): RendererHandle {
  const { mount, env, seed } = options;
  const doc = mount.ownerDocument;

  const shadow: ShadowHost = createShadowHost(doc, {
    tagName: PHONE_HOST_TAG,
    position: 'fixed',
    css: PHONE_CSS,
    zIndex: options.zIndex,
    mount,
  });

  const writer = createStyleWriter();

  // The filters sit in the same shadow root as the layers that reference them. They are
  // built first, so the Pixel_Filter_Check can resolve both ids in that root; when the
  // check fails, our own <svg> is removed again and the Pixel_Fallback is used (19.3, 19.7).
  // With the fixture's override `false` the check cannot pass, so nothing is built.
  const built = options.pixelFilter === false ? null : createPhoneFilters(doc);
  if (built !== null) shadow.layers.appendChild(built.svg);
  const usable = built !== null && pixelFilterUsable(shadow.root, options.pixelFilter);
  if (built !== null && !usable) built.svg.remove();
  const filters = usable ? built : null;

  const feedEl = createEl(doc, 'div', { className: FEED });
  writer.show(feedEl, false);
  shadow.layers.appendChild(feedEl);

  const slots: PartSlots = {
    doc,
    writer,
    insertFeedLayer: (el) => {
      feedEl.appendChild(el);
    },
    addControl: (el) => {
      shadow.root.appendChild(el);
    },
    addLayer: (el) => {
      shadow.layers.appendChild(el);
    },
  };

  // The grain is opaque greys, shown at 0.35 × grain over the feed.
  const noise = createNoiseLayer(doc, seed, () => env.isVisible(), 'grey');

  let destroyed = false;
  const disposer = createDisposer();
  const destroy = (): void => {
    if (destroyed) return;
    destroyed = true;
    disposer.dispose();
  };
  const guard = createErrorGuard(destroy, options.onError);

  // Parts in stacking order.
  const parts: PhonePart[] = [];
  for (const kind of feedLayerKinds(usable)) {
    if (kind === 'pixel' && filters !== null) parts.push(createFilterPart(slots, filters));
    if (kind === 'calm') parts.push(createCalmPart(slots, noise));
    // 'lcd' is built with 'pixel', and 'grain' with 'calm'.
  }

  // The image reveal covers sit above the filter and calm layers (Requirement 21).
  const initialFeed = options.feed !== null && options.feed.isConnected ? options.feed : null;
  parts.push(createRevealPart(slots, options.images, initialFeed, guard));

  // The Searching and No_Service panels sit above the reveal covers (Requirement 22).
  parts.push(createPanelPart(slots, seed));

  // The calm searching label sits in the wrapper above the feed area, beside the indicator.
  const labelLayout = calmLabelLayout();
  parts.push(createCalmLabelPart(slots, labelLayout));

  // The Reception_Indicator is the Raise_Phone_Control: the one focusable, pointer-taking
  // element, on the shadow root beside the aria-hidden wrapper, so it stacks above every
  // feed layer. Its uses go straight to the caller with the event's time stamp.
  const indicator = createReceptionIndicator({
    doc,
    guard,
    onUse: (nowMs) => options.onUse(nowMs),
  });
  slots.addControl(indicator.el);
  parts.push(createIndicatorPart(indicator));

  disposer.add(() => shadow.detach());
  for (const part of parts) disposer.add(() => part.dispose());

  /** The read phase: the feed area, the navigation boxes and the host's origin. */
  const measure = (): {
    readonly feed: HTMLElement | null;
    readonly viewport: Box;
    readonly dpr: number;
    readonly navs: readonly Box[];
    readonly origin: IndicatorOrigin;
    readonly anchored: boolean;
    readonly areaInViewport: Box | null;
    readonly area: Box | null;
  } => {
    const dpr = sanitisePhoneDpr(doc.defaultView?.devicePixelRatio);
    const viewport = env.viewport();
    const navs = options.avoid();
    // A fixed host normally sits at the viewport's origin; a container with a transform or
    // containment on the try-it page could move it, so its own box is used once attached.
    const hostBox = shadow.isAttached() ? boxOf(shadow.host) : null;
    const origin: IndicatorOrigin =
      hostBox === null ? { left: 0, top: 0 } : { left: hostBox.left, top: hostBox.top };
    const feed = options.feed !== null && options.feed.isConnected ? options.feed : null;
    // With `screen` given (device-frame 5.4) its box replaces the Feed_Region's box.
    const feedBox =
      options.screen !== undefined ? options.screen() : feed === null ? null : boxOf(feed);
    // Anchored: there is a Feed_Region (or Screen) box, in the viewport or not, so nothing
    // may be drawn outside its visible part (try-it-page task 26.2).
    const base = { feed, viewport, dpr, navs, origin, anchored: feedBox !== null };
    if (feedBox === null) return { ...base, areaInViewport: null, area: null };
    const areaInViewport = phoneFeedArea(feedBox, viewport, navs, dpr);
    if (areaInViewport === null) return { ...base, areaInViewport, area: null };
    const area: Box = {
      left: areaInViewport.left - origin.left,
      top: areaInViewport.top - origin.top,
      width: areaInViewport.width,
      height: areaInViewport.height,
    };
    return { ...base, areaInViewport, area };
  };

  const goIdle = (): void => {
    for (const part of parts) part.idle();
    writer.show(feedEl, false);
    shadow.detach();
  };

  const step = (nowMs: number): boolean => {
    const input = options.frame(nowMs);
    if (input.idle) {
      goIdle();
      return false;
    }

    // Read.
    const measured = measure();
    const look = phoneLook(input.reading, input.calm);
    // Each part's own reads (the active reveals' image boxes), before any write.
    const readInput: PhoneReadInput = { nowMs, look, feed: measured.feed };
    for (const part of parts) part.read?.(readInput);

    // Decide.
    const plan = phoneLayerPlan(input.reading, input.calm, usable);
    // At the top right of the feed area, or of the viewport with no Feed_Region (19.5). With
    // a Feed_Region it is kept inside the feed area's visible part, or hidden (task 26.2).
    const origin = measured.origin;
    const indicatorBox = input.showControl
      ? confineIndicator(
          indicatorPlacement(
            measured.areaInViewport,
            measured.navs,
            measured.viewport,
            origin,
            measured.dpr,
          ),
          measured.anchored,
          measured.areaInViewport,
          origin,
        )
      : null;
    // Beside the indicator's unraised box; worked out in normal mode too, so the label
    // keeps its spot while it fades out after the Calm_Flag turns off.
    const labelInViewport = confineToArea(
      indicatorBox === null
        ? null
        : calmLabelBox(
            {
              left: indicatorBox.left + origin.left,
              top: indicatorBox.top + origin.top,
              width: INDICATOR_WIDTH,
              height: INDICATOR_HEIGHT,
            },
            measured.navs,
            measured.viewport,
            labelLayout.width,
            labelLayout.height,
            measured.dpr,
          ),
      measured.anchored,
      measured.areaInViewport,
    );
    const calmLabel: Box | null =
      labelInViewport === null
        ? null
        : {
            ...labelInViewport,
            left: labelInViewport.left - origin.left,
            top: labelInViewport.top - origin.top,
          };

    // Write.
    shadow.attach();
    const area = measured.area;
    if (area === null) {
      writer.show(feedEl, false);
    } else {
      writer.set(feedEl, 'left', cssPx(area.left));
      writer.set(feedEl, 'top', cssPx(area.top));
      writer.set(feedEl, 'width', cssPx(area.width));
      writer.set(feedEl, 'height', cssPx(area.height));
      writer.show(feedEl, true);
    }

    const frame: PhoneFrame = {
      nowMs,
      input,
      look,
      plan,
      area,
      areaInViewport: measured.areaInViewport,
      feed: measured.feed,
      viewport: measured.viewport,
      dpr: measured.dpr,
      indicator: indicatorBox,
      calmLabel,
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
        loop.wake();
      });
    },
    destroy,
  };
}
