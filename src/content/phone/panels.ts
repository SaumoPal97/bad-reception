/**
 * The Searching_Panel and the No_Service_Panel: the standby screen of a 1990s handset that
 * has lost its network, laid over the feed area (Requirement 22).
 *
 * Each panel is an opaque flat LCD-pale (#C4CCAE) fill of the whole feed area with its
 * Message centred in LCD dark (#2B3326). The Searching_Panel reads SEARCHING under a
 * small signal glyph row (a pixel antenna and one filled bar of five); the No_Service_Panel
 * reads NO_SERVICE under the same row with every bar empty. The lettering comes only from
 * the Bitmap_Font (`textBitmap`): the bits are painted once with `fillRect` into a canvas
 * at one canvas pixel per font pixel, and the canvas is shown at a whole-number CSS scale
 * (3×, 2× below 360 px wide, stepping down to 2× then 1× when the message does not fit)
 * with `image-rendering: pixelated`, at a position snapped to whole device pixels, so the
 * type stays hard-edged (Requirements 4.5, 22.3, 23.1). No DOM text is set at all: the
 * Message exists only as canvas pixels (Requirement 24.1).
 *
 * The panels are feed layers inside the `aria-hidden` wrapper, so they are hidden from
 * assistive technology, take no pointer events (the feed beneath stays scrollable and
 * clickable) and cover only the feed area, which already has every Navigation_Element cut
 * away (Requirement 22.4). Each has its own Flash_Guard (`stepPanels`), so every change is
 * at least 500 ms after the last and is faded over 300 ms (Requirements 7.1, 7.2). Flat
 * colours only: no gradients, no shadows, no blend modes. Nothing here logs or touches a
 * Host_DOM node.
 *
 * In Calm_Mode the Searching_Panel never shows. At stage 4 the calm searching label takes
 * its place (Requirement 5.7): a small flat LCD-pale plate, CALM_LABEL_HEIGHT_PX (24) tall
 * with a 1 px LCD-dark border, holding SEARCHING from the Bitmap_Font at 2× in LCD dark,
 * set immediately left of the Reception_Indicator, or below it when the left spot would
 * leave the viewport or cover a Navigation_Element (`calmLabelBox`). It is static: it only
 * appears and disappears, through its own Flash_Guard's 300 ms fade (`stepCalmLabel`), and
 * never moves on its own. It sits inside the `aria-hidden` wrapper, takes no pointer
 * events, and carries no DOM text.
 */

import { GLYPH_HEIGHT, textBitmap, type TextBitmap } from '../shared/bitmap-font';
import { cssColour } from '../shared/colour';
import { createEl, setStyle } from '../shared/dom';
import {
  FADE_MS,
  fadeOpacity,
  guardStep,
  startGuard,
  type FlashGuard,
} from '../shared/flash-guard';
import { intersects, type Box } from '../shared/layout';
import { NO_SERVICE, SEARCHING } from '../shared/messages';
import { LCD_PALETTE } from '../shared/palette';
import { dutySchedule } from '../shared/schedule';
import type { PhoneLook } from './look';

/** The panel's class name. */
export const PANEL_CLASS = 'br-panel';

/** The class name of the panel's lettering canvas. */
export const PANEL_TEXT_CLASS = 'br-panel-text';

/** The Searching_Panel's Schedule base period, in ms (design: Panels). */
export const SEARCHING_BASE_PERIOD_MS = 6000;

/** Below this feed-area width, in CSS px, the panels start at 2× instead of 3×. */
export const PANEL_NARROW_PX = 360;

/** The clear margin, in CSS px, kept on every side of the lettering when choosing a scale. */
export const PANEL_MARGIN_PX = 8;

/** Blank font-pixel rows between the signal glyph row and the Message. */
export const PANEL_ROW_GAP = 4;

/** Bars in the signal glyph row, as in the Reception_Indicator. */
export const SIGNAL_GLYPH_BARS = 5;

