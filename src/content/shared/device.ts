/**
 * The Device (device-frame spec): the old television cabinet drawn around the whole window
 * (YouTube), or the phone-sized handset over the site's Main_Column with a dark Backdrop
 * over the rest of the window (Instagram, X; task 30), and the off-air block at signal 0.
 *
 * Two of our own fixed Shadow_Hosts are added to `document.documentElement`:
 * - the frame host (`bad-reception-device`, z-index DEVICE_Z_INDEX): the Frame_Strips with
 *   their drawing, the Handset's Backdrop, the rounded inner screen corners, the
 *   Own_Controls, the off-air line plate and a polite live region. The host itself takes no
 *   pointer events; the strips, the Backdrop and the controls do, so nothing under them can
 *   be clicked, while the Screen hole passes every event to the page;
 * - the Off_Air_Cover (`bad-reception-cover`, z-index COVER_Z_INDEX), attached only while
 *   Blocked: one opaque element over the Screen that takes pointer events. It sits under
 *   the Whole_Screen_Treatment (TREATMENT_Z_INDEX), so the renderer's sign-off, test card
 *   or No Service panel is what shows, and nothing of the site can show through.
 *
 * Every decision comes from the pure modules: `frameLayout`/`bareLayout` place the TV's
 * parts, `phoneFrame` places the Handset's body, Screen, parts and Backdrop: in a window
 * 600 px wide or less the Slim_Handset (a top strip with the bars, badge, earpiece grille and
 * Raise_Phone_Control, thin sides and a chin; tasks 37 to 41), otherwise `handsetFrame` from
 * the column `settleColumn` has placed (bars, earpiece grille and badge above the Screen; soft
 * keys, D-pad, keypad and the Raise_Phone_Control below, or the Deck_Strip on a short
 * window), `deviceView` decides the block, the lamp and the bars, `swallowsEvent`,
 * `preventsEvent` and `preventsKey` decide the Input_Filter, and `planPause`/`planResume`
 * decide the media. This module only applies them.
 *
 * Page contact: it reads the Main_Column's box through `options.handset.column` (which only
 * reads), observes the document's child list to know when to measure again, and prevents
 * the default of a wheel or touch scroll that starts on the Handset's body or Backdrop.
 * While Blocked it pauses the page's playing media (and resumes exactly those when the
 * block lifts), leaves fullscreen, and stops input in the capture phase on the window. It
 * never adds attributes, classes or styles to a page node, never removes or moves one,
 * never navigates, reloads or touches `beforeunload`. Nodes are built with `createElement`
 * and `createElementNS` only; pixel lettering is painted on canvases from the Bitmap_Font,
 * and the only DOM text is the live region's Message.
 */

import { textBitmap } from './bitmap-font';
import {
  createEl,
  createErrorGuard,
  createShadowHost,
  createSvgEl,
  listen,
  setStyle,
  setText,
  type ShadowHost,
} from './dom';
import {
  COLUMN_MEASURE_MS,
  settleColumn,
  settleDueMs,
  startColumnSettle,
  type ColumnSettle,
} from './column-settle';
import {
  HANDSET_KEY_CAPS,
  HANDSET_SCREEN_LIMITS,
  bareLayout,
  frameLayout,
  phoneFrame,
  type DeviceKind,
  type FrameLayout,
  type HandsetFrame,
  type ScreenLimits,
  type Size,
} from './frame-layout';
import type { Box } from './layout';
import {
  keyAction,
  keyLabel,
  scrollBehaviour,
  scrollDelta,
  siteForHost,
  type KeyAction,
} from './handset-keys';
import {
  MAKER_BADGE,
  OFF_AIR_ANNOUNCEMENT,
  OFF_AIR_PHONE_LINE,
  OFF_AIR_TV_LINE,
} from './messages';
import {
  FILTERED_EVENTS,
  deviceView,
  planPause,
  planResume,
  preventsEvent,
  preventsKey,
  swallowsEvent,
  type DeviceInput,
  type MediaFacts,
} from './off-air';

/** The frame host's element name. */
export const DEVICE_HOST_TAG = 'bad-reception-device';

/** The Off_Air_Cover host's element name. */
export const COVER_HOST_TAG = 'bad-reception-cover';

/** The frame host's stacking order: above everything on the page. */
export const DEVICE_Z_INDEX = 2147483647;

/** The Whole_Screen_Treatment's stacking order: under the frame, over the cover. */
export const TREATMENT_Z_INDEX = 2147483646;

/** The Off_Air_Cover's stacking order: under the treatment, over the page. */
export const COVER_Z_INDEX = 2147483645;

/** A drag on the antenna counts once its path reaches this many CSS px. */
export const ANTENNA_DRAG_PX = 12;

/** While Blocked, the page's media is swept at most this often (plus on every `play`). */
const MEDIA_SWEEP_MS = 250;

/** The inner screen corner radius, in CSS px. */
const CORNER_RADIUS: Readonly<Record<DeviceKind, number>> = { tv: 14, phone: 6 };

/** Device options (device-frame Requirement 10.1). */
export interface DeviceOptions {
  readonly kind: DeviceKind;
  /** Draw the TV_Cabinet or Handset; when false the Screen is the whole viewport. */
  readonly windowFrame: boolean;
  /** Block the site at a displayed zero; when false the page is never Blocked. */
  readonly offAirBlock: boolean;
  /** Called with the event's time for each counted use of an Own_Control. */
  readonly onUse: (nowMs: number) => void;
  /** Called once after the Device has torn itself down because something threw. */
  readonly onError?: () => void;
  /**
   * Phone kind only (device-frame task 30): the site's Screen width limits and a lookup of
   * the Main_Column, which the Handset is centred on. Without it the Handset is centred in
   * the window with the Instagram limits.
   */
  readonly handset?: HandsetOptions;
  /**
   * Phone kind only: whether calm mode is on now, read when a scroll key is pressed so the
   * page scrolls with `behavior: 'auto'` instead of `'smooth'`. Without it, never calm.
   */
  readonly calm?: () => boolean;
}

/** Where the phone-sized Handset goes (device-frame Requirements 11 and 12). */
export interface HandsetOptions {
  readonly limits: ScreenLimits;
  /** The Main_Column's box in viewport coordinates, or null; must only read the page. */
  readonly column: () => Box | null;
}

/** A mounted Device. */
export interface DeviceHandle {
  /** The current Screen in viewport coordinates. */
  screen(): Box;
  /** Applies one frame's or reading's input; writes only what changed. */
  update(input: DeviceInput): void;
  /** Lifts any block (resuming what it paused), removes every listener and both hosts. */
  destroy(): void;
}

// ---------------------------------------------------------------------------------------
// Colours and CSS
// ---------------------------------------------------------------------------------------

const TV = {
  bezel: '#3b2a1d',
  bezelLight: '#5a412d',
  rim: '#120d09',
  strip: '#4a3424',
  stripDark: '#2c1e14',
  brass: '#c9a25a',
  brassLight: '#f0dca0',
  brassDark: '#6e5022',
  grille: '#1b130d',
  lamp: '#f2a83c',
  cover: '#101210',
  lineInk: '#eef0dc',
  linePlate: '#22241f',
} as const;

