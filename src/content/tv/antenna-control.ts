/**
 * The Antenna_Control: a small set-top rabbit-ears antenna at a top corner of the Screen.
 * Dragging it (or pressing Enter or Space on it) is one use of the antenna ritual.
 *
 * It is a native 40 × 40 `button` with `aria-label="Adjust antenna"`, appended to the
 * Shadow_Host's shadow root beside the `aria-hidden` wrapper, so it is the one injected
 * element that is reachable with Tab, named for screen readers and takes pointer events
 * (Requirements 10.1, 10.3, 12.5). It is drawn with SVG made through `createElementNS` and
 * `setAttribute` only: a dark rounded base with a faint highlight, and two telescopic rods
 * with segment joints and ball tips spread in a V at ±25°. There is no button chrome
 * beyond the base, so it reads as part of the set.
 *
 * Uses (Requirements 9.10, 10.2):
 * - a pointer drag counts once per gesture, when the pointer's path since `pointerdown`
 *   reaches DRAG_USE_PX (12 CSS px); the pointer is captured on `pointerdown`, and
 *   `touch-action: none` lets a touch drag reach us instead of scrolling the page;
 * - a `click` with `detail === 0` (Enter or Space on the focused button, or a screen
 *   reader's activation) counts once; a mouse click that is not a drag counts nothing.
 * Each use calls `onUse(event.timeStamp)`. `event.timeStamp` is a DOMHighResTimeStamp on
 * the document's performance time line, the same clock as the `requestAnimationFrame`
 * timestamp the TV_Renderer's frames run on, so uses and frames share one clock.
 *
 * Pointer, mouse, click and key events stop propagating at the button, so dragging the
 * antenna does not also toggle YouTube's play/pause or fullscreen, and Space or Enter on
 * it never reach YouTube's keyboard shortcuts. These are our own control's events, not
 * host page events (design: Host events); no default is prevented, so the button's own
 * keyboard activation and Tab still work.
 *
 * Outside Calm_Mode the rods lean with the drag by up to ROD_FOLLOW_MAX_DEG (15°) and
 * spring back over SPRING_BACK_MS (600 ms) after release; in Calm_Mode they stay still.
 * Nothing here calls `focus()`, logs, or touches a Host_DOM node or the video.
 */

import { cssColour } from '../shared/colour';
import { createEl, createSvgEl, listen, setStyle, type ErrorGuard } from '../shared/dom';
import { intersects, noNegZeroBox, placeAntenna, type Box } from '../shared/layout';
import { TV_PALETTE } from '../shared/palette';

/** The control's side, in CSS px. */
export const ANTENNA_SIZE = 40;

/** How far, in CSS px, a pointer must travel during one gesture to count one use. */
export const DRAG_USE_PX = 12;

/** Each rod's resting angle from vertical, in degrees. */
export const ROD_REST_DEG = 25;

/** The most the rods lean with a drag, in degrees either way. */
export const ROD_FOLLOW_MAX_DEG = 15;

/** How many degrees the rods lean per CSS px of horizontal drag. */
export const ROD_DEG_PER_PX = 0.6;

/** How long the rods take to spring back after a drag, in ms. */
export const SPRING_BACK_MS = 600;

/** The button's class name. */
export const ANTENNA_CLASS = 'br-antenna';

/** The SVG view box is the button's 40 × 40 CSS px, one unit per CSS px. */
const VIEW = ANTENNA_SIZE;

/** Where the rods pivot, in view-box units: the top of the base, centred. */
const PIVOT_X = 20;
const PIVOT_Y = 29.5;

/**
 * The rod's telescopic sections, base to tip, as [from y, to y, width] in view-box units
 * before rotation. Each section is narrower than the one below it.
 */
const ROD_SECTIONS: readonly (readonly [number, number, number])[] = [
  [PIVOT_Y, 22, 2],
  [22, 15, 1.5],
  [15, 7.6, 1.1],
];

/** The ball tip's centre height and radius. */
const TIP_Y = 6.4;
const TIP_R = 1.9;

/** The joint collars: a little wider than the section below, 1.2 units tall. */
const COLLAR_EXTRA = 0.9;
const COLLAR_H = 1.2;

/** The base's opacity (design: #22241F at 0.7). */
const BASE_OPACITY = 0.7;

const BASE = cssColour(TV_PALETTE.antennaBase);
const METAL = cssColour(TV_PALETTE.antennaMetal);