/** The glyph's antenna: 5 font pixels wide, a forked tip on a 1 px mast. */
const ANTENNA_W = 5;
/** Blank columns between the antenna and the first bar. */
const ANTENNA_GAP = 2;
/** Each bar's width, and the gap between bars, in font pixels. */
const BAR_W = 3;
const BAR_GAP = 1;

/** The signal glyph's height in font pixels: the tallest bar, 3 + 2 × 4. */
export const SIGNAL_GLYPH_HEIGHT = 11;

/** The signal glyph's width in font pixels. */
export const SIGNAL_GLYPH_WIDTH =
  ANTENNA_W + ANTENNA_GAP + SIGNAL_GLYPH_BARS * BAR_W + (SIGNAL_GLYPH_BARS - 1) * BAR_GAP;

/** Below this an opacity is invisible, so the panel is hidden instead of drawn. */
const MIN_OPACITY = 0.002;

/** The largest device pixel ratio used for snapping. */
const MAX_DPR = 8;

/** The calm searching label's plate class, and the class of its lettering canvas. */
export const CALM_LABEL_CLASS = 'br-calm-label';
export const CALM_LABEL_TEXT_CLASS = 'br-calm-label-text';

/** The calm searching label's height, in CSS px. */
export const CALM_LABEL_HEIGHT_PX = 24;

/** The calm searching label's lettering scale: CSS px per font pixel. */
export const CALM_LABEL_SCALE = 2;

/** The plate's border, in CSS px. */
export const CALM_LABEL_BORDER_PX = 1;

/** Clear space between the border and the lettering on the left and right, in CSS px. */
export const CALM_LABEL_PAD_X_PX = 4;

/**
 * The gap between the label and the Reception_Indicator, in CSS px: wider than the
 * indicator's 4 px focus ring (2 px outline, 2 px offset), so the ring stays visible.
 */
export const CALM_LABEL_GAP_PX = 6;

const DARK = cssColour(LCD_PALETTE.dark);
const PALE = cssColour(LCD_PALETTE.pale);

/** The panels' rules, added to the Phone_Renderer's sheet. Flat fills, no radius or shadow. */
export const PANELS_CSS = [
  `.${PANEL_CLASS} { position: absolute; inset: 0; overflow: hidden; pointer-events: none; ` +
    `background: ${PALE}; border: 0; border-radius: 0; box-shadow: none; }`,
  `.${PANEL_TEXT_CLASS} { position: absolute; left: 0; top: 0; width: 0; height: 0; ` +
    'display: block; image-rendering: pixelated; pointer-events: none; }',
  `.${CALM_LABEL_CLASS} { position: absolute; left: 0; top: 0; width: 0; height: 0; ` +
    `box-sizing: border-box; overflow: hidden; pointer-events: none; background: ${PALE}; ` +
    `border: ${CALM_LABEL_BORDER_PX}px solid ${DARK}; border-radius: 0; box-shadow: none; }`,
  `.${CALM_LABEL_TEXT_CLASS} { position: absolute; left: 0; top: 0; width: 0; height: 0; ` +
    'display: block; image-rendering: pixelated; pointer-events: none; }',
].join('\n');

/** Which panel. */
export type PanelKind = 'searching' | 'noService';

/** A 1-bit picture: `bits` is row-major, `width × height` long, 1 = pixel on. */
export type PixelBitmap = TextBitmap;

/** A whole-number CSS scale for the lettering. */
export type PanelScale = 1 | 2 | 3;

// ---------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------

function finite(value: number): boolean {
  return typeof value === 'number' && Number.isFinite(value);
}

/** A device pixel ratio clamped to 0.5..8, with a broken ratio as 1. */
function clampDpr(dpr: number): number {
  return finite(dpr) && dpr > 0 ? Math.min(MAX_DPR, Math.max(0.5, dpr)) : 1;
}