const PHONE = {
  /** The upper shell (top strip and sides): a mid slate. */
  body: '#3d464f',
  bodyLight: '#5a6571',
  bodyDark: '#2a3138',
  /** The keypad deck (bottom strip): a darker graphite, the body's second tone. */
  deck: '#2b3036',
  deckDark: '#1b1f23',
  rim: '#15191d',
  key: '#56616c',
  keyLight: '#7b8794',
  keyDark: '#363d45',
  keyInk: '#e6eadb',
  grillePlate: '#262c33',
  grilleHole: '#050607',
  lcdPale: '#c4ccae',
  lcdDark: '#2b3326',
  cover: '#c4ccae',
  /** Everything outside the Handset: plain, very dark, opaque. */
  backdrop: '#07080a',
} as const;

/** The Bitmap_Font's cap-height rows; the Handset's badge and key caps have no descenders. */
const CAP_ROWS = 7;

/** The events a key button stops at itself, so the site never sees a press on our keys. */
const KEY_STOP_EVENTS: readonly string[] = [
  'pointerdown',
  'pointermove',
  'pointerup',
  'pointercancel',
  'mousedown',
  'mouseup',
  'click',
  'dblclick',
  'auxclick',
  'keydown',
  'keyup',
];

/** The Handset badge plate's padding around its lettering, as in PHONE_CSS. */
const BADGE_PAD_X = 5;
const BADGE_PAD_Y = 3;

/** The Handset's drawn parts, placed from `phoneFrame`. */
interface HandsetParts {
  readonly lcd: HTMLElement;
  readonly badge: HTMLElement;
  readonly earpiece: HTMLElement;
  readonly softKeys: readonly HTMLElement[];
  readonly dpad: HTMLElement;
  readonly keys: readonly HTMLElement[];
  readonly badgeSize: Size;
}

const FOCUS_RING = '#f2f5dc';
const FOCUS_OUTER = '#101210';

const SHARED_CSS = [
  '.br-frame { position: absolute; inset: 0; pointer-events: none; }',
  '.br-strip { position: absolute; box-sizing: border-box; overflow: hidden; pointer-events: auto; }',
  '.br-corner { position: absolute; pointer-events: auto; }',
  '.br-row { position: absolute; inset: 0; display: flex; align-items: center; }',
  '.br-control { all: initial; box-sizing: border-box; display: inline-flex;' +
    ' align-items: center; justify-content: center; flex: none; width: 44px; height: 40px;' +
    ' border-radius: 6px; cursor: pointer; pointer-events: auto; touch-action: none; }',
  '.br-control svg { display: block; pointer-events: none; }',
  `.br-control:focus-visible { outline: 2px solid ${FOCUS_RING}; outline-offset: 2px;` +
    ` box-shadow: 0 0 0 4px ${FOCUS_OUTER}; }`,
  ".br-control[aria-disabled='true'] { cursor: default; }",
  '.br-bitmap { display: block; flex: none; image-rendering: pixelated; }',
  '.br-line { position: absolute; box-sizing: border-box; pointer-events: none; }',
  '.br-live { position: absolute; width: 1px; height: 1px; overflow: hidden;' +
    ' clip-path: inset(50%); white-space: nowrap; }',
  '.br-cover { position: absolute; inset: 0; pointer-events: auto; }',
].join('\n');

const TV_CSS = [
  `.br-tv .br-strip { background: linear-gradient(180deg, ${TV.bezelLight} 0%, ${TV.bezel} 35%,` +
    ` ${TV.stripDark} 100%); }`,
  `.br-tv .br-strip--top { box-shadow: inset 0 1px 0 rgba(255, 236, 200, 0.28),` +
    ` inset 0 -2px 0 ${TV.rim}; }`,
  `.br-tv .br-strip--left { box-shadow: inset 1px 0 0 rgba(255, 236, 200, 0.18),` +
    ` inset -2px 0 0 ${TV.rim}; }`,
  `.br-tv .br-strip--right { box-shadow: inset -1px 0 0 rgba(0, 0, 0, 0.45),` +
    ` inset 2px 0 0 ${TV.rim}; }`,
  // The control strip: a wood-grain ledge with a lit top edge.
  `.br-tv .br-strip--bottom { background:` +
    ` repeating-linear-gradient(93deg, rgba(0, 0, 0, 0.1) 0 2px, transparent 2px 9px),` +
    ` repeating-linear-gradient(88deg, rgba(255, 220, 170, 0.05) 0 1px, transparent 1px 13px),` +
    ` linear-gradient(180deg, ${TV.strip} 0%, ${TV.stripDark} 100%);` +
    ` box-shadow: inset 0 2px 0 ${TV.rim}, inset 0 3px 0 rgba(255, 236, 200, 0.2),` +
    ` inset 0 -1px 0 rgba(0, 0, 0, 0.6); }`,
  '.br-tv .br-row { gap: 14px; padding: 0 22px; }',
  `.br-tv .br-screw { position: absolute; width: 7px; height: 7px; border-radius: 50%;` +
    ` background: radial-gradient(circle at 35% 30%, ${TV.brassLight}, ${TV.brassDark} 75%);` +
    ` box-shadow: 0 1px 1px rgba(0, 0, 0, 0.6); }`,
  `.br-tv .br-screw::after { content: ''; position: absolute; left: 1px; right: 1px; top: 3px;` +
    ` height: 1px; background: rgba(0, 0, 0, 0.65); transform: rotate(35deg); }`,
  `.br-tv .br-badge { padding: 4px 6px; border-radius: 3px; background: ${TV.stripDark};` +
    ` box-shadow: inset 0 0 0 1px ${TV.brassDark}, 0 1px 0 rgba(255, 236, 200, 0.15); }`,
  `.br-tv .br-grille { flex: 1 1 auto; min-width: 0; height: 26px; border-radius: 4px;` +
    ` background: repeating-linear-gradient(180deg, ${TV.grille} 0 2px, ${TV.strip} 2px 4px);` +
    ` box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.8), 0 1px 0 rgba(255, 236, 200, 0.12); }`,
  `.br-tv .br-knob { position: relative; flex: none; width: 28px; height: 28px; border-radius: 50%;` +
    ` background: radial-gradient(circle at 35% 30%, ${TV.brassLight} 0%, ${TV.brass} 45%,` +
    ` ${TV.brassDark} 100%); box-shadow: 0 2px 3px rgba(0, 0, 0, 0.6),` +
    ` inset 0 -2px 2px rgba(0, 0, 0, 0.35); }`,
  `.br-tv .br-knob::after { content: ''; position: absolute; left: 13px; top: 3px; width: 2px;` +
    ` height: 9px; border-radius: 1px; background: ${TV.stripDark}; }`,
  '.br-tv .br-knob--second::after { transform: rotate(-60deg); transform-origin: 1px 11px; }',
  `.br-tv .br-lamp-ring { flex: none; width: 14px; height: 14px; border-radius: 50%;` +
    ` background: ${TV.rim}; display: flex; align-items: center; justify-content: center; }`,
  `.br-tv .br-lamp { width: 8px; height: 8px; border-radius: 50%; background: ${TV.lamp};` +
    ` box-shadow: 0 0 5px 1px rgba(242, 168, 60, 0.7); }`,
  `.br-tv .br-control { background: ${TV.stripDark};` +
    ` box-shadow: inset 0 0 0 1px ${TV.brassDark}; }`,
  `.br-tv .br-line { background: ${TV.linePlate}; border-radius: 4px; }`,
  `.br-tv .br-cover { background: ${TV.cover}; }`,
].join('\n');

