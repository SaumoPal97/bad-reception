/**
 * The Reception_Indicator, which is also the Raise_Phone_Control: a small hard-edged
 * 1990s handset signal meter at the top right of the feed area. Tapping it (or pressing
 * Enter or Space on it) raises the phone, which is one use of the antenna ritual.
 *
 * It is a native 40 × 20 `button` with `aria-label="Raise phone"`, appended to the
 * Shadow_Host's shadow root beside the `aria-hidden` wrapper, so it is reachable with Tab,
 * named for screen readers and takes pointer events (Requirements 10.1, 10.3, 12.5). It
 * exposes no number: the popup is where the signal is given as text.
 *
 * The look (Requirements 4.5, 20.4): a flat LCD-pale plate with a 1 px LCD-dark border and
 * no radius, gradient or shadow; on it, a pixel antenna mast and five bottom-aligned bars,
 * 4 px wide with 2 px gaps and 4, 7, 10, 13 and 16 px tall. Filled bars are solid LCD dark;
 * empty bars are 1 px dark outlines. Everything is drawn with SVG `rect`s made through
 * `createElementNS`, one view-box unit per CSS px, on whole CSS px with
 * `shape-rendering: crispEdges`, and the button's position is snapped to device pixels, so
 * the 1 px lines stay sharp. Every colour comes from LCD_PALETTE.
 *
 * Uses (Requirements 9.11, 10.2): every `click` counts once, whether it came from a mouse,
 * a tap, Enter or Space, and calls `onUse(event.timeStamp)`. `event.timeStamp` is on the
 * document's performance time line, the same clock as the `requestAnimationFrame` time the
 * Phone_Renderer's frames run on. Outside Calm_Mode the plate steps up RAISE_PX (2 px) for
 * RAISE_MS (300 ms) after a use, like a phone lifted towards the window; in Calm_Mode it
 * does not move.
 *
 * Pointer, mouse, click and key events stop propagating at the button, so a tap on it is
 * not also a tap on the feed and Space or Enter never reach the site's keyboard shortcuts.
 * These are our own control's events, not host page events (design: Host events); no
 * default is prevented. Nothing here calls `focus()`, logs, or touches a Host_DOM node.
 */

import { cssColour } from '../shared/colour';
import { createEl, createSvgEl, listen, setStyle, type ErrorGuard } from '../shared/dom';
import {
  INDICATOR_HEIGHT,
  INDICATOR_WIDTH,
  intersects,
  noNegZero,
  placeIndicator,
  type Box,
} from '../shared/layout';
import { LCD_PALETTE } from '../shared/palette';

/** The button's class name. */
export const INDICATOR_CLASS = 'br-indicator';

/** How many bars the meter has. */
export const BAR_COUNT = 5;

/** Each bar's width, in CSS px. */
export const BAR_WIDTH_PX = 4;

/** The gap between two bars, in CSS px. */
export const BAR_GAP_PX = 2;

/** The bars' heights, left to right, in CSS px. */
export const BAR_HEIGHTS_PX: readonly number[] = Object.freeze([4, 7, 10, 13, 16]);

/** How far the plate steps up after a use, in CSS px (normal mode only). */
export const RAISE_PX = 2;

/** How long the plate stays up after a use, in ms. */
export const RAISE_MS = 300;

/** The plate's border, in CSS px. */
const BORDER_PX = 1;

/** The drawing area inside the border, in CSS px: 38 × 18. */
export const INNER_WIDTH = INDICATOR_WIDTH - 2 * BORDER_PX;
export const INNER_HEIGHT = INDICATOR_HEIGHT - 2 * BORDER_PX;

/** The bars' and the mast's common bottom edge in the drawing area, 1 px above its floor. */
export const BASELINE_Y = INNER_HEIGHT - 1;

/** The bars' right edge in the drawing area, 2 px in from the right. */
const BARS_RIGHT = INNER_WIDTH - 2;

/** The first bar's left edge in the drawing area. */
const BARS_LEFT = BARS_RIGHT - (BAR_COUNT * BAR_WIDTH_PX + (BAR_COUNT - 1) * BAR_GAP_PX);

/** Events besides `click` that stop propagating at the button and do nothing else. */
const STOPPED_EVENTS: readonly string[] = [
  'pointerdown',
  'pointerup',
  'mousedown',
  'mouseup',
  'dblclick',
  'auxclick',
  'keydown',
  'keyup',
];

const DARK = cssColour(LCD_PALETTE.dark);
const PALE = cssColour(LCD_PALETTE.pale);

/**
 * The control's rules, added to the Phone_Renderer's sheet. The host and the wrapper take
 * no pointer events, so the button sets `pointer-events: auto` itself. No radius, gradient
 * or shadow. The focus outline is 2 px of LCD dark, 2 px out from the plate, with the gap
 * between them filled LCD pale by a hard-edged frame, so it shows on light and dark feeds
 * alike (Requirement 10.4).
 */