/**
 * The signal glyph row: a pixel antenna (a forked tip on a 1 px mast) and five
 * bottom-aligned bars, 3 font pixels wide with 1 px gaps and 3, 5, 7, 9 and 11 rows tall,
 * in the style of the Reception_Indicator. Filled bars are solid; empty bars are 1 px
 * outlines.
 *
 * Invariants: pure and never throws; SIGNAL_GLYPH_WIDTH × SIGNAL_GLYPH_HEIGHT; `filled` is
 * rounded down and clamped to 0..5 (a non-finite value as 0); the first `filled` bars are
 * solid and the rest hollow; every bit is 0 or 1.
 */
export function signalGlyph(filled: number): PixelBitmap {
  const n = finite(filled) ? Math.min(SIGNAL_GLYPH_BARS, Math.max(0, Math.floor(filled))) : 0;
  const width = SIGNAL_GLYPH_WIDTH;
  const height = SIGNAL_GLYPH_HEIGHT;
  const bits = new Uint8Array(width * height);
  const on = (x: number, y: number): void => {
    bits[y * width + x] = 1;
  };
  // The forked tip, then the mast down to the baseline.
  on(0, 0);
  on(4, 0);
  on(1, 1);
  on(3, 1);
  for (let y = 2; y < height; y += 1) on(2, y);
  for (let i = 0; i < SIGNAL_GLYPH_BARS; i += 1) {
    const left = ANTENNA_W + ANTENNA_GAP + i * (BAR_W + BAR_GAP);
    const right = left + BAR_W - 1;
    const top = height - (3 + 2 * i);
    for (let y = top; y < height; y += 1) {
      for (let x = left; x <= right; x += 1) {
        const edge = x === left || x === right || y === top || y === height - 1;
        if (i < n || edge) on(x, y);
      }
    }
  }
  return { width, height, bits };
}

/** Copies the on bits of `src` into `dst` (of width `dstWidth`) with its corner at (dx, dy). */
function blit(src: PixelBitmap, dst: Uint8Array, dstWidth: number, dx: number, dy: number): void {
  for (let y = 0; y < src.height; y += 1) {
    for (let x = 0; x < src.width; x += 1) {
      if (src.bits[y * src.width + x] === 1) dst[(dy + y) * dstWidth + dx + x] = 1;
    }
  }
}

/** The layout of a panel's picture: where the glyph row and the Message sit in it. */
export interface PanelLayout {
  readonly bitmap: PixelBitmap;
  /** The glyph row's top-left corner, in font pixels. */
  readonly glyphX: number;
  readonly glyphY: number;
  /** The Message's top-left corner, in font pixels. */
  readonly textX: number;
  readonly textY: number;
}

/**
 * A glyph row stacked above a line of text, both centred on the wider of the two.
 *
 * Invariants: pure and never throws; the width is the wider of the two and the height is
 * `glyph.height + PANEL_ROW_GAP + text.height`; the glyph row is at the top (`glyphY` 0)
 * and the text starts `PANEL_ROW_GAP` rows below its last row; each part is offset by
 * `floor((width − its width) / 2)`, so it is centred to within half a font pixel; the
 * bitmap's on bits are exactly the two parts' on bits at those offsets.
 */
export function stackPanelBitmap(glyph: PixelBitmap, text: PixelBitmap): PanelLayout {
  const width = Math.max(glyph.width, text.width);
  const height = glyph.height + PANEL_ROW_GAP + text.height;
  const bits = new Uint8Array(width * height);
  const glyphX = Math.floor((width - glyph.width) / 2);
  const textX = Math.floor((width - text.width) / 2);
  const textY = glyph.height + PANEL_ROW_GAP;
  blit(glyph, bits, width, glyphX, 0);
  blit(text, bits, width, textX, textY);
  return { bitmap: { width, height, bits }, glyphX, glyphY: 0, textX, textY };
}

/** The Message a panel shows. */
export function panelMessage(kind: PanelKind): string {
  return kind === 'searching' ? SEARCHING : NO_SERVICE;
}