const PHONE_CSS = [
  '.br-phone [hidden] { display: none !important; }',
  // The Backdrop: a plain, opaque cover over the window outside the Handset. It takes
  // pointer events, so nothing under it can be clicked, and no touch scroll starts on it.
  `.br-phone .br-backdrop { position: absolute; pointer-events: auto; touch-action: none;` +
    ` background: ${PHONE.backdrop}; }`,
  '.br-phone .br-strip { touch-action: none; }',
  // The rounded shell: the top part and the deck paint the Backdrop colour and draw the
  // shell in a ::before layer, so the body's rounded corners never let the page show.
  `.br-phone .br-strip--top, .br-phone .br-strip--bottom { background: ${PHONE.backdrop}; }`,
  ".br-phone .br-strip--top::before, .br-phone .br-strip--bottom::before { content: '';" +
    ' position: absolute; inset: 0; pointer-events: none; }',
  // Two-tone body: a lighter slate shell along the top and sides, lit along its outer edge,
  // with a parting seam a few pixels in, like the TV's bezel highlight and rim.
  `.br-phone .br-strip--top::before { border-radius: 20px 20px 0 0;` +
    ` background: linear-gradient(180deg, ${PHONE.bodyLight} 0%,` +
    ` ${PHONE.body} 45%, ${PHONE.bodyDark} 100%); box-shadow:` +
    ` inset 0 1px 0 rgba(255, 255, 255, 0.3), inset 1px 0 0 rgba(255, 255, 255, 0.18),` +
    ` inset -1px 0 0 rgba(0, 0, 0, 0.5), inset 0 -1px 0 ${PHONE.rim}; }`,
  `.br-phone .br-strip--left { background: linear-gradient(90deg, ${PHONE.bodyLight} 0%,` +
    ` ${PHONE.body} 45%, ${PHONE.bodyDark} 100%); box-shadow:` +
    ` inset 1px 0 0 rgba(255, 255, 255, 0.24), inset 3px 0 0 rgba(0, 0, 0, 0.3),` +
    ` inset 4px 0 0 rgba(255, 255, 255, 0.08), inset -1px 0 0 ${PHONE.rim}; }`,
  `.br-phone .br-strip--right { background: linear-gradient(270deg, ${PHONE.body} 0%,` +
    ` ${PHONE.bodyDark} 100%); box-shadow:` +
    ` inset -1px 0 0 rgba(0, 0, 0, 0.5), inset -3px 0 0 rgba(0, 0, 0, 0.3),` +
    ` inset -4px 0 0 rgba(255, 255, 255, 0.08), inset 1px 0 0 ${PHONE.rim}; }`,
  // The keypad deck: the body's darker second tone, under a seam (a dark groove and a lit
  // lip), with a rounded chin.
  `.br-phone .br-strip--bottom::before { border-radius: 0 0 24px 24px;` +
    ` background: linear-gradient(180deg, ${PHONE.deck} 0%,` +
    ` ${PHONE.deckDark} 100%); box-shadow: inset 0 1px 0 ${PHONE.rim},` +
    ` inset 0 2px 0 ${PHONE.rim}, inset 0 3px 0 rgba(255, 255, 255, 0.16),` +
    ` inset 1px 0 0 rgba(255, 255, 255, 0.1), inset -1px 0 0 rgba(0, 0, 0, 0.5),` +
    ` inset 0 -1px 0 rgba(0, 0, 0, 0.6); }`,
  // The Slim_Handset in the phone window (tasks 37 to 41): the whole window is the phone, so
  // the top strip's shell has small rounded upper corners and the chin is a thin strip of the
  // body's own slate with rounded lower corners; no keypad deck, no seam groove.
  '.br-phone.br-deck-slim .br-strip--top::before { border-radius: 12px 12px 0 0; }',
  `.br-phone.br-deck-slim .br-strip--bottom::before { border-radius: 0 0 10px 10px;` +
    ` background: linear-gradient(180deg, ${PHONE.body} 0%, ${PHONE.bodyDark} 100%);` +
    ` box-shadow: inset 0 1px 0 ${PHONE.rim}, inset 1px 0 0 rgba(255, 255, 255, 0.18),` +
    ` inset -1px 0 0 rgba(0, 0, 0, 0.5), inset 0 -1px 0 rgba(0, 0, 0, 0.6); }`,
  // Every drawn part is placed from handsetLayout and takes no pointer events.
  '.br-phone .br-part { position: absolute; box-sizing: border-box; pointer-events: none; }',
  `.br-phone .br-lcd { display: flex; align-items: flex-end; justify-content: center;` +
    ` padding: 2px 3px; background: ${PHONE.lcdPale}; box-shadow: 0 0 0 1px ${PHONE.rim}; }`,
  // The earpiece grille: a recessed plate with two staggered rows of small holes.
  `.br-phone .br-earpiece { border-radius: 5px; background:` +
    ` radial-gradient(circle, ${PHONE.grilleHole} 0 1.1px, transparent 1.5px) 1px 0 / 6px 5px,` +
    ` radial-gradient(circle, ${PHONE.grilleHole} 0 1.1px, transparent 1.5px) 4px 2.5px / 6px 5px,` +
    ` ${PHONE.grillePlate}; box-shadow: 0 0 0 1px ${PHONE.rim},` +
    ` inset 0 1px 2px rgba(0, 0, 0, 0.8), 0 1px 0 1px rgba(255, 255, 255, 0.12); }`,
  `.br-phone .br-badge { display: flex; align-items: center; justify-content: center;` +
    ` padding: 3px 5px; border-radius: 2px; background: ${PHONE.rim};` +
    ` box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1), 0 1px 0 rgba(255, 255, 255, 0.1); }`,
  `.br-phone .br-softkey { border-radius: 6px;` +
    ` background: linear-gradient(180deg, ${PHONE.keyLight}, ${PHONE.key});` +
    ` box-shadow: 0 1px 2px rgba(0, 0, 0, 0.6), inset 0 1px 0 rgba(255, 255, 255, 0.25); }`,
  // The D-pad: a domed disc with an OK button in the middle and four direction nubs.
  `.br-phone .br-dpad { border-radius: 50%; background: radial-gradient(circle at 40% 32%,` +
    ` ${PHONE.keyLight} 0%, ${PHONE.key} 50%, ${PHONE.keyDark} 100%);` +
    ` box-shadow: 0 1px 2px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.25); }`,
  `.br-phone .br-dpad::before { content: ''; position: absolute; inset: 32%;` +
    ` border-radius: 50%; background: ${PHONE.deck};` +
    ` box-shadow: inset 0 1px 1px rgba(0, 0, 0, 0.7), 0 1px 0 rgba(255, 255, 255, 0.18); }`,
  `.br-phone .br-dpad::after { content: ''; position: absolute; inset: 2px; background:` +
    ` radial-gradient(circle, ${PHONE.deckDark} 0 1.4px, transparent 1.9px) 50% 0 / 6px 6px no-repeat,` +
    ` radial-gradient(circle, ${PHONE.deckDark} 0 1.4px, transparent 1.9px) 50% 100% / 6px 6px no-repeat,` +
    ` radial-gradient(circle, ${PHONE.deckDark} 0 1.4px, transparent 1.9px) 0 50% / 6px 6px no-repeat,` +
    ` radial-gradient(circle, ${PHONE.deckDark} 0 1.4px, transparent 1.9px) 100% 50% / 6px 6px no-repeat; }`,
  // The keys operate the site (Requirement 16): real buttons, so the layer takes no events of
  // its own but each key does. The D-pad's three buttons sit inside its disc.
  '.br-phone .br-keys { position: absolute; inset: 0; pointer-events: none; }',
  `.br-phone .br-key { display: flex; align-items: center; justify-content: center;` +
    ` border-radius: 3px; background: linear-gradient(180deg, ${PHONE.keyLight} 0%,` +
    ` ${PHONE.key} 100%); box-shadow: 0 1px 0 rgba(0, 0, 0, 0.65),` +
    ` inset 0 1px 0 rgba(255, 255, 255, 0.22); }`,
  `.br-phone button.br-hkey { appearance: none; margin: 0; padding: 0; border: 0; font: inherit;` +
    ` color: inherit; cursor: pointer; pointer-events: auto; touch-action: manipulation; }`,
  `.br-phone button.br-hkey:active { transform: translateY(1px); background: ${PHONE.keyDark};` +
    ` box-shadow: inset 0 2px 3px rgba(0, 0, 0, 0.8); }`,
  `.br-phone button.br-hkey:focus-visible { outline: 2px solid ${FOCUS_RING}; outline-offset: 1px;` +
    ` box-shadow: 0 0 0 4px ${FOCUS_OUTER}; }`,
  ".br-phone button.br-hkey[aria-disabled='true'] { cursor: default; opacity: 0.55; }",
  '.br-phone .br-dpad-btn { position: absolute; background: transparent; border-radius: 50%; }',
  '.br-phone .br-dpad-up { left: 25%; top: 0; width: 50%; height: 34%; }',
  '.br-phone .br-dpad-center { left: 34%; top: 34%; width: 32%; height: 32%; }',
  '.br-phone .br-dpad-down { left: 25%; bottom: 0; width: 50%; height: 34%; }',
  `.br-phone button.br-dpad-btn:active { background: rgba(0, 0, 0, 0.4); box-shadow: none;` +
    ` transform: none; }`,
  // Each key holds its digit at 1× (Deck_Strip keys) and 2× (full keypad keys).
  '.br-phone .br-cap--big { display: none; }',
  '.br-phone.br-deck-keypad .br-cap--big { display: block; }',
  '.br-phone.br-deck-keypad .br-cap--small { display: none; }',
  `.br-phone .br-control { position: absolute; background: ${PHONE.deckDark};` +
    ` box-shadow: inset 0 0 0 1px ${PHONE.key}, 0 1px 0 rgba(255, 255, 255, 0.1); }`,
  `.br-phone .br-control:focus-visible { box-shadow: 0 0 0 4px ${FOCUS_OUTER}; }`,
  `.br-phone .br-line { background: ${PHONE.lcdPale}; border: 2px solid ${PHONE.lcdDark}; }`,
  `.br-phone .br-cover { background: ${PHONE.cover}; }`,
].join('\n');