export const INDICATOR_CSS = [
  `.${INDICATOR_CLASS} { position: absolute; left: 0; top: 0; box-sizing: border-box; ` +
    `width: ${INDICATOR_WIDTH}px; height: ${INDICATOR_HEIGHT}px; margin: 0; padding: 0; ` +
    `border: ${BORDER_PX}px solid ${DARK}; border-radius: 0; background: ${PALE}; ` +
    'box-shadow: none; appearance: none; display: block; font: inherit; color: inherit; ' +
    'pointer-events: auto; touch-action: manipulation; user-select: none; ' +
    '-webkit-user-select: none; -webkit-touch-callout: none; ' +
    '-webkit-tap-highlight-color: transparent; cursor: pointer; outline: none; }',
  `.${INDICATOR_CLASS}:focus-visible { outline: 2px solid ${DARK}; outline-offset: 2px; }`,
  `.${INDICATOR_CLASS}:focus-visible::after { content: ''; position: absolute; ` +
    `inset: -${BORDER_PX + 2}px; border: 2px solid ${PALE}; border-radius: 0; ` +
    'pointer-events: none; }',
  `.${INDICATOR_CLASS} svg { display: block; width: ${INNER_WIDTH}px; ` +
    `height: ${INNER_HEIGHT}px; pointer-events: none; shape-rendering: crispEdges; }`,
].join('\n');

// ---------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------

/** A rectangle of whole CSS px in the drawing area (inside the plate's border). */
export interface PixelRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** One bar of the meter. */
export interface BarRect extends PixelRect {
  readonly filled: boolean;
}