/**
 * A panel's picture: the signal glyph row (one filled bar for the Searching_Panel, none for
 * the No_Service_Panel) above its Message from `textBitmap`.
 *
 * Invariants: pure and never throws; the same for the same kind; the text part is
 * `textBitmap(panelMessage(kind))` with GLYPH_HEIGHT rows.
 */
export function panelLayout(kind: PanelKind): PanelLayout {
  return stackPanelBitmap(
    signalGlyph(kind === 'searching' ? 1 : 0),
    textBitmap(panelMessage(kind)),
  );
}

/**
 * The whole-number CSS scale for a panel's picture in a feed area.
 *
 * Invariants: pure and never throws; always 1, 2 or 3; it starts at 3, or at 2 when
 * `areaWidth` is below PANEL_NARROW_PX, and steps down one at a time while the scaled
 * picture plus PANEL_MARGIN_PX on every side does not fit in the area; 1 when nothing
 * larger fits, and for a non-finite input or a picture with no area. Never fractional.
 */
export function panelScale(
  areaWidth: number,
  areaHeight: number,
  bitmapWidth: number,
  bitmapHeight: number,
): PanelScale {
  if (![areaWidth, areaHeight, bitmapWidth, bitmapHeight].every(finite)) return 1;
  if (!(bitmapWidth > 0 && bitmapHeight > 0)) return 1;
  const roomW = areaWidth - 2 * PANEL_MARGIN_PX;
  const roomH = areaHeight - 2 * PANEL_MARGIN_PX;
  const fits = (s: number): boolean => bitmapWidth * s <= roomW && bitmapHeight * s <= roomH;
  if (areaWidth >= PANEL_NARROW_PX && fits(3)) return 3;
  if (fits(2)) return 2;
  return 1;
}

/**
 * Where the scaled picture goes in a panel of `areaWidth × areaHeight` CSS px, relative to
 * the panel's top-left corner.
 *
 * Invariants: pure and never throws; the box is `bitmapWidth × scale` by
 * `bitmapHeight × scale` (0 for a non-finite size); its left and top centre it in the area
 * and are rounded to whole device pixels (`dpr` clamped to 0.5..8, a broken ratio as 1),
 * so for a panel on whole device pixels every font pixel starts on a device pixel edge.
 */
export function panelTextBox(
  areaWidth: number,
  areaHeight: number,
  bitmapWidth: number,
  bitmapHeight: number,
  scale: number,
  dpr: number,
): Box {
  const d = finite(dpr) && dpr > 0 ? Math.min(MAX_DPR, Math.max(0.5, dpr)) : 1;
  const size = (v: number): number => (finite(v) && v > 0 ? v : 0);
  const s = finite(scale) && scale >= 1 ? Math.floor(scale) : 1;
  const width = size(bitmapWidth) * s;
  const height = size(bitmapHeight) * s;
  const snap = (v: number): number => Math.round(v * d) / d;
  return {
    left: snap((size(areaWidth) - width) / 2),
    top: snap((size(areaHeight) - height) / 2),
    width,
    height,
  };
}

/** The two panels' Flash_Guards. */
export interface PanelState {
  readonly searching: FlashGuard;
  readonly noService: FlashGuard;
}

/** Both panels hidden, with fresh guards. */
export function startPanels(): PanelState {
  return { searching: startGuard(), noService: startGuard() };
}

/** What `stepPanels` reads at one frame. */
export interface PanelInput {
  /** The Displayed_Reading's Phone_Look. */
  readonly look: Pick<PhoneLook, 'searchingShare' | 'noService'>;
  readonly calm: boolean;
  readonly seed: number;
  readonly nowMs: number;
  /** False when there is no feed area this frame, so neither panel can be drawn. */
  readonly hasArea: boolean;
}

/** One frame of the panels. */
export interface PanelStep {
  readonly state: PanelState;
  /** Each panel's opacity 0..1 from its guard's `fadeOpacity` over FADE_MS. */
  readonly searchingOpacity: number;
  readonly noServiceOpacity: number;
}