// ---------------------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------------------

/** A canvas holding `text` in the Bitmap_Font at a whole `scale`, in `ink`, transparent ground. */
function bitmapCanvas(
  doc: Document,
  text: string,
  scale: number,
  ink: string,
  rows?: number,
): HTMLCanvasElement {
  const bitmap = textBitmap(text);
  const height = Math.min(bitmap.height, rows ?? bitmap.height);
  const canvas = createEl(doc, 'canvas', { className: 'br-bitmap' });
  canvas.width = Math.max(1, bitmap.width * scale);
  canvas.height = Math.max(1, height * scale);
  setStyle(canvas, 'width', `${canvas.width}px`);
  setStyle(canvas, 'height', `${canvas.height}px`);
  const ctx = canvas.getContext('2d');
  if (ctx !== null) {
    ctx.fillStyle = ink;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < bitmap.width; x += 1) {
        if (bitmap.bits[y * bitmap.width + x] === 1) ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
  }
  return canvas;
}

function decor(doc: Document, className: string): HTMLDivElement {
  return createEl(doc, 'div', { className, attrs: { 'aria-hidden': 'true' } });
}

/** The rabbit-ears antenna drawing: a dome base and two telescopic rods with ball tips. */
function antennaSvg(doc: Document): SVGSVGElement {
  const svg = createSvgEl(doc, 'svg', {
    width: '40',
    height: '36',
    viewBox: '0 0 40 36',
    'aria-hidden': 'true',
    focusable: 'false',
  });
  const rod = (x2: string, y2: string): SVGLineElement =>
    createSvgEl(doc, 'line', {
      x1: '20',
      y1: '27',
      x2,
      y2,
      stroke: TV.brassLight,
      'stroke-width': '1.6',
      'stroke-linecap': 'round',
    });
  svg.append(
    rod('7', '4'),
    rod('33', '3'),
    createSvgEl(doc, 'circle', { cx: '7', cy: '4', r: '2', fill: TV.brassLight }),
    createSvgEl(doc, 'circle', { cx: '33', cy: '3', r: '2', fill: TV.brassLight }),
    createSvgEl(doc, 'path', { d: 'M8 34 Q20 18 32 34 Z', fill: '#22241f' }),
    createSvgEl(doc, 'path', {
      d: 'M12 31 Q20 22 28 31',
      fill: 'none',
      stroke: 'rgba(255, 236, 200, 0.35)',
      'stroke-width': '1',
    }),
    createSvgEl(doc, 'circle', { cx: '20', cy: '27', r: '2.2', fill: TV.brass }),
  );
  return svg;
}

/** The raise-phone drawing: a small handset with an up arrow beside it. Flat, hard-edged. */
function raiseSvg(doc: Document): SVGSVGElement {
  const svg = createSvgEl(doc, 'svg', {
    width: '30',
    height: '24',
    viewBox: '0 0 30 24',
    'aria-hidden': 'true',
    focusable: 'false',
    'shape-rendering': 'crispEdges',
  });
  svg.append(
    createSvgEl(doc, 'rect', { x: '4', y: '5', width: '9', height: '16', fill: PHONE.lcdPale }),
    createSvgEl(doc, 'rect', { x: '6', y: '8', width: '5', height: '5', fill: PHONE.lcdDark }),
    createSvgEl(doc, 'rect', { x: '7', y: '1', width: '2', height: '4', fill: PHONE.lcdPale }),
    createSvgEl(doc, 'rect', { x: '21', y: '6', width: '2', height: '14', fill: PHONE.lcdPale }),
    createSvgEl(doc, 'rect', { x: '19', y: '8', width: '6', height: '2', fill: PHONE.lcdPale }),
    createSvgEl(doc, 'rect', { x: '17', y: '10', width: '2', height: '2', fill: PHONE.lcdPale }),
    createSvgEl(doc, 'rect', { x: '25', y: '10', width: '2', height: '2', fill: PHONE.lcdPale }),
  );
  return svg;
}