/**
 * The control's rules, added to the TV_Renderer's sheet. The host and the wrapper take no
 * pointer events, so the button sets `pointer-events: auto` itself. Every colour comes
 * from TV_PALETTE. The focus outline is 2 px of phosphor white with a 2 px blanking-black
 * ring outside it, so it shows on light and dark pictures alike (Requirement 10.4).
 */
export const ANTENNA_CSS = [
  `.${ANTENNA_CLASS} { position: absolute; left: 0; top: 0; ` +
    `width: ${ANTENNA_SIZE}px; height: ${ANTENNA_SIZE}px; margin: 0; padding: 0; border: 0; ` +
    'border-radius: 6px; background: transparent; appearance: none; display: block; ' +
    'pointer-events: auto; touch-action: none; user-select: none; ' +
    '-webkit-user-select: none; -webkit-touch-callout: none; ' +
    '-webkit-tap-highlight-color: transparent; cursor: grab; outline: none; }',
  `.${ANTENNA_CLASS}:focus-visible { outline: 2px solid ${cssColour(TV_PALETTE.phosphorWhite)}; ` +
    `outline-offset: 0; box-shadow: 0 0 0 4px ${cssColour(TV_PALETTE.blanking)}; }`,
  `.${ANTENNA_CLASS} svg { display: block; width: 100%; height: 100%; overflow: visible; ` +
    `pointer-events: none; filter: drop-shadow(0 1px 0.6px ` +
    `${cssColour(TV_PALETTE.vignetteBlack, 0.55)}); }`,
].join('\n');

// ---------------------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------------------

/** One pointer gesture on the control. */
export interface DragTrack {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly lastX: number;
  readonly lastY: number;
  /** The length of the pointer's path so far, in CSS px. */
  readonly pathPx: number;
  /** Whether this gesture has already counted its use. */
  readonly counted: boolean;
}

/** What one pointer move did to a gesture. */
export interface DragStep {
  readonly track: DragTrack;
  /** True on exactly the move where the path first reaches DRAG_USE_PX. */
  readonly use: boolean;
}