/**
 * Steps both panels' Flash_Guards for one frame.
 *
 * Invariants:
 * - pure and never throws; never mutates `prev`;
 * - the No_Service_Panel is wanted exactly while `look.noService` is true and there is a
 *   feed area (Requirement 22.2);
 * - the Searching_Panel is wanted exactly while there is a feed area, the Calm_Flag is
 *   false, `look.noService` is false and
 *   `dutySchedule(seed, searchingShare, nowMs, SEARCHING_BASE_PERIOD_MS)` says showing
 *   (Requirement 22.1), so it is never wanted with `searchingShare` 0;
 * - each wish passes through that panel's own guard (`guardStep`), so, for non-decreasing
 *   times, each panel's shown state changes at most once in any 500 ms, whatever the cause
 *   (Requirement 7.1); each opacity is `fadeOpacity(guard, nowMs, FADE_MS)`, in 0..1, so
 *   every change is a 300 ms Fade (Requirement 7.2).
 */
export function stepPanels(prev: PanelState, input: PanelInput): PanelStep {
  const { look, calm, seed, nowMs, hasArea } = input;
  const noServiceWanted = hasArea && look.noService === true;
  const searchingWanted =
    hasArea &&
    !calm &&
    look.noService !== true &&
    dutySchedule(seed, look.searchingShare, nowMs, SEARCHING_BASE_PERIOD_MS);
  const searching = guardStep(prev.searching, searchingWanted, nowMs);
  const noService = guardStep(prev.noService, noServiceWanted, nowMs);
  return {
    state: { searching, noService },
    searchingOpacity: fadeOpacity(searching, nowMs, FADE_MS),
    noServiceOpacity: fadeOpacity(noService, nowMs, FADE_MS),
  };
}

/** The calm searching label's picture and size. */
export interface CalmLabelLayout {
  /** `textBitmap(SEARCHING)`, one bit per font pixel. */
  readonly bitmap: PixelBitmap;
  /** The plate's outer size, in CSS px, border included. */
  readonly width: number;
  readonly height: number;
  /** The lettering's offset from the plate's outer top-left corner, in CSS px. */
  readonly textLeft: number;
  readonly textTop: number;
  /** The lettering's size, in CSS px: the bitmap at CALM_LABEL_SCALE. */
  readonly textWidth: number;
  readonly textHeight: number;
}

/**
 * The calm searching label's layout.
 *
 * Invariants: pure and never throws; the same every time; the bitmap is
 * `textBitmap(SEARCHING)` (GLYPH_HEIGHT rows); the lettering is that bitmap at exactly
 * CALM_LABEL_SCALE (2×), a whole number of CSS px; the plate is CALM_LABEL_HEIGHT_PX (24)
 * tall and the lettering is centred in it vertically (3 px above and below at 2× with
 * 9-row glyphs) and set CALM_LABEL_BORDER_PX + CALM_LABEL_PAD_X_PX in from each side, so
 * the plate is `textWidth + 2 × (border + pad)` wide and the lettering lies inside the
 * border.
 */
export function calmLabelLayout(): CalmLabelLayout {
  const bitmap = textBitmap(SEARCHING);
  const textWidth = bitmap.width * CALM_LABEL_SCALE;
  const textHeight = Math.max(bitmap.height, GLYPH_HEIGHT) * CALM_LABEL_SCALE;
  const textLeft = CALM_LABEL_BORDER_PX + CALM_LABEL_PAD_X_PX;
  const textTop = Math.floor((CALM_LABEL_HEIGHT_PX - textHeight) / 2);
  return {
    bitmap,
    width: textWidth + 2 * textLeft,
    height: CALM_LABEL_HEIGHT_PX,
    textLeft,
    textTop,
    textWidth,
    textHeight,
  };
}