/** The handset's five reception bars, hard-edged, filled up to `bars`. */
interface Bars {
  readonly svg: SVGSVGElement;
  set(bars: number): void;
}

function receptionBars(doc: Document): Bars {
  const svg = createSvgEl(doc, 'svg', {
    width: '29',
    height: '12',
    viewBox: '0 0 29 12',
    'aria-hidden': 'true',
    focusable: 'false',
    'shape-rendering': 'crispEdges',
  });
  const rects: SVGRectElement[] = [];
  for (let i = 0; i < 5; i += 1) {
    const h = 4 + 2 * i;
    const rect = createSvgEl(doc, 'rect', {
      x: String(i * 6 + 0.5),
      y: String(12 - h + 0.5),
      width: '4',
      height: String(h - 1),
      stroke: PHONE.lcdDark,
      'stroke-width': '1',
      fill: PHONE.lcdDark,
    });
    rects.push(rect);
    svg.append(rect);
  }
  let shown = -1;
  return {
    svg,
    set(bars) {
      const n = Math.max(0, Math.min(5, Math.round(bars)));
      if (n === shown) return;
      shown = n;
      rects.forEach((rect, i) => rect.setAttribute('fill', i < n ? PHONE.lcdDark : 'none'));
    },
  };
}

// ---------------------------------------------------------------------------------------
// The Device
// ---------------------------------------------------------------------------------------

function px(value: number): string {
  return `${Number.isFinite(value) ? value : 0}px`;
}

function placeEl(el: HTMLElement, box: Box): void {
  setStyle(el, 'left', px(box.left));
  setStyle(el, 'top', px(box.top));
  setStyle(el, 'width', px(Math.max(0, box.width)));
  setStyle(el, 'height', px(Math.max(0, box.height)));
}

/** Places a part at `box`, or hides it when there is no room for it (null). */
function placePart(el: HTMLElement, box: Box | null): void {
  const hide = box === null;
  if (el.hidden !== hide) el.hidden = hide;
  if (box !== null) placeEl(el, box);
}

/** A viewport box in the coordinates of a strip whose box is `strip`. */
function inStrip(b: Box | null, strip: Box): Box | null {
  if (b === null) return null;
  return { left: b.left - strip.left, top: b.top - strip.top, width: b.width, height: b.height };
}

function isHandsetFrame(layout: FrameLayout): layout is HandsetFrame {
  return 'body' in layout && 'backdrop' in layout;
}

/** Places every Handset part and the Backdrop pieces, from `phoneFrame`. */
function placeHandset(
  parts: HandsetParts,
  control: HTMLElement,
  backdrops: readonly HTMLElement[],
  layout: HandsetFrame,
): void {
  const p = layout.parts;
  const top = layout.top;
  const deck = layout.bottom;
  placePart(parts.lcd, inStrip(p.lcd, top));
  placePart(parts.badge, inStrip(p.badge, top));
  placePart(parts.earpiece, inStrip(p.earpiece, top));
  parts.softKeys.forEach((el, i) => placePart(el, inStrip(p.softKeys[i] ?? null, deck)));
  placePart(parts.dpad, inStrip(p.dpad, deck));
  parts.keys.forEach((el, i) => placePart(el, inStrip(p.keys[i] ?? null, deck)));
  // The control is a child of the frame, not of a strip, so the same button sits on the
  // Keypad_Deck of the wide Handset or on the Slim_Handset's top strip.
  setStyle(control, 'left', px(p.control.left));
  setStyle(control, 'top', px(p.control.top));
  backdrops.forEach((el, i) => placePart(el, layout.backdrop[i] ?? null));
}

function viewportOf(win: Window): Box {
  const el = win.document.documentElement;
  const width = el.clientWidth > 0 ? el.clientWidth : win.innerWidth;
  const height = el.clientHeight > 0 ? el.clientHeight : win.innerHeight;
  return { left: 0, top: 0, width, height };
}

function mediaFacts(el: HTMLMediaElement): MediaFacts {
  return { paused: el.paused, ended: el.ended };
}

/** The page's address, read only, to notice in-page navigation; '' if it cannot be read. */
function hrefOf(win: Window): string {
  try {
    return win.location.href;
  } catch {
    return '';
  }
}

/** A handle that does nothing, for a Device that could not be built. */
function inertDevice(win: Window): DeviceHandle {
  return {
    screen: () => bareLayout(viewportOf(win)).screen,
    update() {},
    destroy() {},
  };
}

/**
 * Mounts the Device.
 *
 * Invariants:
 * - adds exactly two nodes to the page, both our own Shadow_Hosts on `documentElement`:
 *   the frame host at once (with `windowFrame` it draws the TV_Cabinet or the Handset at
 *   every signal), and the Off_Air_Cover only while Blocked; never touches another node
 *   except to pause and resume media and leave fullscreen while Blocked;
 * - places every part from `frameLayout('tv', viewport)`, from `phoneFrame(viewport,
 *   placed column, limits, badge)` for the phone kind (the Slim_Handset up to 600 px wide,
 *   `handsetFrame` above), or from `bareLayout` with
 *   `windowFrame` off, on each `update` and on `resize`; nothing is drawn inside the
 *   Screen except, while Blocked, the off-air line plate; `screen()` is that layout's
 *   Screen, so the renderers and the Off_Air_Cover stay inside the phone's screen;
 * - phone kind with `windowFrame`: the Backdrop pieces cover the window outside the body,
 *   take pointer events and are `aria-hidden`; a wheel or touch-move that starts on the
 *   body or the Backdrop has its default prevented; with `options.handset` the Main_Column
 *   is measured at mount, on `resize`, `popstate`, the document becoming visible and a
 *   changed `location.href`, and at most every COLUMN_MEASURE_MS while a MutationObserver
 *   on the document reports changes, never while hidden; each measurement goes through
 *   `settleColumn`, a pending run gets a timer for `settleDueMs`, and the Handset is laid
 *   out again only when the placed column changes;
 * - `update` applies `deviceView(input)`: the lamp's opacity, the bars, whether a use of
 *   an Own_Control counts (`aria-disabled` while not), and the block. Entering the block
 *   attaches the cover over the Screen, shows the off-air line, announces
 *   OFF_AIR_ANNOUNCEMENT once in the live region, adds the Input_Filter (one capture,
 *   non-passive listener per FILTERED_EVENTS type on the window), pauses the media
 *   `planPause` names and leaves fullscreen; while Blocked a capture `play` listener and a
 *   sweep at most every 250 ms keep the media paused; leaving the block undoes all of it
 *   and resumes exactly the media `planResume` names, each once;
 * - the Input_Filter stops an event only when `swallowsEvent(blocked, own)` is true, where
 *   `own` means its composed path holds one of our controls, and prevents its default only
 *   as `preventsKey` (key events) or `preventsEvent` (others) say;
 * - the Antenna_Control counts one use per pointer drag of ANTENNA_DRAG_PX and per keyboard
 *   click; the Raise_Phone_Control counts every click; each counted use calls
 *   `options.onUse(event.timeStamp)` only while the last view's `controlUsable` is true;
 * - the wide Handset's keys are buttons named from `keyLabel` and are Own_Controls. A press
 *   asks `keyAction(key, site, blocked)` and performs only that: back, a path on the page's
 *   own origin, or a scroll of `scrollDelta` (smooth unless `options.calm()`); while Blocked
 *   (a Burst lifts the block) a press does nothing and the keys carry `aria-disabled`. The
 *   Slim_Handset has none of these keys;
 * - any throw tears the Device down (lifting the block) and calls `options.onError` once,
 *   with nothing logged; `destroy` is idempotent and also clears the measuring timer and
 *   disconnects the observer. A Device that cannot be built calls
 *   `onError` and returns a handle that does nothing.
 */