/** True for a finite number. */
function finite(value: number): boolean {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * Starts a gesture at the pointer's position.
 *
 * Invariants: pure and never throws; the path is 0 and nothing is counted yet; a
 * non-finite coordinate is stored as 0.
 */
export function startDrag(pointerId: number, x: number, y: number): DragTrack {
  const sx = finite(x) ? x : 0;
  const sy = finite(y) ? y : 0;
  return { pointerId, startX: sx, startY: sy, lastX: sx, lastY: sy, pathPx: 0, counted: false };
}

/**
 * Moves a gesture's pointer to (x, y).
 *
 * Invariants: pure and never throws; never mutates `track`; a non-finite coordinate
 * leaves the gesture unchanged with no use; otherwise the path grows by the straight
 * distance from the last position, so it never shrinks; `use` is true exactly once per
 * gesture, on the move where the path first reaches DRAG_USE_PX, after which `counted`
 * stays true (Requirement 9.10).
 */
export function stepDrag(track: DragTrack, x: number, y: number): DragStep {
  if (!finite(x) || !finite(y)) return { track, use: false };
  const step = Math.hypot(x - track.lastX, y - track.lastY);
  const pathPx = track.pathPx + (finite(step) ? step : 0);
  const use = !track.counted && pathPx >= DRAG_USE_PX;
  return {
    track: { ...track, lastX: x, lastY: y, pathPx, counted: track.counted || use },
    use,
  };
}

/** A value clamped to ±ROD_FOLLOW_MAX_DEG, with non-finite values as 0. */
function clampTilt(deg: number): number {
  if (!finite(deg)) return 0;
  return Math.min(ROD_FOLLOW_MAX_DEG, Math.max(-ROD_FOLLOW_MAX_DEG, deg));
}

/**
 * How far the rods lean while dragged `dx` CSS px sideways from where the drag began.
 *
 * Invariants: pure and never throws; `dx × ROD_DEG_PER_PX` clamped to ±ROD_FOLLOW_MAX_DEG
 * (15°); 0 for a non-finite `dx`; same sign as `dx` and never decreasing in it.
 */
export function rodTiltDeg(dx: number): number {
  if (!finite(dx)) return 0;
  return clampTilt(dx * ROD_DEG_PER_PX);
}

/**
 * The rods' lean `elapsedMs` after a drag released them at `fromDeg`: a damped wobble
 * back to rest, `from × (1 − p)² × cos(3πp)` with `p = elapsed / SPRING_BACK_MS`.
 *
 * Invariants: pure and never throws; `fromDeg` is first clamped to ±15° (non-finite as
 * 0); a negative or non-finite elapsed time gives the clamped `fromDeg`; from
 * SPRING_BACK_MS on the result is exactly 0; in between its size never exceeds the
 * clamped `fromDeg`'s, so the rods never lean further than they were left.
 */
export function springBackDeg(fromDeg: number, elapsedMs: number): number {
  const from = clampTilt(fromDeg);
  if (!finite(elapsedMs) || elapsedMs <= 0) return from;
  if (elapsedMs >= SPRING_BACK_MS) return 0;
  const p = elapsedMs / SPRING_BACK_MS;
  const rest = 1 - p;
  return from * rest * rest * Math.cos(3 * Math.PI * p);
}

/** A point in viewport coordinates: the Shadow_Host's top-left corner. */
export interface Origin {
  readonly left: number;
  readonly top: number;
}

/**
 * Where the Antenna_Control goes this frame, in the Shadow_Host's coordinates.
 *
 * `screen` is the Screen in host coordinates; `avoid` are the Player_Controls boxes in
 * viewport coordinates (as `getBoundingClientRect` gives them) and `origin` is the host's
 * top-left in viewport coordinates, so each avoid box is moved by `−origin` first.
 *
 * Invariants: pure and never throws; null when `origin` is not finite or when
 * `placeAntenna(screen, moved avoid boxes, ANTENNA_SIZE)` is null; otherwise an
 * ANTENNA_SIZE × ANTENNA_SIZE box that intersects no moved avoid box and lies inside
 * `screen` (Requirement 10.6). Its left and top are rounded to whole device pixels (`dpr`,
 * with a broken ratio as 1) when that keeps both of those true; otherwise it is
 * `placeAntenna`'s box as it is.
 */
export function antennaPlacement(
  screen: Box,
  avoid: readonly Box[],
  origin: Origin,
  dpr: number,
): Box | null {
  if (!finite(origin.left) || !finite(origin.top)) return null;
  const controls = avoid.map((b): Box => ({
    left: b.left - origin.left,
    top: b.top - origin.top,
    width: b.width,
    height: b.height,
  }));
  const raw = placeAntenna(screen, controls, ANTENNA_SIZE);
  if (raw === null) return null;
  const d = finite(dpr) && dpr > 0 ? dpr : 1;
  const snapped: Box = {
    left: Math.round(raw.left * d) / d,
    top: Math.round(raw.top * d) / d,
    width: ANTENNA_SIZE,
    height: ANTENNA_SIZE,
  };
  const inScreen =
    snapped.left >= screen.left &&
    snapped.top >= screen.top &&
    snapped.left + snapped.width <= screen.left + screen.width &&
    snapped.top + snapped.height <= screen.top + screen.height;
  const clear = !controls.some((c) => intersects(snapped, c));
  return noNegZeroBox(inScreen && clear ? snapped : raw);
}

// ---------------------------------------------------------------------------------------
// DOM side
// ---------------------------------------------------------------------------------------

/** What the control shows at one frame. */
export interface AntennaView {
  /** Where the button goes, in the Shadow_Host's coordinates, or null for nowhere. */
  readonly placement: Box | null;
  /** `FrameInput.showControl`. */
  readonly shown: boolean;
  /** The Calm_Flag: the rods stay still. */
  readonly calm: boolean;
  /** The frame time, on the same clock as event time stamps. */
  readonly nowMs: number;
}

/** A built Antenna_Control. */
export interface AntennaControl {
  /** The button, to append to the shadow root beside the `aria-hidden` wrapper. */
  readonly el: HTMLButtonElement;
  /** Shows, places and poses the control for one frame, or hides it. */
  update(view: AntennaView): void;
  /** Hides the control and ends any gesture. Idempotent. */
  hide(): void;
  /** Removes every listener and ends any gesture. Idempotent. */
  dispose(): void;
}

/** Options for `createAntennaControl`. */
export interface AntennaControlOptions {
  readonly doc: Document;
  /** The renderer's guard: a throw in a handler tears the renderer down quietly. */
  readonly guard: ErrorGuard;
  /** Called once per use, with the event's time stamp. */
  readonly onUse: (nowMs: number) => void;
}

/** A CSS length in px with at most 3 decimals. */
function px(value: number): string {
  return `${Math.round(value * 1000) / 1000}px`;
}

/** One rod: a group rotated about the pivot, holding the sections, collars and ball tip. */
function buildRod(doc: Document): SVGGElement {
  const g = createSvgEl(doc, 'g', { fill: METAL });
  for (const [from, to, width] of ROD_SECTIONS) {
    g.appendChild(
      createSvgEl(doc, 'rect', {
        x: String(PIVOT_X - width / 2),
        y: String(to),
        width: String(width),
        height: String(from - to),
        rx: String(width / 2),
      }),
    );
  }
  // Joint collars where each section slides into the one below.
  for (let i = 1; i < ROD_SECTIONS.length; i += 1) {
    const below = ROD_SECTIONS[i - 1];
    if (below === undefined) continue;
    const w = below[2] + COLLAR_EXTRA;
    g.appendChild(
      createSvgEl(doc, 'rect', {
        x: String(PIVOT_X - w / 2),
        y: String(below[1] - COLLAR_H / 2),
        width: String(w),
        height: String(COLLAR_H),
        rx: '0.4',
      }),
    );
  }
  g.appendChild(
    createSvgEl(doc, 'circle', { cx: String(PIVOT_X), cy: String(TIP_Y), r: String(TIP_R) }),
  );
  return g;
}

/** The built SVG and the two rod groups that are rotated. */
interface Drawing {
  readonly svg: SVGSVGElement;
  readonly left: SVGGElement;
  readonly right: SVGGElement;
}

/** The whole drawing: rods behind, then the rounded base, its highlight and the pivot. */
function buildDrawing(doc: Document): Drawing {
  const svg = createSvgEl(doc, 'svg', {
    viewBox: `0 0 ${VIEW} ${VIEW}`,
    width: String(VIEW),
    height: String(VIEW),
    'aria-hidden': 'true',
    focusable: 'false',
  });
  const left = buildRod(doc);
  const right = buildRod(doc);
  svg.appendChild(left);
  svg.appendChild(right);
  // A low dome, like a 1960s set-top antenna base.
  svg.appendChild(
    createSvgEl(doc, 'path', {
      d:
        'M 7 37 C 7 30.6 12.2 27.2 20 27.2 C 27.8 27.2 33 30.6 33 37 ' +
        'Q 33 38.6 31.4 38.6 L 8.6 38.6 Q 7 38.6 7 37 Z',
      fill: BASE,
      'fill-opacity': String(BASE_OPACITY),
    }),
  );
  // A faint highlight along the dome's upper left.
  svg.appendChild(
    createSvgEl(doc, 'path', {
      d: 'M 10.6 33.4 C 11.8 30.6 14.8 29 18.6 28.7',
      fill: 'none',
      stroke: METAL,
      'stroke-opacity': '0.4',
      'stroke-width': '1',
      'stroke-linecap': 'round',
    }),
  );
  // The pivot boss the rods come out of: metal, with a dark centre.
  svg.appendChild(
    createSvgEl(doc, 'circle', {
      cx: String(PIVOT_X),
      cy: String(PIVOT_Y),
      r: '2.6',
      fill: METAL,
    }),
  );
  svg.appendChild(
    createSvgEl(doc, 'circle', {
      cx: String(PIVOT_X),
      cy: String(PIVOT_Y),
      r: '1.1',
      fill: BASE,
    }),
  );
  return { svg, left, right };
}

/**
 * Builds the Antenna_Control, hidden and unplaced.
 *
 * Invariants:
 * - the element is a native `button` with `type="button"`, `aria-label="Adjust antenna"`
 *   and class ANTENNA_CLASS, holding one `aria-hidden` SVG made with `createElementNS` and
 *   `setAttribute` only; no text or markup is parsed (Requirements 10.1, 10.3, 12.3);
 * - it starts `hidden`, so it is out of the tab order until `update` shows it; `update`
 *   shows it only when `view.shown` is true and `view.placement` is a box, and places it
 *   at that box's left and top; otherwise it hides it (Requirement 10.5);
 * - `onUse(event.timeStamp)` is called once per pointer gesture whose path reaches
 *   DRAG_USE_PX (the pointer captured from `pointerdown`), and once per `click` with
 *   `detail === 0` (Enter, Space or assistive activation); nothing else counts
 *   (Requirements 9.10, 10.2);
 * - every listener is on the button only, runs inside `guard`, and is passive; pointer,
 *   mouse, click and key events stop propagating at the button and nothing else is
 *   stopped or prevented (Requirement 13.4, design: Host events);
 * - outside Calm_Mode the rods lean `rodTiltDeg(dx)` during a drag and `springBackDeg`
 *   after it; in Calm_Mode, and while hidden, they rest at ±25°; a rod transform is
 *   written only when it changes;
 * - never calls `focus()`, logs, or touches any node outside the button; `hide` and
 *   `dispose` are idempotent and end any gesture, releasing pointer capture.
 */
export function createAntennaControl(options: AntennaControlOptions): AntennaControl {
  const { doc, guard, onUse } = options;
  const button = createEl(doc, 'button', {
    className: ANTENNA_CLASS,
    attrs: { type: 'button', 'aria-label': 'Adjust antenna' },
  });
  button.hidden = true;
  const drawing = buildDrawing(doc);
  button.appendChild(drawing.svg);

  let drag: DragTrack | null = null;
  /** The lean the rods were left at when the last drag ended, and when, or null. */
  let release: { readonly fromDeg: number; readonly atMs: number } | null = null;
  let calm = false;
  let shownNow = false;
  let poseKey = '';
  let disposed = false;
  const removals: (() => void)[] = [];

  const pose = (tiltDeg: number): void => {
    const t = Math.round(tiltDeg * 10) / 10;
    const key = String(t);
    if (key === poseKey) return;
    poseKey = key;
    const l = Math.round((-ROD_REST_DEG + t) * 10) / 10;
    const r = Math.round((ROD_REST_DEG + t) * 10) / 10;
    drawing.left.setAttribute('transform', `rotate(${l} ${PIVOT_X} ${PIVOT_Y})`);
    drawing.right.setAttribute('transform', `rotate(${r} ${PIVOT_X} ${PIVOT_Y})`);
  };
  pose(0);

  const dragTilt = (track: DragTrack): number =>
    calm ? 0 : rodTiltDeg(track.lastX - track.startX);

  const endDrag = (atMs: number): void => {
    const track = drag;
    if (track === null) return;
    drag = null;
    release = calm ? null : { fromDeg: dragTilt(track), atMs };
    setStyle(button, 'cursor', '');
    try {
      if (button.hasPointerCapture(track.pointerId)) {
        button.releasePointerCapture(track.pointerId);
      }
    } catch {
      // The pointer is already gone; nothing to release.
    }
  };

  const stop = (event: Event): void => {
    event.stopPropagation();
  };

  const on = <E extends Event>(type: string, handler: (event: E) => void): void => {
    removals.push(listen<E>(button, type, handler, guard));
  };

  on<PointerEvent>('pointerdown', (event) => {
    stop(event);
    if (drag !== null || !event.isPrimary) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    drag = startDrag(event.pointerId, event.clientX, event.clientY);
    release = null;
    setStyle(button, 'cursor', 'grabbing');
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      // Capture can fail for a pointer that is already up; the drag still tracks moves.
    }
  });
  on<PointerEvent>('pointermove', (event) => {
    stop(event);
    const track = drag;
    if (track === null || event.pointerId !== track.pointerId) return;
    const next = stepDrag(track, event.clientX, event.clientY);
    drag = next.track;
    if (next.use) onUse(event.timeStamp);
  });
  const finish = (event: PointerEvent): void => {
    stop(event);
    if (drag !== null && event.pointerId === drag.pointerId) endDrag(event.timeStamp);
  };
  on<PointerEvent>('pointerup', finish);
  on<PointerEvent>('pointercancel', finish);
  on<PointerEvent>('lostpointercapture', (event) => {
    if (drag !== null && event.pointerId === drag.pointerId) endDrag(event.timeStamp);
  });
  on<MouseEvent>('click', (event) => {
    stop(event);
    // detail 0: activated without a pointer (Enter, Space, or assistive technology).
    if (event.detail === 0) onUse(event.timeStamp);
  });
  for (const type of ['mousedown', 'mouseup', 'dblclick', 'auxclick', 'keydown', 'keyup']) {
    on<Event>(type, stop);
  }

  const hide = (): void => {
    if (drag !== null) endDrag(Number.NaN);
    release = null;
    pose(0);
    if (shownNow) {
      shownNow = false;
      button.hidden = true;
    }
  };

  return {
    el: button,
    update(view) {
      if (disposed) return;
      calm = view.calm;
      const box = view.placement;
      if (!view.shown || box === null) {
        hide();
        return;
      }
      setStyle(button, 'left', px(box.left));
      setStyle(button, 'top', px(box.top));
      if (!shownNow) {
        shownNow = true;
        button.hidden = false;
      }
      let tilt = 0;
      if (!calm) {
        if (drag !== null) {
          tilt = dragTilt(drag);
        } else if (release !== null) {
          tilt = springBackDeg(release.fromDeg, view.nowMs - release.atMs);
          if (view.nowMs - release.atMs >= SPRING_BACK_MS) release = null;
        }
      } else {
        release = null;
      }
      pose(tilt);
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