/** True when `box` is inside `viewport` (edges may touch) and overlaps none of `others`. */
function labelFits(box: Box, others: readonly Box[], viewport: Box): boolean {
  return (
    box.left >= viewport.left &&
    box.top >= viewport.top &&
    box.left + box.width <= viewport.left + viewport.width &&
    box.top + box.height <= viewport.top + viewport.height &&
    !others.some((other) => intersects(box, other))
  );
}

/**
 * Where the calm searching label goes, in viewport coordinates, for the Reception_Indicator
 * at `indicator` (its unraised box, in viewport coordinates).
 *
 * Candidates, in order: immediately left of the indicator, CALM_LABEL_GAP_PX away and
 * centred on it vertically; then CALM_LABEL_GAP_PX below it, right-aligned with it (moved
 * right as needed to stay inside the viewport's left edge). Each is tried first with its
 * corner rounded to whole device pixels (`dpr` clamped to 0.5..8, a broken ratio as 1),
 * then as it is.
 *
 * Invariants: pure and never throws; null when any field of `indicator`, `width` or
 * `height` is not finite, when `width` or `height` is not above 0, or when no candidate
 * fits; otherwise a `width` × `height` box that lies inside `viewport`, intersects no box
 * in `navs` (Requirement 22.4, 13.1) and does not overlap the indicator; the left spot is
 * chosen whenever it fits.
 */
export function calmLabelBox(
  indicator: Box,
  navs: readonly Box[],
  viewport: Box,
  width: number,
  height: number,
  dpr: number,
): Box | null {
  const fields = [indicator.left, indicator.top, indicator.width, indicator.height];
  if (![...fields, width, height].every(finite)) return null;
  if (!(width > 0 && height > 0)) return null;
  const d = clampDpr(dpr);
  const snap = (v: number): number => Math.round(v * d) / d;
  const others: readonly Box[] = [indicator, ...navs];
  const candidates: readonly Box[] = [
    {
      left: indicator.left - CALM_LABEL_GAP_PX - width,
      top: indicator.top + (indicator.height - height) / 2,
      width,
      height,
    },
    {
      left: Math.max(viewport.left, indicator.left + indicator.width - width),
      top: indicator.top + indicator.height + CALM_LABEL_GAP_PX,
      width,
      height,
    },
  ];
  for (const raw of candidates) {
    const snapped: Box = { ...raw, left: snap(raw.left), top: snap(raw.top) };
    if (labelFits(snapped, others, viewport)) return snapped;
    if (labelFits(raw, others, viewport)) return raw;
  }
  return null;
}

/** What `stepCalmLabel` reads at one frame. */
export interface CalmLabelInput {
  /** The Displayed_Reading's Phone_Look. */
  readonly look: Pick<PhoneLook, 'bars' | 'noService'>;
  readonly calm: boolean;
  /** True when `calmLabelBox` found a spot this frame. */
  readonly placed: boolean;
  readonly nowMs: number;
}

/** One frame of the calm searching label. */
export interface CalmLabelStep {
  readonly state: FlashGuard;
  /** The label's opacity, 0..1. */
  readonly opacity: number;
}

/**
 * Steps the calm searching label's Flash_Guard for one frame.
 *
 * Invariants:
 * - pure and never throws; never mutates `prev`;
 * - the label is wanted exactly while the Calm_Flag is true, `look.bars` is 1 (stage 4)
 *   and `look.noService` is false (Requirement 5.7), and it has a spot;
 * - with a spot, the wish passes through `guardStep`, so its shown state changes at most
 *   once in any 500 ms for non-decreasing times, and the opacity is
 *   `fadeOpacity(state, nowMs, FADE_MS)`: every appearance and disappearance is a 300 ms
 *   Fade (Requirements 7.1, 7.2);
 * - with no spot (the indicator is hidden, or every spot would leave the viewport or cover
 *   navigation) the opacity is 0 at once, so the label never covers a Navigation_Element;
 *   a shown guard is marked hidden at `nowMs` (when finite), so the next appearance is at
 *   least 500 ms later and fades in.
 */