export function mountDevice(win: Window, options: DeviceOptions): DeviceHandle {
  try {
    return buildDevice(win, options);
  } catch {
    try {
      options.onError?.();
    } catch {
      // Swallowed: the Effects never raise an uncaught error or log.
    }
    return inertDevice(win);
  }
}

function buildDevice(win: Window, options: DeviceOptions): DeviceHandle {
  const doc = win.document;
  const { kind } = options;
  const css = [SHARED_CSS, kind === 'tv' ? TV_CSS : PHONE_CSS].join('\n');
  const kindClass = kind === 'tv' ? 'br-tv' : 'br-phone';

  const frameHost: ShadowHost = createShadowHost(doc, {
    tagName: DEVICE_HOST_TAG,
    position: 'fixed',
    css,
    zIndex: DEVICE_Z_INDEX,
    mount: doc.documentElement,
  });
  const coverHost: ShadowHost = createShadowHost(doc, {
    tagName: COVER_HOST_TAG,
    position: 'fixed',
    css,
    zIndex: COVER_Z_INDEX,
    mount: doc.documentElement,
  });
  // The cover's own sheet says `.br-tv .br-cover`, so the wrapper carries the kind.
  coverHost.layers.className = `br-layers ${kindClass}`;
  const coverFill = createEl(doc, 'div', { className: 'br-cover' });
  coverHost.layers.appendChild(coverFill);
  // The cover must take pointer events: the wrapper's rule says none, so it is lifted here.
  setStyle(coverHost.layers, 'pointer-events', 'auto');
  setStyle(coverFill, 'pointer-events', 'auto');

  // The frame sits beside the aria-hidden wrapper, so its controls stay accessible.
  const frame = createEl(doc, 'div', { className: `br-frame ${kindClass}` });
  frameHost.root.appendChild(frame);

  const strips = {
    top: decor(doc, 'br-strip br-strip--top'),
    right: decor(doc, 'br-strip br-strip--right'),
    bottom: createEl(doc, 'div', { className: 'br-strip br-strip--bottom' }),
    left: decor(doc, 'br-strip br-strip--left'),
  };
  const corners = [0, 1, 2, 3].map(() => decor(doc, 'br-corner'));
  const radius = CORNER_RADIUS[kind];
  const rimColour = kind === 'tv' ? TV.rim : PHONE.rim;
  const fillColour = kind === 'tv' ? TV.bezel : PHONE.body;
  const cornerAt = ['100% 100%', '0% 100%', '100% 0%', '0% 0%'];
  corners.forEach((corner, i) => {
    setStyle(
      corner,
      'background',
      `radial-gradient(circle at ${cornerAt[i] ?? '0% 0%'}, transparent ${radius - 1.5}px,` +
        ` ${rimColour} ${radius - 1}px, ${rimColour} ${radius}px, ${fillColour} ${radius + 0.5}px)`,
    );
  });

  // Controls: the only focusable, named elements we add.
  const controls = new Set<EventTarget>();
  let usable = false;
  const guard = createErrorGuard(() => teardown(), options.onError);
  const use = (nowMs: number): void => {
    if (usable) options.onUse(nowMs);
  };

  const control = createEl(doc, 'button', {
    className: 'br-control',
    attrs: {
      type: 'button',
      'aria-label': kind === 'tv' ? 'Adjust antenna' : 'Raise phone',
    },
  });
  control.append(kind === 'tv' ? antennaSvg(doc) : raiseSvg(doc));
  controls.add(control);

  // The wide Handset's keys (Requirement 16): each press asks `keyAction` what to do on this
  // site and does only that. `blocked` and `layout` are the Device's own state, set below.
  const keyButtons: HTMLElement[] = [];
  const keysDisabled = false;
  const siteNow = (): string => {
    try {
      return siteForHost(win.location.hostname);
    } catch {
      return 'other';
    }
  };
  const perform = (action: KeyAction): void => {
    switch (action.kind) {
      case 'back':
        win.history.back();
        return;
      case 'go': {
        const here = win.location;
        const url = new URL(action.path, here.origin);
        const same = url.pathname === here.pathname && url.search === here.search;
        if (url.origin === here.origin && !same) here.assign(url.href);
        return;
      }
      case 'scroll':
        win.scrollBy({
          top: scrollDelta(action.direction, layout.screen.height),
          left: 0,
          behavior: scrollBehaviour(options.calm?.() ?? false),
        });
    }
  };
  const press = (id: string): void => {
    const action = keyAction(id, siteNow(), blocked);
    if (action === null) return;
    try {
      perform(action);
    } catch {
      // A key that cannot act does nothing.
    }
  };

  const removers: (() => void)[] = [];
  const stopHere = (event: Event): void => event.stopPropagation();
  for (const type of [
    'pointerdown',
    'pointermove',
    'pointerup',
    'pointercancel',
    'mousedown',
    'mouseup',
    'click',
    'dblclick',
    'auxclick',
    'keydown',
    'keyup',
  ]) {
    removers.push(listen(control, type, stopHere, guard));
  }
  if (kind === 'tv') {
    let drag: { x: number; y: number; path: number; counted: boolean } | null = null;
    removers.push(
      listen<PointerEvent>(
        control,
        'pointerdown',
        (event) => {
          drag = { x: event.clientX, y: event.clientY, path: 0, counted: false };
          try {
            control.setPointerCapture(event.pointerId);
          } catch {
            // A pointer that cannot be captured still drags while it stays on the button.
          }
        },
        guard,
      ),
      listen<PointerEvent>(
        control,
        'pointermove',
        (event) => {
          const current = drag;
          if (current === null) return;
          current.path += Math.hypot(event.clientX - current.x, event.clientY - current.y);
          current.x = event.clientX;
          current.y = event.clientY;
          if (!current.counted && current.path >= ANTENNA_DRAG_PX) {
            current.counted = true;
            use(event.timeStamp);
          }
        },
        guard,
      ),
      listen(
        control,
        'pointerup',
        () => {
          drag = null;
        },
        guard,
      ),
      listen(
        control,
        'pointercancel',
        () => {
          drag = null;
        },
        guard,
      ),
      // Enter and Space on the button give a click with detail 0; a plain mouse click does not count.
      listen<MouseEvent>(
        control,
        'click',
        (event) => {
          if (event.detail === 0) use(event.timeStamp);
        },
        guard,
      ),
    );
  } else {
    removers.push(listen<MouseEvent>(control, 'click', (event) => use(event.timeStamp), guard));
  }

  // The drawings on the strips.
  const row = createEl(doc, 'div', { className: 'br-row' });
  const badgeInk = kind === 'tv' ? TV.brassLight : PHONE.lcdPale;
  const badge = decor(doc, kind === 'tv' ? 'br-badge' : 'br-part br-badge');
  badge.appendChild(
    kind === 'tv'
      ? bitmapCanvas(doc, MAKER_BADGE, 2, badgeInk)
      : bitmapCanvas(doc, MAKER_BADGE, 1, badgeInk, CAP_ROWS),
  );
  let lamp: HTMLDivElement | null = null;
  let bars: Bars | null = null;
  let handset: HandsetParts | null = null;
  if (kind === 'tv') {
    const lampRing = decor(doc, 'br-lamp-ring');
    lamp = decor(doc, 'br-lamp');
    lampRing.appendChild(lamp);
    row.append(
      badge,
      decor(doc, 'br-grille'),
      decor(doc, 'br-knob'),
      decor(doc, 'br-knob br-knob--second'),
      lampRing,
      control,
    );
    for (const [left, top] of [
      ['5px', '6px'],
      ['calc(100% - 12px)', '6px'],
      ['5px', 'calc(100% - 13px)'],
      ['calc(100% - 12px)', 'calc(100% - 13px)'],
    ] as const) {
      const screw = decor(doc, 'br-screw');
      setStyle(screw, 'left', left);
      setStyle(screw, 'top', top);
      strips.bottom.appendChild(screw);
    }
    strips.bottom.appendChild(row);
  } else {
    // The Handset: every part is placed from phoneFrame on each relayout.
    const lcd = decor(doc, 'br-part br-lcd');
    bars = receptionBars(doc);
    lcd.appendChild(bars.svg);
    const earpiece = decor(doc, 'br-part br-earpiece');
    strips.top.append(lcd, badge, earpiece);
    // The keys operate the site (Requirement 16): real, named buttons, Tab-reachable and
    // Own_Controls, so the Input_Filter lets them through; `press` does nothing while Blocked.
    const makeKey = (id: string, className: string): HTMLElement => {
      const button = createEl(doc, 'button', {
        className: `br-part br-hkey ${className}`,
        attrs: { type: 'button', 'aria-label': keyLabel(id, siteNow()), 'aria-disabled': 'false' },
      });
      controls.add(button);
      keyButtons.push(button);
      for (const type of KEY_STOP_EVENTS) removers.push(listen(button, type, stopHere, guard));
      removers.push(listen(button, 'click', () => press(id), guard));
      return button;
    };
    const softKeys = [makeKey('softLeft', 'br-softkey'), makeKey('softRight', 'br-softkey')];
    const dpad = createEl(doc, 'div', { className: 'br-part br-dpad' });
    dpad.append(
      makeKey('up', 'br-dpad-btn br-dpad-up'),
      makeKey('center', 'br-dpad-btn br-dpad-center'),
      makeKey('down', 'br-dpad-btn br-dpad-down'),
    );
    const keyLayer = createEl(doc, 'div', { className: 'br-keys' });
    const keys = HANDSET_KEY_CAPS.map((cap) => {
      const key = makeKey(cap, 'br-key');
      const small = bitmapCanvas(doc, cap, 1, PHONE.keyInk, CAP_ROWS);
      small.classList.add('br-cap', 'br-cap--small');
      const big = bitmapCanvas(doc, cap, 2, PHONE.keyInk, CAP_ROWS);
      big.classList.add('br-cap', 'br-cap--big');
      key.append(small, big);
      keyLayer.appendChild(key);
      return key;
    });
    strips.bottom.append(...softKeys, dpad, keyLayer);
    const plate = textBitmap(MAKER_BADGE);
    handset = {
      lcd,
      badge,
      earpiece,
      softKeys,
      dpad,
      keys,
      badgeSize: {
        width: plate.width + 2 * BADGE_PAD_X,
        height: Math.min(plate.height, CAP_ROWS) + 2 * BADGE_PAD_Y,
      },
    };
  }

  // The Handset's Backdrop: under the body, over the page, in the frame host (task 30).
  const backdrops =
    kind === 'phone' ? [0, 1, 2, 3].map(() => decor(doc, 'br-backdrop')) : [];
  for (const piece of backdrops) piece.hidden = true;

  if (options.windowFrame) {
    frame.append(...backdrops, strips.top, strips.right, strips.bottom, strips.left, ...corners);
    // The Handset's Raise_Phone_Control is placed in the frame from `parts.control`.
    if (kind === 'phone') frame.append(control);
  }

  // The off-air line plate and the live region.
  const line = decor(doc, 'br-line');
  line.hidden = true;
  frame.appendChild(line);
  let lineScale = 0;
  const live = createEl(doc, 'div', {
    className: 'br-live',
    attrs: { role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' },
  });
  frameHost.root.appendChild(live);

  // Layout. The Handset is laid out from the column the Column_Settle has placed.
  const limits: ScreenLimits = options.handset?.limits ?? HANDSET_SCREEN_LIMITS.instagram;
  const badgeSize: Size = handset?.badgeSize ?? { width: 0, height: 0 };
  let settle: ColumnSettle = startColumnSettle();
  const layoutFor = (viewport: Box): FrameLayout => {
    if (!options.windowFrame) return bareLayout(viewport);
    if (kind === 'tv') return frameLayout('tv', viewport);
    return phoneFrame(viewport, settle.placed, limits, badgeSize);
  };
  let layout: FrameLayout = layoutFor(viewportOf(win));
  const relayout = (): void => {
    layout = layoutFor(viewportOf(win));
    placeEl(strips.top, layout.top);
    placeEl(strips.right, layout.right);
    placeEl(strips.bottom, layout.bottom);
    placeEl(strips.left, layout.left);
    if (handset !== null && isHandsetFrame(layout)) {
      placeHandset(handset, control, backdrops, layout);
      frame.classList.toggle('br-deck-keypad', layout.deck === 'keypad');
      frame.classList.toggle('br-deck-slim', layout.deck === 'slim');
    }
    const s = layout.screen;
    const r = Math.min(radius, Math.floor(s.width / 2), Math.floor(s.height / 2));
    const spots: readonly Box[] = [
      { left: s.left, top: s.top, width: r, height: r },
      { left: s.left + s.width - r, top: s.top, width: r, height: r },
      { left: s.left, top: s.top + s.height - r, width: r, height: r },
      { left: s.left + s.width - r, top: s.top + s.height - r, width: r, height: r },
    ];
    corners.forEach((corner, i) => {
      const spot = spots[i];
      if (spot !== undefined) placeEl(corner, spot);
    });
    coverHost.place(s);
    if (!line.hidden) placeLine();
  };

  const placeLine = (): void => {
    const s = layout.screen;
    const scale = s.width >= 720 ? 3 : 2;
    if (scale !== lineScale) {
      lineScale = scale;
      const ink = kind === 'tv' ? TV.lineInk : PHONE.lcdDark;
      const text = kind === 'tv' ? OFF_AIR_TV_LINE : OFF_AIR_PHONE_LINE;
      line.replaceChildren(bitmapCanvas(doc, text, scale, ink));
    }
    const bitmap = textBitmap(kind === 'tv' ? OFF_AIR_TV_LINE : OFF_AIR_PHONE_LINE);
    const pad = 4 * scale;
    const border = kind === 'phone' ? 4 : 0;
    const w = bitmap.width * scale + 2 * pad + border;
    const h = bitmap.height * scale + 2 * pad + border;
    setStyle(line, 'padding', `${pad}px`);
    placeEl(line, {
      left: Math.round(s.left + (s.width - w) / 2),
      top: Math.round(s.top + s.height - h - Math.max(8, s.height * 0.06)),
      width: w,
      height: h,
    });
    setStyle(line, 'visibility', w <= s.width && h <= s.height ? 'visible' : 'hidden');
  };

  // The block.
  let blocked = false;
  let ledger: readonly HTMLMediaElement[] = [];
  let sweptAtMs = Number.NEGATIVE_INFINITY;
  const blockRemovers: (() => void)[] = [];

  const fromOwnControl = (event: Event): boolean =>
    event.composedPath().some((node) => controls.has(node));

  const onInput = (event: Event): void => {
    if (!swallowsEvent(blocked, fromOwnControl(event))) return;
    event.stopImmediatePropagation();
    if (!event.cancelable) return;
    if (event.type.startsWith('key')) {
      if (preventsKey(event as KeyboardEvent)) event.preventDefault();
    } else if (preventsEvent(event.type)) {
      event.preventDefault();
    }
  };

  const sweep = (): void => {
    sweptAtMs = win.performance.now();
    const media = Array.from(doc.querySelectorAll<HTMLMediaElement>('video, audio'));
    const plan = planPause(
      media.map((el) => [el, mediaFacts(el)] as const),
      ledger,
    );
    ledger = plan.ledger;
    for (const el of plan.pause) {
      try {
        el.pause();
      } catch {
        // An element that cannot be paused is skipped.
      }
    }
  };

  const leaveFullscreen = (): void => {
    if (doc.fullscreenElement === null) return;
    try {
      doc.exitFullscreen().catch(() => undefined);
    } catch {
      // A document that cannot leave fullscreen keeps the block on the frame's own layers.
    }
  };

  const enterBlock = (): void => {
    blocked = true;
    coverHost.place(layout.screen);
    coverHost.attach();
    line.hidden = false;
    placeLine();
    setText(live, OFF_AIR_ANNOUNCEMENT);
    for (const type of FILTERED_EVENTS) {
      blockRemovers.push(listen(win, type, onInput, guard, { capture: true, passive: false }));
    }
    blockRemovers.push(
      listen(doc, 'play', () => sweep(), guard, { capture: true, passive: true }),
      listen(doc, 'fullscreenchange', () => leaveFullscreen(), guard),
    );
    sweep();
    leaveFullscreen();
  };

  const leaveBlock = (): void => {
    blocked = false;
    while (blockRemovers.length > 0) blockRemovers.pop()?.();
    coverHost.detach();
    line.hidden = true;
    live.replaceChildren();
    const resume = planResume(ledger, (el) => (el.isConnected ? mediaFacts(el) : null));
    ledger = [];
    for (const el of resume) {
      try {
        el.play().catch(() => undefined);
      } catch {
        // An element that cannot be played again is left paused.
      }
    }
  };

  let destroyed = false;
  let measureTimer: number | null = null;
  function teardown(): void {
    if (destroyed) return;
    destroyed = true;
    if (blocked) {
      try {
        leaveBlock();
      } catch {
        // Tearing down must finish.
      }
    }
    if (measureTimer !== null) {
      win.clearTimeout(measureTimer);
      measureTimer = null;
    }
    while (removers.length > 0) removers.pop()?.();
    frameHost.detach();
    coverHost.detach();
  }

  // Following the Main_Column (task 30): measure, settle, and relayout only on a move.
  const handsetOptions = kind === 'phone' && options.windowFrame ? options.handset : undefined;
  let measuredAtMs = Number.NEGATIVE_INFINITY;
  let lastHref = hrefOf(win);

  const measureColumn = (): void => {
    if (destroyed || handsetOptions === undefined) return;
    if (measureTimer !== null) {
      win.clearTimeout(measureTimer);
      measureTimer = null;
    }
    const nowMs = win.performance.now();
    measuredAtMs = nowMs;
    lastHref = hrefOf(win);
    const before = settle.placed;
    settle = settleColumn(settle, handsetOptions.column(), nowMs);
    if (settle.placed !== before) relayout();
    const due = settleDueMs(settle);
    if (due !== null) scheduleMeasure(due - nowMs);
  };

  /** Measures once after `delayMs`, unless a measurement is already waiting. */
  const scheduleMeasure = (delayMs: number): void => {
    if (destroyed || measureTimer !== null) return;
    measureTimer = win.setTimeout(
      () => {
        measureTimer = null;
        guard.run(measureColumn);
      },
      Math.max(0, Math.ceil(delayMs)),
    );
  };

  /** A page change: measure now after in-page navigation, else at most every 250 ms. */
  const requestMeasure = (): void => {
    if (destroyed || handsetOptions === undefined || doc.hidden) return;
    if (hrefOf(win) !== lastHref) {
      measureColumn();
      return;
    }
    scheduleMeasure(measuredAtMs + COLUMN_MEASURE_MS - win.performance.now());
  };

  if (handsetOptions !== undefined) {
    const Observer = doc.defaultView?.MutationObserver;
    if (typeof Observer === 'function') {
      const observer = new Observer(guard.wrap(() => requestMeasure()));
      observer.observe(doc.documentElement, { childList: true, subtree: true });
      removers.push(() => observer.disconnect());
    }
    removers.push(
      listen(win, 'popstate', () => measureColumn(), guard),
      listen(
        doc,
        'visibilitychange',
        () => {
          if (!doc.hidden) measureColumn();
        },
        guard,
      ),
    );
  }

  // A wheel or touch scroll that starts on the Handset's body or Backdrop scrolls nothing:
  // the site is used through the phone's screen only (Requirement 4.3).
  if (kind === 'phone' && options.windowFrame) {
    const noScroll = (event: Event): void => {
      if (event.cancelable) event.preventDefault();
    };
    removers.push(
      listen(frame, 'wheel', noScroll, guard, { passive: false }),
      listen(frame, 'touchmove', noScroll, guard, { passive: false }),
    );
  }

  removers.push(
    listen(
      win,
      'resize',
      () => {
        relayout();
        requestMeasure();
      },
      guard,
    ),
  );
  if (handsetOptions !== undefined) measureColumn();
  relayout();
  frameHost.attach();

  return {
    screen: () => {
      if (destroyed) return bareLayout(viewportOf(win)).screen;
      return layoutFor(viewportOf(win)).screen;
    },
    update(input) {
      guard.run(() => {
        if (destroyed) return;
        const view = deviceView(input);
        usable = view.controlUsable;
        control.setAttribute('aria-disabled', usable ? 'false' : 'true');
        if (view.blocked !== keysDisabled) {
          keysDisabled = view.blocked;
          for (const key of keyButtons) {
            key.setAttribute('aria-disabled', keysDisabled ? 'true' : 'false');
          }
        }
        if (lamp !== null) setStyle(lamp, 'opacity', view.lamp.toFixed(3));
        bars?.set(view.bars);
        if (handsetOptions !== undefined && hrefOf(win) !== lastHref) measureColumn();
        relayout();
        if (view.blocked && !blocked) enterBlock();
        else if (!view.blocked && blocked) leaveBlock();
        else if (blocked && win.performance.now() - sweptAtMs >= MEDIA_SWEEP_MS) sweep();
      });
    },
    destroy: teardown,
  };
}