/** True for a finite number. */
function finite(value: number): boolean {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * How many bars are filled for a Phone_Look `bars` value.
 *
 * Invariants: pure and never throws; an integer from 0 to BAR_COUNT; a non-finite value
 * gives 0; a fraction is rounded down; values outside 0..5 are clamped.
 */
export function filledBars(bars: number): number {
  if (!finite(bars)) return 0;
  return Math.min(BAR_COUNT, Math.max(0, Math.floor(bars)));
}

/**
 * The five bars for a `bars` value, left to right, in the drawing area.
 *
 * Invariants: pure and never throws; exactly BAR_COUNT bars, each BAR_WIDTH_PX wide with
 * BAR_GAP_PX between neighbours, of heights BAR_HEIGHTS_PX (rising), all ending at
 * BASELINE_Y (bottom-aligned), on whole CSS px and inside the INNER_WIDTH × INNER_HEIGHT
 * drawing area; the first `filledBars(bars)` are filled and the rest are empty
 * (Requirement 20.4).
 */
export function indicatorBars(bars: number): readonly BarRect[] {
  const filled = filledBars(bars);
  return BAR_HEIGHTS_PX.map((height, i) => ({
    x: BARS_LEFT + i * (BAR_WIDTH_PX + BAR_GAP_PX),
    y: BASELINE_Y - height,
    width: BAR_WIDTH_PX,
    height,
    filled: i < filled,
  }));
}

/**
 * The pixel antenna mast left of the bars: a forked 'Y' tip on a 1 px mast that stands on
 * the bars' baseline. Whole CSS px, inside the drawing area and clear of the first bar.
 */
export const ANTENNA_GLYPH: readonly PixelRect[] = Object.freeze([
  { x: 1, y: 1, width: 1, height: 1 },
  { x: 5, y: 1, width: 1, height: 1 },
  { x: 2, y: 2, width: 1, height: 1 },
  { x: 4, y: 2, width: 1, height: 1 },
  { x: 3, y: 3, width: 1, height: BASELINE_Y - 3 },
]);

/** A point in viewport coordinates: the Shadow_Host's top-left corner. */
export interface IndicatorOrigin {
  readonly left: number;
  readonly top: number;
}

/** Where the Reception_Indicator goes this frame. */
export interface IndicatorPlacement {
  /** The button's left and top, in the Shadow_Host's coordinates. */
  readonly left: number;
  readonly top: number;
  /**
   * How far up the plate may step after a use, RAISE_PX or 0: 0 when stepping up would
   * leave the viewport or cover a Navigation_Element.
   */
  readonly lift: number;
}

const NO_ANCHOR: Box = { left: 0, top: 0, width: 0, height: 0 };

/** True when `box` lies inside `viewport` (edges may touch) and intersects no nav box. */
function fits(box: Box, navs: readonly Box[], viewport: Box): boolean {
  return (
    box.left >= viewport.left &&
    box.top >= viewport.top &&
    box.left + box.width <= viewport.left + viewport.width &&
    box.top + box.height <= viewport.top + viewport.height &&
    !navs.some((nav) => intersects(box, nav))
  );
}

/**
 * Where the Reception_Indicator goes this frame.
 *
 * `anchor` is the feed area in viewport coordinates, or null with no feed (the viewport is
 * used then); `navs` are the Navigation_Element boxes and `viewport` the viewport, both in
 * viewport coordinates; `origin` is the Shadow_Host's top-left in viewport coordinates.
 *
 * Invariants: pure and never throws; null when `origin` is not finite or when
 * `placeIndicator(anchor, navs, viewport, 40, 20)` is null; otherwise the box at
 * (`left` + origin.left, `top` + origin.top), INDICATOR_WIDTH × INDICATOR_HEIGHT, lies
 * inside the viewport and intersects no nav box (Requirement 20.3). Its viewport position
 * is rounded to whole device pixels (`dpr`, a broken ratio as 1) when that keeps both of
 * those true, else it is `placeIndicator`'s box as it is. `lift` is RAISE_PX when the box
 * moved up by RAISE_PX still keeps both true, else 0.
 */
export function indicatorPlacement(
  anchor: Box | null,
  navs: readonly Box[],
  viewport: Box,
  origin: IndicatorOrigin,
  dpr: number,
): IndicatorPlacement | null {
  if (!finite(origin.left) || !finite(origin.top)) return null;
  const raw = placeIndicator(
    anchor ?? NO_ANCHOR,
    navs,
    viewport,
    INDICATOR_WIDTH,
    INDICATOR_HEIGHT,
  );
  if (raw === null) return null;
  const d = finite(dpr) && dpr > 0 ? dpr : 1;
  const snapped: Box = {
    left: Math.round(raw.left * d) / d,
    top: Math.round(raw.top * d) / d,
    width: raw.width,
    height: raw.height,
  };
  const box = fits(snapped, navs, viewport) ? snapped : raw;
  const lifted: Box = { ...box, top: box.top - RAISE_PX };
  return {
    left: noNegZero(box.left - origin.left),
    top: noNegZero(box.top - origin.top),
    lift: fits(lifted, navs, viewport) ? RAISE_PX : 0,
  };
}

/**
 * Whether the plate is stepped up at `nowMs`, after a use at `usedAtMs`.
 *
 * Invariants: pure and never throws; false in Calm_Mode, with no use (null) or with a
 * non-finite time; otherwise true exactly while `nowMs − usedAtMs` is above −RAISE_MS and
 * below RAISE_MS. The small negative allowance covers an event stamped just after the
 * frame time it is first drawn at.
 */
export function indicatorRaised(usedAtMs: number | null, nowMs: number, calm: boolean): boolean {
  if (calm || usedAtMs === null || !finite(usedAtMs) || !finite(nowMs)) return false;
  const elapsed = nowMs - usedAtMs;
  return elapsed > -RAISE_MS && elapsed < RAISE_MS;
}

// ---------------------------------------------------------------------------------------
// DOM side
// ---------------------------------------------------------------------------------------

/** What the control shows at one frame. */
export interface IndicatorView {
  /** Where the button goes, or null for nowhere. */
  readonly placement: IndicatorPlacement | null;
  /** `FrameInput.showControl`. */
  readonly shown: boolean;
  /** The Calm_Flag: the plate does not step up. */
  readonly calm: boolean;
  /** The Displayed_Reading's Phone_Look `bars`. */
  readonly bars: number;
  /** The frame time, on the same clock as event time stamps. */
  readonly nowMs: number;
}

/** A built Reception_Indicator. */
export interface ReceptionIndicator {
  /** The button, to append to the shadow root beside the `aria-hidden` wrapper. */
  readonly el: HTMLButtonElement;
  /** Shows, places and fills the meter for one frame, or hides it. */
  update(view: IndicatorView): void;
  /** Hides the control and forgets any step-up. Idempotent. */
  hide(): void;
  /** Removes every listener and hides the control. Idempotent. */
  dispose(): void;
}

/** Options for `createReceptionIndicator`. */
export interface ReceptionIndicatorOptions {
  readonly doc: Document;
  /** The renderer's guard: a throw in a handler tears the renderer down quietly. */
  readonly guard: ErrorGuard;
  /** Called once per use, with the event's time stamp. */
  readonly onUse: (nowMs: number) => void;
}

/** A CSS length in px with at most 4 decimals. */
function px(value: number): string {
  return `${Math.round(value * 10000) / 10000}px`;
}

function rectAttrs(r: PixelRect): Record<string, string> {
  return {
    x: String(r.x),
    y: String(r.y),
    width: String(r.width),
    height: String(r.height),
  };
}

/** The SVG and each bar's pale inner rect, which is hidden while the bar is filled. */
interface Drawing {
  readonly svg: SVGSVGElement;
  readonly hollows: readonly SVGRectElement[];
}

/** The meter: the mast, then each bar as a dark rect with a pale rect 1 px inside it. */
function buildDrawing(doc: Document): Drawing {
  const svg = createSvgEl(doc, 'svg', {
    viewBox: `0 0 ${INNER_WIDTH} ${INNER_HEIGHT}`,
    width: String(INNER_WIDTH),
    height: String(INNER_HEIGHT),
    'aria-hidden': 'true',
    focusable: 'false',
    'shape-rendering': 'crispEdges',
  });
  const mast = createSvgEl(doc, 'g', { fill: DARK });
  for (const r of ANTENNA_GLYPH) mast.appendChild(createSvgEl(doc, 'rect', rectAttrs(r)));
  svg.appendChild(mast);
  const hollows: SVGRectElement[] = [];
  for (const bar of indicatorBars(0)) {
    svg.appendChild(createSvgEl(doc, 'rect', { ...rectAttrs(bar), fill: DARK }));
    const hollow = createSvgEl(doc, 'rect', {
      ...rectAttrs({ x: bar.x + 1, y: bar.y + 1, width: bar.width - 2, height: bar.height - 2 }),
      fill: PALE,
    });
    svg.appendChild(hollow);
    hollows.push(hollow);
  }
  return { svg, hollows };
}

/**
 * Builds the Reception_Indicator, hidden and unplaced.
 *
 * Invariants:
 * - the element is a native `button` with `type="button"`, `aria-label="Raise phone"` and
 *   class INDICATOR_CLASS, holding one `aria-hidden` SVG made with `createElementNS` and
 *   `setAttribute` only; no text or markup is parsed and no number is exposed
 *   (Requirements 10.1, 10.3, 12.3);
 * - it starts `hidden`, so it is out of the tab order until `update` shows it; `update`
 *   shows it only when `view.shown` is true and `view.placement` is not null, places it at
 *   the placement's left and top (minus `lift` while `indicatorRaised`), and fills the
 *   first `filledBars(view.bars)` bars; otherwise it hides it (Requirements 10.5, 20.1,
 *   20.2); attributes and styles are written only when they change;
 * - `onUse(event.timeStamp)` is called once per `click` (mouse, tap, Enter, Space or
 *   assistive activation) and on nothing else (Requirements 9.11, 10.2);
 * - every listener is on the button only, runs inside `guard`, and is passive; pointer,
 *   mouse, click and key events stop propagating at the button and nothing else is
 *   stopped or prevented (Requirement 13.4, design: Host events);
 * - in Calm_Mode the plate never moves (Requirement 5.8);
 * - never calls `focus()`, logs, or touches any node outside the button; `hide` and
 *   `dispose` are idempotent.
 */
export function createReceptionIndicator(options: ReceptionIndicatorOptions): ReceptionIndicator {
  const { doc, guard, onUse } = options;
  const button = createEl(doc, 'button', {
    className: INDICATOR_CLASS,
    attrs: { type: 'button', 'aria-label': 'Raise phone' },
  });
  button.hidden = true;
  const drawing = buildDrawing(doc);
  button.appendChild(drawing.svg);

  let usedAtMs: number | null = null;
  let shownNow = false;
  let filledNow = -1;
  let disposed = false;
  const removals: (() => void)[] = [];

  const fill = (count: number): void => {
    if (count === filledNow) return;
    filledNow = count;
    drawing.hollows.forEach((hollow, i) => {
      hollow.setAttribute('visibility', i < count ? 'hidden' : 'visible');
    });
  };
  fill(0);

  const stop = (event: Event): void => {
    event.stopPropagation();
  };

  // Every click is one use: mouse, tap, Enter, Space or assistive activation.
  const onClick = (event: MouseEvent): void => {
    stop(event);
    usedAtMs = event.timeStamp;
    onUse(event.timeStamp);
  };
  removals.push(listen<MouseEvent>(button, 'click', onClick, guard));
  for (const type of STOPPED_EVENTS) {
    removals.push(listen<Event>(button, type, stop, guard));
  }

  const hide = (): void => {
    usedAtMs = null;
    if (shownNow) {
      shownNow = false;
      button.hidden = true;
    }
  };

  return {
    el: button,
    update(view) {
      if (disposed) return;
      const placement = view.placement;
      if (!view.shown || placement === null) {
        hide();
        return;
      }
      const raised = indicatorRaised(usedAtMs, view.nowMs, view.calm);
      if (!raised) usedAtMs = null;
      setStyle(button, 'left', px(placement.left));
      setStyle(button, 'top', px(placement.top - (raised ? placement.lift : 0)));
      fill(filledBars(view.bars));
      if (!shownNow) {
        shownNow = true;
        button.hidden = false;
      }
    },
    hide,
    dispose() {
      if (disposed) return;
      disposed = true;
      hide();
      while (removals.length > 0) removals.pop()?.();
    },
  };
}