export function stepCalmLabel(prev: FlashGuard, input: CalmLabelInput): CalmLabelStep {
  const { look, calm, placed, nowMs } = input;
  if (!placed) {
    const state: FlashGuard = prev.shown
      ? { shown: false, changedAtMs: finite(nowMs) ? nowMs : prev.changedAtMs }
      : prev;
    return { state, opacity: 0 };
  }
  const wanted = calm && look.bars === 1 && look.noService !== true;
  const state = guardStep(prev, wanted, nowMs);
  return { state, opacity: fadeOpacity(state, nowMs, FADE_MS) };
}

// ---------------------------------------------------------------------------------------
// DOM side
// ---------------------------------------------------------------------------------------

/** What one panel shows at one frame. */
export interface PanelView {
  /** The feed area (only its size is used: the panel fills its feed layer), or null. */
  readonly area: Box | null;
  /** The guard's opacity, 0..1. */
  readonly opacity: number;
  readonly dpr: number;
}

/** A built panel. */
export interface PhonePanel {
  /** The panel, to add as a feed layer. */
  readonly el: HTMLDivElement;
  /** Shows the panel at `view.opacity` with its lettering centred, or hides it. */
  update(view: PanelView): void;
  /** Hides the panel. Idempotent. */
  hide(): void;
  /** Hides the panel and frees its canvas. Idempotent. */
  dispose(): void;
}

/** Paints a bitmap's on bits in LCD dark, one canvas pixel per bit, one rect per run. */
function paintBitmap(canvas: HTMLCanvasElement, bitmap: PixelBitmap): void {
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return;
  ctx.clearRect(0, 0, bitmap.width, bitmap.height);
  ctx.fillStyle = DARK;
  for (let y = 0; y < bitmap.height; y += 1) {
    let x = 0;
    while (x < bitmap.width) {
      if (bitmap.bits[y * bitmap.width + x] !== 1) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < bitmap.width && bitmap.bits[y * bitmap.width + x] === 1) x += 1;
      ctx.fillRect(start, y, x - start, 1);
    }
  }
}

function px(value: number): string {
  return `${Math.round(value * 10000) / 10000}px`;
}

/**
 * Builds one panel, hidden.
 *
 * Invariants:
 * - the panel is a `div` of class PANEL_CLASS holding one canvas of class
 *   PANEL_TEXT_CLASS, both made with `createElement`; no text, markup or attribute other
 *   than the class is set, so the Message exists only as canvas pixels (Requirement 24.1);
 * - the canvas is painted once, here, from `panelLayout(kind)` at one canvas pixel per
 *   font pixel; a missing 2D context leaves it blank and does not throw;
 * - `update` hides the panel when `view.area` is null or the opacity is not above 0.002;
 *   otherwise it shows it at that opacity, with the canvas at `panelScale` and placed by
 *   `panelTextBox`; styles are written only when they change;
 * - never logs and never touches a node outside the panel.
 */
export function createPhonePanel(doc: Document, kind: PanelKind): PhonePanel {
  const el = createEl(doc, 'div', { className: PANEL_CLASS });
  el.hidden = true;
  const canvas = createEl(doc, 'canvas', { className: PANEL_TEXT_CLASS });
  const { bitmap } = panelLayout(kind);
  paintBitmap(canvas, bitmap);
  el.appendChild(canvas);

  let shown = false;
  const show = (wanted: boolean): void => {
    if (shown === wanted) return;
    shown = wanted;
    el.hidden = !wanted;
  };

  return {
    el,
    update(view) {
      const area = view.area;
      const opacity = finite(view.opacity) ? Math.min(1, Math.max(0, view.opacity)) : 0;
      if (area === null || opacity <= MIN_OPACITY) {
        show(false);
        return;
      }
      const scale = panelScale(area.width, area.height, bitmap.width, bitmap.height);
      const box = panelTextBox(
        area.width,
        area.height,
        bitmap.width,
        bitmap.height,
        scale,
        view.dpr,
      );
      setStyle(canvas, 'left', px(box.left));
      setStyle(canvas, 'top', px(box.top));
      setStyle(canvas, 'width', px(box.width));
      setStyle(canvas, 'height', px(box.height));
      setStyle(el, 'opacity', String(Math.round(opacity * 1000) / 1000));
      show(true);
    },
    hide() {
      show(false);
    },
    dispose() {
      show(false);
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

/** What the calm searching label shows at one frame. */
export interface CalmLabelView {
  /** The plate's box in the Shadow_Host's coordinates (from `calmLabelBox`), or null. */
  readonly box: Box | null;
  /** The guard's opacity, 0..1. */
  readonly opacity: number;
  readonly dpr: number;
}

/** A built calm searching label. */
export interface CalmLabel {
  /** The plate, to add inside the `aria-hidden` wrapper. */
  readonly el: HTMLDivElement;
  /** Shows the plate at `view.box` and `view.opacity`, or hides it. */
  update(view: CalmLabelView): void;
  /** Hides the label. Idempotent. */
  hide(): void;
  /** Hides the label and frees its canvas. Idempotent. */
  dispose(): void;
}

/**
 * Builds the calm searching label, hidden.
 *
 * Invariants:
 * - the plate is a `div` of class CALM_LABEL_CLASS holding one canvas of class
 *   CALM_LABEL_TEXT_CLASS, both made with `createElement`; no text, markup or attribute
 *   other than the class is set, so SEARCHING exists only as canvas pixels (Requirement
 *   24.1);
 * - the canvas is painted once, here, from `layout.bitmap` at one canvas pixel per font
 *   pixel in LCD dark and shown at CALM_LABEL_SCALE with `image-rendering: pixelated`; its
 *   corner is rounded to whole device pixels; a missing 2D context leaves it blank and
 *   does not throw;
 * - `update` hides the plate when `view.box` is null or the opacity is not above 0.002;
 *   otherwise it shows it at the box and opacity; nothing is animated here, so the label
 *   only appears and disappears as its guard's fade says; styles are written only when
 *   they change;
 * - never logs and never touches a node outside the plate.
 */
export function createCalmLabel(doc: Document, layout: CalmLabelLayout): CalmLabel {
  const el = createEl(doc, 'div', { className: CALM_LABEL_CLASS });
  el.hidden = true;
  const canvas = createEl(doc, 'canvas', { className: CALM_LABEL_TEXT_CLASS });
  paintBitmap(canvas, layout.bitmap);
  el.appendChild(canvas);
  setStyle(el, 'width', px(layout.width));
  setStyle(el, 'height', px(layout.height));
  setStyle(canvas, 'width', px(layout.textWidth));
  setStyle(canvas, 'height', px(layout.textHeight));

  let shown = false;
  const show = (wanted: boolean): void => {
    if (shown === wanted) return;
    shown = wanted;
    el.hidden = !wanted;
  };

  return {
    el,
    update(view) {
      const box = view.box;
      const opacity = finite(view.opacity) ? Math.min(1, Math.max(0, view.opacity)) : 0;
      if (box === null || opacity <= MIN_OPACITY) {
        show(false);
        return;
      }
      const d = clampDpr(view.dpr);
      const snap = (v: number): number => Math.round(v * d) / d;
      // Absolute children are placed from the padding edge, inside the border.
      const textLeft = snap(box.left + layout.textLeft) - box.left - CALM_LABEL_BORDER_PX;
      const textTop = snap(box.top + layout.textTop) - box.top - CALM_LABEL_BORDER_PX;
      setStyle(el, 'left', px(box.left));
      setStyle(el, 'top', px(box.top));
      setStyle(canvas, 'left', px(textLeft));
      setStyle(canvas, 'top', px(textTop));
      setStyle(el, 'opacity', String(Math.round(opacity * 1000) / 1000));
      show(true);
    },
    hide() {
      show(false);
    },
    dispose() {
      show(false);
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}
