/**
 * The Frame_Layout: where the Device's Frame_Strips and the Screen go in a viewport
 * (device-frame Requirement 1). Pure: no DOM, clock, storage or Chrome API, so it runs in
 * Node tests and the Device only draws what it returns.
 */

import { noNegZero, type Box } from './layout';

/** The two Devices: the TV_Cabinet on YouTube and the Handset on Instagram and X. */
export type DeviceKind = 'tv' | 'phone';

/** The thickness of each Frame_Strip in CSS px. */
export interface StripSizes {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

/**
 * The full strip sizes. TV: a 16 px bezel along the top and sides and a 56 px control
 * strip. Handset: a 10 px body edge, a 28 px top strip and a 56 px bottom strip.
 */
export const FRAME_STRIPS: Readonly<Record<DeviceKind, StripSizes>> = Object.freeze({
  tv: Object.freeze({ top: 16, right: 16, bottom: 56, left: 16 }),
  phone: Object.freeze({ top: 28, right: 10, bottom: 56, left: 10 }),
});

/** From this window size up the strips always have their full sizes (Requirement 1.4). */
export const MIN_FULL_FRAME = Object.freeze({ width: 480, height: 360 });

/** The share of the window's area the Screen keeps from MIN_FULL_FRAME up. */
export const MIN_SCREEN_SHARE_FULL = 0.7;

/** The share of each side the Screen keeps on any window (Requirement 1.5). */
export const MIN_SCREEN_SHARE_EDGE = 0.5;

/** The Screen and the four Frame_Strips, in viewport coordinates. */
export interface FrameLayout {
  /** The viewport as used: sizes below 1 or not finite count as 1, offsets as 0. */
  readonly viewport: Box;
  readonly screen: Box;
  readonly top: Box;
  readonly right: Box;
  readonly bottom: Box;
  readonly left: Box;
  /** 1 at full strip size, below 1 when the strips were shrunk. */
  readonly scale: number;
}

function side(value: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? value : 1;
}

function offset(value: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? noNegZero(value) : 0;
}

function box(left: number, top: number, width: number, height: number): Box {
  return {
    left: noNegZero(left),
    top: noNegZero(top),
    width: noNegZero(width),
    height: noNegZero(height),
  };
}

function layoutFor(viewport: Box, sizes: StripSizes): FrameLayout {
  const x = offset(viewport.left);
  const y = offset(viewport.top);
  const w = side(viewport.width);
  const h = side(viewport.height);
  const keep = 1 - MIN_SCREEN_SHARE_EDGE;
  const across = sizes.left + sizes.right;
  const down = sizes.top + sizes.bottom;
  const scale = Math.min(
    1,
    across > 0 ? (w * keep) / across : 1,
    down > 0 ? (h * keep) / down : 1,
  );
  const t = Math.floor(sizes.top * scale);
  const r = Math.floor(sizes.right * scale);
  const b = Math.floor(sizes.bottom * scale);
  const l = Math.floor(sizes.left * scale);
  const middle = h - t - b;
  return {
    viewport: box(x, y, w, h),
    screen: box(x + l, y + t, w - l - r, middle),
    top: box(x, y, w, t),
    bottom: box(x, y + h - b, w, b),
    left: box(x, y + t, l, middle),
    right: box(x + w - r, y + t, r, middle),
    scale,
  };
}

/**
 * The Frame_Layout for a Device in a viewport.
 *
 * Invariants:
 * - pure, deterministic and total: a width or height that is not finite or is below 1
 *   counts as 1, and a non-finite `left` or `top` as 0;
 * - the Screen lies inside the viewport with a positive width and height; no strip
 *   overlaps the Screen, and the strips and the Screen together tile the viewport;
 * - each strip is `floor(full size × scale)` with `scale = min(1, 0.5 W / (l + r),
 *   0.5 H / (t + b))`, so the strips only ever shrink and the Screen keeps at least
 *   MIN_SCREEN_SHARE_EDGE of the viewport's width and of its height;
 * - from MIN_FULL_FRAME (480 × 360) up, `scale` is 1, every strip has its FRAME_STRIPS
 *   size, and the Screen keeps at least MIN_SCREEN_SHARE_FULL of the viewport's area;
 * - with whole-pixel viewport sizes and offsets every edge is a whole pixel; no field is −0.
 */
export function frameLayout(kind: DeviceKind, viewport: Box): FrameLayout {
  return layoutFor(viewport, FRAME_STRIPS[kind]);
}

/**
 * The layout with no window frame (Device option `windowFrame` off): the Screen is the
 * whole viewport and every strip is empty.
 *
 * Invariants: pure and total, with the same sanitising as `frameLayout`; the Screen equals
 * the sanitised viewport; `scale` is 1; every strip has zero width or height.
 */
export function bareLayout(viewport: Box): FrameLayout {
  return layoutFor(viewport, { top: 0, right: 0, bottom: 0, left: 0 });
}

// ---------------------------------------------------------------------------------------
// The Handset's drawing inside its strips (device-frame task 28)
// ---------------------------------------------------------------------------------------

/** A width and height in CSS px. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

/** The twelve keypad caps on the Handset's bottom strip, left to right. */
export const HANDSET_KEY_CAPS: readonly string[] = Object.freeze([
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '*',
  '0',
  '#',
]);

/** The sizes of the Handset's parts, in CSS px. */
export const HANDSET_PARTS = Object.freeze({
  /** The Raise_Phone_Control, the same 44 × 40 as the TV's antenna button. */
  control: Object.freeze({ width: 44, height: 40 }),
  /** The LCD window holding the reception bars. */
  lcd: Object.freeze({ width: 35, height: 16 }),
  /** The earpiece grille. */
  earpiece: Object.freeze({ width: 64, height: 10 }),
  softKey: Object.freeze({ width: 38, height: 12 }),
  dpad: Object.freeze({ width: 28, height: 28 }),
  key: Object.freeze({ width: 16, height: 12 }),
  /** Gap between a soft key and the D-pad. */
  navGap: 10,
  /** Gap between two keypad keys. */
  keyGap: 3,
  /** Gap between the D-pad row and the row of keys. */
  rowGap: 4,
  /** Gap between the LCD window and the badge. */
  badgeGap: 6,
  /** The least gap kept between any two parts. */
  clearGap: 8,
  /** Inset of the outermost parts from a strip's left and right ends. */
  edgeInset: 10,
  /** The least room kept above and below a centred group in the bottom strip. */
  edgePad: 2,
});

/** The Handset's top strip: the bars' LCD window, the maker's badge, the earpiece grille. */
export interface HandsetTop {
  readonly lcd: Box;
  readonly badge: Box | null;
  readonly earpiece: Box | null;
}

/** The Handset's bottom strip: the control, the soft keys and D-pad, the row of keys. */
export interface HandsetBottom {
  readonly control: Box;
  /** The two soft keys, left and right of the D-pad, or none. */
  readonly softKeys: readonly Box[];
  readonly dpad: Box | null;
  /** The twelve keys in HANDSET_KEY_CAPS order, or none. */
  readonly keys: readonly Box[];
}

/** Where the Handset's parts go, each box relative to its own strip's top-left corner. */
export interface HandsetLayout {
  readonly top: HandsetTop;
  readonly bottom: HandsetBottom;
}

function usableSize(size: Size): Size {
  const ok = (v: number): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  return { width: ok(size.width), height: ok(size.height) };
}

/** A box `height` tall, centred down a strip `stripHeight` tall (top 0 if it does not fit). */
function centredTop(stripHeight: number, height: number): number {
  return Math.max(0, Math.floor((stripHeight - height) / 2));
}

function rightEdge(b: Box): number {
  return b.left + b.width;
}

/**
 * Where the Handset's parts go inside its top and bottom strips.
 *
 * `top` and `bottom` are the two strips' sizes (from `frameLayout('phone', …)`), `badge`
 * the maker's badge plate's size. Every box is relative to its own strip.
 *
 * Invariants:
 * - pure, deterministic and total: a size that is not finite or not above 0 counts as 0;
 *   every box has the sizes of HANDSET_PARTS (or `badge`), and whole-pixel `left` and
 *   `top` for whole-pixel strip sizes; no field is −0;
 * - top strip: the LCD window is always given, HANDSET_PARTS.edgeInset from the left and
 *   centred down the strip; the earpiece is centred across the strip and given only when it
 *   keeps `clearGap` from the LCD window and fits inside the strip; the badge sits
 *   `badgeGap` right of the LCD window and is given only when it fits inside the strip and
 *   keeps `clearGap` from the earpiece (or from the strip's right inset with no earpiece);
 * - bottom strip: the control is always given, `edgeInset` from the right end (never left
 *   of 0) and centred down the strip; the D-pad with a soft key either side, and the row of
 *   twelve keys under them, are centred across the strip; the keys are dropped first and the
 *   soft keys and D-pad next, so every group given lies inside the strip with `edgePad` above
 *   and below, starts at least `edgeInset` from the left and ends at least `clearGap` left of
 *   the control;
 * - so no two boxes in a strip overlap, and every box except the always-given LCD window and
 *   control lies wholly inside its strip.
 */
export function handsetLayout(top: Size, bottom: Size, badge: Size): HandsetLayout {
  const P = HANDSET_PARTS;
  const t = usableSize(top);
  const b = usableSize(bottom);
  const plate = usableSize(badge);

  // Top strip.
  const lcd: Box = box(P.edgeInset, centredTop(t.height, P.lcd.height), P.lcd.width, P.lcd.height);
  const earLeft = Math.round((t.width - P.earpiece.width) / 2);
  const earpieceBox: Box = box(
    earLeft,
    centredTop(t.height, P.earpiece.height),
    P.earpiece.width,
    P.earpiece.height,
  );
  const earpiece =
    earLeft >= rightEdge(lcd) + P.clearGap &&
    rightEdge(earpieceBox) <= t.width - P.edgeInset &&
    P.earpiece.height <= t.height
      ? earpieceBox
      : null;
  const badgeBox: Box = box(
    rightEdge(lcd) + P.badgeGap,
    centredTop(t.height, plate.height),
    plate.width,
    plate.height,
  );
  const badgeLimit = earpiece === null ? t.width - P.edgeInset : earpiece.left - P.clearGap;
  const badgePlaced =
    plate.width > 0 &&
    plate.height > 0 &&
    plate.height <= t.height &&
    rightEdge(badgeBox) <= badgeLimit
      ? badgeBox
      : null;

  // Bottom strip.
  const control: Box = box(
    Math.max(0, b.width - P.edgeInset - P.control.width),
    centredTop(b.height, P.control.height),
    P.control.width,
    P.control.height,
  );
  const navWidth = 2 * P.softKey.width + 2 * P.navGap + P.dpad.width;
  const keysWidth =
    HANDSET_KEY_CAPS.length * P.key.width + (HANDSET_KEY_CAPS.length - 1) * P.keyGap;
  const fitsAcross = (width: number): number | null => {
    const left = Math.round((b.width - width) / 2);
    return left >= P.edgeInset && left + width + P.clearGap <= control.left ? left : null;
  };
  const fitsDown = (height: number): boolean => height + 2 * P.edgePad <= b.height;

  const withKeysHeight = P.dpad.height + P.rowGap + P.key.height;
  const groupWidth = Math.max(navWidth, keysWidth);
  const keyedLeft = fitsDown(withKeysHeight) ? fitsAcross(groupWidth) : null;
  const navOnlyLeft =
    keyedLeft === null && fitsDown(P.dpad.height) ? fitsAcross(navWidth) : null;

  /** The D-pad at (`navLeft`, `navTop`) with a soft key either side, centred down it. */
  const navAt = (
    navLeft: number,
    navTop: number,
  ): { readonly dpad: Box; readonly softKeys: readonly Box[] } => {
    const softTop = navTop + Math.floor((P.dpad.height - P.softKey.height) / 2);
    const dpadLeft = navLeft + P.softKey.width + P.navGap;
    return {
      dpad: box(dpadLeft, navTop, P.dpad.width, P.dpad.height),
      softKeys: [
        box(navLeft, softTop, P.softKey.width, P.softKey.height),
        box(dpadLeft + P.dpad.width + P.navGap, softTop, P.softKey.width, P.softKey.height),
      ],
    };
  };

  let nav: { readonly dpad: Box | null; readonly softKeys: readonly Box[] } = {
    dpad: null,
    softKeys: [],
  };
  let keys: readonly Box[] = [];
  if (keyedLeft !== null) {
    const groupTop = centredTop(b.height, withKeysHeight);
    nav = navAt(keyedLeft + Math.round((groupWidth - navWidth) / 2), groupTop);
    const keysLeft = keyedLeft + Math.round((groupWidth - keysWidth) / 2);
    const keysTop = groupTop + P.dpad.height + P.rowGap;
    keys = HANDSET_KEY_CAPS.map((_, i) =>
      box(keysLeft + i * (P.key.width + P.keyGap), keysTop, P.key.width, P.key.height),
    );
  } else if (navOnlyLeft !== null) {
    nav = navAt(navOnlyLeft, centredTop(b.height, P.dpad.height));
  }

  return {
    top: { lcd, badge: badgePlaced, earpiece },
    bottom: { control, softKeys: nav.softKeys, dpad: nav.dpad, keys },
  };
}

// ---------------------------------------------------------------------------------------
// The phone-sized Handset over the Main_Column (device-frame task 30)
// ---------------------------------------------------------------------------------------

/** The two social sites the Handset is drawn on. */
export type HandsetSite = 'instagram' | 'x';

/** The least and most Screen width, in CSS px. */
export interface ScreenLimits {
  readonly min: number;
  readonly max: number;
}

/**
 * The Screen width limits per site (device-frame Requirement 11.2): Instagram's 470 px
 * posts and 406 px Reels fit 360..480; X's 600 px primary column fits 360..600.
 */
export const HANDSET_SCREEN_LIMITS: Readonly<Record<HandsetSite, ScreenLimits>> = Object.freeze({
  instagram: Object.freeze({ min: 360, max: 480 }),
  x: Object.freeze({ min: 360, max: 600 }),
});

/** The Screen width with no Main_Column found. */
export const HANDSET_DEFAULT_SCREEN_WIDTH = 420;

/**
 * Windows this wide or narrower get the Slim_Handset (device-frame Requirement 15); wider
 * ones get the phone-sized Handset over the Main_Column, and a page there asks for a
 * Phone_Window (Requirement 13.1).
 */
export const HANDSET_SLIM_MAX_WIDTH = 600;

/** The full Keypad_Deck is drawn only while it leaves the Screen at least this tall. */
export const HANDSET_MIN_KEYPAD_SCREEN = 320;

/** The Handset body's sizes, in CSS px. */
export const HANDSET_BODY = Object.freeze({
  /** Gap between the window's top or bottom edge and the body. */
  margin: 12,
  /** The body's width either side of the Screen. */
  side: 12,
  /** The part above the Screen: earpiece grille, then the LCD window and the badge. */
  top: 44,
  /** The full Keypad_Deck: nav row and 4 × 3 keypad. */
  keypadDeck: 162,
  /** The Deck_Strip of task 28: the phone kind's full bottom strip. */
  stripDeck: FRAME_STRIPS.phone.bottom,
  /** The share of the window's height the Screen always keeps. */
  minScreenShare: 0.5,
  /** Where the earpiece grille and the LCD row sit in the full top part. */
  earpieceTop: 7,
  lcdTop: 24,
});

/** The full Keypad_Deck's parts, in CSS px, relative to the deck's top-left corner. */
export const HANDSET_DECK = Object.freeze({
  /** Where the nav row (and the control) starts. */
  padTop: 10,
  navHeight: 40,
  dpad: Object.freeze({ width: 36, height: 36 }),
  softKey: Object.freeze({ width: 48, height: 14 }),
  /** Gap between a soft key and the D-pad. */
  navGap: 14,
  key: Object.freeze({ width: 56, height: 18 }),
  keyColumnGap: 16,
  keyRowGap: 6,
  keyColumns: 3,
  /** Where the keypad's first row starts. */
  keypadTop: 58,
});

/** Which Keypad_Deck the Handset has; `slim` is the Slim_Handset's chin, with no keys. */
export type DeckKind = 'keypad' | 'strip' | 'slim';

/** Where the Handset's parts go, in viewport coordinates. */
export interface HandsetPartBoxes {
  readonly lcd: Box;
  readonly badge: Box | null;
  readonly earpiece: Box | null;
  /** The two soft keys, or none. */
  readonly softKeys: readonly Box[];
  readonly dpad: Box | null;
  /** The twelve keys in HANDSET_KEY_CAPS order, or none. */
  readonly keys: readonly Box[];
  readonly control: Box;
}

/**
 * The phone-sized Handset's layout. `top`, `bottom`, `left` and `right` are the part above
 * the Screen, the Keypad_Deck and the two sides; `scale` is the vertical shrink (1 unless
 * the window is too short for even the Deck_Strip).
 */
export interface HandsetFrame extends FrameLayout {
  readonly body: Box;
  /** The pieces of the window outside the body, each with a positive area. */
  readonly backdrop: readonly Box[];
  readonly deck: DeckKind;
  readonly parts: HandsetPartBoxes;
}

function clampTo(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

/** The column's centre and width, or null when it cannot be used. */
function usableColumn(column: Box | null): { readonly centre: number; readonly width: number } | null {
  if (column === null) return null;
  const { left, width } = column;
  if (typeof left !== 'number' || typeof width !== 'number') return null;
  if (!Number.isFinite(left) || !Number.isFinite(width) || !(width > 0)) return null;
  const centre = left + width / 2;
  return Number.isFinite(centre) ? { centre, width } : null;
}

function usableLimits(limits: ScreenLimits): ScreenLimits {
  const min =
    typeof limits.min === 'number' && Number.isFinite(limits.min) && limits.min >= 1
      ? Math.round(limits.min)
      : 1;
  const max =
    typeof limits.max === 'number' && Number.isFinite(limits.max) ? Math.round(limits.max) : min;
  return { min, max: Math.max(min, max) };
}

/** A box moved by an origin's left and top. */
function offsetBox(b: Box, origin: Box): Box {
  return box(origin.left + b.left, origin.top + b.top, b.width, b.height);
}

/** The parts above the Screen, at full size: earpiece row, then the LCD window and badge. */
function fullTopParts(
  top: Box,
  inset: number,
  badge: Size,
): Pick<HandsetPartBoxes, 'lcd' | 'badge' | 'earpiece'> {
  const P = HANDSET_PARTS;
  const B = HANDSET_BODY;
  const right = top.left + top.width - inset;
  const lcd = box(top.left + inset, top.top + B.lcdTop, P.lcd.width, P.lcd.height);
  const earLeft = top.left + Math.round((top.width - P.earpiece.width) / 2);
  const earpiece =
    earLeft >= top.left + inset && earLeft + P.earpiece.width <= right
      ? box(earLeft, top.top + B.earpieceTop, P.earpiece.width, P.earpiece.height)
      : null;
  const plate = usableSize(badge);
  const badgeLeft = top.left + Math.round((top.width - plate.width) / 2);
  const badgeOk =
    plate.width > 0 &&
    plate.height > 0 &&
    plate.height <= P.lcd.height &&
    badgeLeft >= rightEdge(lcd) + P.clearGap &&
    badgeLeft + plate.width <= right;
  const badgeBox = badgeOk
    ? box(badgeLeft, lcd.top + centredTop(P.lcd.height, plate.height), plate.width, plate.height)
    : null;
  return { lcd, badge: badgeBox, earpiece };
}

/** The full Keypad_Deck's parts: nav row with the control at the right, keypad below. */
function keypadParts(
  deck: Box,
  inset: number,
): Pick<HandsetPartBoxes, 'softKeys' | 'dpad' | 'keys' | 'control'> {
  const P = HANDSET_PARTS;
  const D = HANDSET_DECK;
  const control = box(
    deck.left + Math.max(0, deck.width - inset - P.control.width),
    deck.top + D.padTop,
    P.control.width,
    P.control.height,
  );
  const navWidth = 2 * D.softKey.width + 2 * D.navGap + D.dpad.width;
  const navLeft = deck.left + Math.round((deck.width - navWidth) / 2);
  const navFits = navLeft >= deck.left + inset && navLeft + navWidth + P.clearGap <= control.left;
  let softKeys: readonly Box[] = [];
  let dpad: Box | null = null;
  if (navFits) {
    const dpadLeft = navLeft + D.softKey.width + D.navGap;
    const dpadTop = deck.top + D.padTop + Math.floor((D.navHeight - D.dpad.height) / 2);
    const softTop = dpadTop + Math.floor((D.dpad.height - D.softKey.height) / 2);
    dpad = box(dpadLeft, dpadTop, D.dpad.width, D.dpad.height);
    softKeys = [
      box(navLeft, softTop, D.softKey.width, D.softKey.height),
      box(dpadLeft + D.dpad.width + D.navGap, softTop, D.softKey.width, D.softKey.height),
    ];
  }
  const padWidth = D.keyColumns * D.key.width + (D.keyColumns - 1) * D.keyColumnGap;
  const padLeft = deck.left + Math.round((deck.width - padWidth) / 2);
  const padFits = padLeft >= deck.left + inset && padLeft + padWidth <= deck.left + deck.width - inset;
  const keys = padFits
    ? HANDSET_KEY_CAPS.map((_, i) =>
        box(
          padLeft + (i % D.keyColumns) * (D.key.width + D.keyColumnGap),
          deck.top + D.keypadTop + Math.floor(i / D.keyColumns) * (D.key.height + D.keyRowGap),
          D.key.width,
          D.key.height,
        ),
      )
    : [];
  return { softKeys, dpad, keys, control };
}

/**
 * The phone-sized Handset over the Main_Column (device-frame Requirement 11).
 *
 * `column` is the Main_Column's box in the viewport's coordinates (only its `left` and
 * `width` are used), `limits` the site's Screen width limits and `badge` the maker's badge
 * plate's size.
 *
 * Invariants:
 * - pure, deterministic and total: the viewport is sanitised as in `frameLayout`; a column
 *   with a non-finite `left`, a non-finite `width` or a width not above 0 counts as none;
 *   limits that are not finite count as 1 (min) and min (max), and max is never below min;
 * - the Screen width is `clamp(round(column width), min, max)`, or `clamp(420, min, max)`
 *   with no column; when that plus 2 × 12 px fits in the viewport the body is that wide,
 *   12 px from the top and bottom, and its left is `clamp(round(centre − width / 2), left,
 *   right − width)` with `centre` the column's centre or the viewport's; otherwise the body
 *   is the whole viewport, with sides of `min(12, floor(W / 4))` and no margins;
 * - the full Keypad_Deck (162 px) is used exactly when it leaves the Screen at least 320 px
 *   tall, the 56 px Deck_Strip otherwise; margins, the 44 px top part and the deck shrink
 *   by one `scale` (floored) only so the Screen keeps at least half the viewport's height;
 * - the Screen lies inside the body and the body inside the viewport, both with positive
 *   width and height; `top`, `left`, `right`, `bottom` and the Screen tile the body; the
 *   `backdrop` pieces (above, below, left and right of the body, each kept only with a
 *   positive area) and the body tile the viewport;
 * - the parts: at full top height the earpiece grille centred and, under it, the LCD window
 *   at the side inset and the badge centred, each left out when it does not fit; with a
 *   shrunk top part, `handsetLayout`'s top strip; the full deck has a nav row (soft key,
 *   D-pad, soft key) centred and clear of the control at the right, and a 4 × 3 keypad under
 *   it; the Deck_Strip is `handsetLayout`'s bottom strip; no two parts overlap and each part
 *   except the LCD window and the control lies inside its strip;
 * - no field is −0; with whole-pixel viewport and column edges every edge is whole.
 */
export function handsetFrame(
  viewport: Box,
  column: Box | null,
  limits: ScreenLimits,
  badge: Size,
): HandsetFrame {
  const B = HANDSET_BODY;
  const x = offset(viewport.left);
  const y = offset(viewport.top);
  const w = side(viewport.width);
  const h = side(viewport.height);
  const lim = usableLimits(limits);
  const col = usableColumn(column);

  // Width and horizontal position.
  const want = clampTo(
    col === null ? HANDSET_DEFAULT_SCREEN_WIDTH : Math.round(col.width),
    lim.min,
    lim.max,
  );
  const fits = want + 2 * B.side <= w;
  const sideW = fits ? B.side : Math.min(B.side, Math.floor(w / 4));
  const bodyW = fits ? want + 2 * B.side : w;
  const screenW = bodyW - 2 * sideW;
  const centre = col === null ? x + w / 2 : col.centre;
  // The gaps either side of the body are worked out relative to the window, so a body that
  // takes the whole window leaves gaps of exactly 0 even at a fractional offset and width
  // (in absolute coordinates `(x + w) − (x + w)` can come out as a 1e-15 sliver).
  const gapLeft = fits ? clampTo(Math.round(centre - bodyW / 2) - x, 0, w - bodyW) : 0;
  const gapRight = fits ? w - bodyW - gapLeft : 0;
  const bodyLeft = x + gapLeft;

  // Height: the deck, then one shrink for every vertical part if the window is very short.
  const margin = fits ? B.margin : 0;
  const deck: DeckKind =
    h - 2 * margin - B.top - B.keypadDeck >= HANDSET_MIN_KEYPAD_SCREEN ? 'keypad' : 'strip';
  const deckFull = deck === 'keypad' ? B.keypadDeck : B.stripDeck;
  const chrome = 2 * margin + B.top + deckFull;
  const scale = Math.min(1, (h * (1 - B.minScreenShare)) / chrome);
  const m = Math.floor(margin * scale);
  const t = Math.floor(B.top * scale);
  const d = Math.floor(deckFull * scale);
  const bodyTop = y + m;
  const bodyH = h - 2 * m;
  const screenTop = bodyTop + t;
  const screenH = bodyH - t - d;

  const body = box(bodyLeft, bodyTop, bodyW, bodyH);
  const screen = box(bodyLeft + sideW, screenTop, screenW, screenH);
  const top = box(bodyLeft, bodyTop, bodyW, t);
  const bottom = box(bodyLeft, screenTop + screenH, bodyW, d);
  const left = box(bodyLeft, screenTop, sideW, screenH);
  const right = box(bodyLeft + sideW + screenW, screenTop, sideW, screenH);
  const backdrop = [
    box(x, y, w, m),
    box(x, y + h - m, w, m),
    box(x, bodyTop, gapLeft, bodyH),
    box(bodyLeft + bodyW, bodyTop, gapRight, bodyH),
  ].filter((piece) => piece.width > 0 && piece.height > 0);

  // Parts.
  const strips = handsetLayout(
    { width: top.width, height: top.height },
    { width: bottom.width, height: bottom.height },
    badge,
  );
  const topParts =
    t >= B.top
      ? fullTopParts(top, sideW, badge)
      : {
          lcd: offsetBox(strips.top.lcd, top),
          badge: strips.top.badge === null ? null : offsetBox(strips.top.badge, top),
          earpiece: strips.top.earpiece === null ? null : offsetBox(strips.top.earpiece, top),
        };
  const deckParts =
    deck === 'keypad'
      ? keypadParts(bottom, sideW)
      : {
          softKeys: strips.bottom.softKeys.map((b) => offsetBox(b, bottom)),
          dpad: strips.bottom.dpad === null ? null : offsetBox(strips.bottom.dpad, bottom),
          keys: strips.bottom.keys.map((b) => offsetBox(b, bottom)),
          control: offsetBox(strips.bottom.control, bottom),
        };

  return {
    viewport: box(x, y, w, h),
    screen,
    top,
    right,
    bottom,
    left,
    scale,
    body,
    backdrop,
    deck,
    parts: { ...topParts, ...deckParts },
  };
}

// ---------------------------------------------------------------------------------------
// The Slim_Handset in the phone window (device-frame tasks 37 to 41)
// ---------------------------------------------------------------------------------------

/** The Slim_Handset's sizes, in CSS px. */
export const HANDSET_SLIM = Object.freeze({
  /** The top strip: bars, badge, earpiece grille and the Raise_Phone_Control. */
  top: 44,
  /** Each side edge. */
  side: 6,
  /** The chin along the bottom; the site's own navigation bar sits just above it. */
  chin: 10,
  /** Where the earpiece grille and the LCD row sit in the full top strip. */
  earpieceTop: HANDSET_BODY.earpieceTop,
  lcdTop: HANDSET_BODY.lcdTop,
});

/**
 * The Slim_Handset: the whole window is the phone (device-frame Requirement 15).
 *
 * Invariants:
 * - pure, deterministic and total, with the viewport sanitised as in `frameLayout`;
 * - the body is the viewport and there is no Backdrop; `deck` is `slim`;
 * - the strips are `floor(size × scale)` of 44 (top), 6 (sides) and 10 (chin) with
 *   `scale = min(1, 0.5 W / 12, 0.5 H / 54)`, placed as in `frameLayout`, so the strips and
 *   the Screen tile the window, no strip overlaps the Screen, the Screen keeps at least half
 *   of each side and its bottom is exactly the chin's height above the window's bottom;
 * - every part is in the top strip, in viewport coordinates: the control (44 × 40) at the
 *   10 px right inset and the LCD window (35 × 16) at the 10 px left inset, both always
 *   given; at full strip height the earpiece grille (64 × 10, 7 px down) and the badge (on
 *   the LCD row) are centred across and each given only when it keeps 8 px from the LCD
 *   window and from the control; there are no soft keys, D-pad or keys;
 * - from 320 px wide no two parts overlap and, at full strip size, every part lies inside
 *   the top strip; no field is −0.
 */
export function slimHandsetFrame(viewport: Box, badge: Size): HandsetFrame {
  const S = HANDSET_SLIM;
  const P = HANDSET_PARTS;
  const x = offset(viewport.left);
  const y = offset(viewport.top);
  const w = side(viewport.width);
  const h = side(viewport.height);
  const keep = 1 - MIN_SCREEN_SHARE_EDGE;
  const scale = Math.min(1, (w * keep) / (2 * S.side), (h * keep) / (S.top + S.chin));
  const t = Math.floor(S.top * scale);
  const s = Math.floor(S.side * scale);
  const c = Math.floor(S.chin * scale);
  const middle = h - t - c;

  const whole = box(x, y, w, h);
  const top = box(x, y, w, t);
  const bottom = box(x, y + h - c, w, c);
  const left = box(x, y + t, s, middle);
  const right = box(x + w - s, y + t, s, middle);
  const screen = box(x + s, y + t, w - 2 * s, middle);

  const full = t >= S.top;
  const control = box(
    x + Math.max(0, w - P.edgeInset - P.control.width),
    y + centredTop(t, P.control.height),
    P.control.width,
    P.control.height,
  );
  const lcd = box(
    x + P.edgeInset,
    y + (full ? S.lcdTop : centredTop(t, P.lcd.height)),
    P.lcd.width,
    P.lcd.height,
  );
  const clearAcross = (partLeft: number, width: number): boolean =>
    partLeft >= rightEdge(lcd) + P.clearGap && partLeft + width + P.clearGap <= control.left;

  const earLeft = x + Math.round((w - P.earpiece.width) / 2);
  const earpiece =
    full && clearAcross(earLeft, P.earpiece.width)
      ? box(earLeft, y + S.earpieceTop, P.earpiece.width, P.earpiece.height)
      : null;

  const plate = usableSize(badge);
  const badgeLeft = x + Math.round((w - plate.width) / 2);
  const badgeBox =
    full &&
    plate.width > 0 &&
    plate.height > 0 &&
    plate.height <= P.lcd.height &&
    clearAcross(badgeLeft, plate.width)
      ? box(badgeLeft, lcd.top + centredTop(P.lcd.height, plate.height), plate.width, plate.height)
      : null;

  return {
    viewport: whole,
    screen,
    top,
    right,
    bottom,
    left,
    scale,
    body: whole,
    backdrop: [],
    deck: 'slim',
    parts: { lcd, badge: badgeBox, earpiece, softKeys: [], dpad: null, keys: [], control },
  };
}

/**
 * The Handset for a window (device-frame Requirement 15.1): the Slim_Handset in a window
 * HANDSET_SLIM_MAX_WIDTH (600) px wide or less, the phone-sized Handset over the
 * Main_Column otherwise.
 *
 * Invariants: pure, deterministic and total; equals `slimHandsetFrame(viewport, badge)`
 * exactly when the sanitised viewport width (a width that is not finite or below 1 counts
 * as 1) is at most 600, and `handsetFrame(viewport, column, limits, badge)` otherwise.
 */
export function phoneFrame(
  viewport: Box,
  column: Box | null,
  limits: ScreenLimits,
  badge: Size,
): HandsetFrame {
  return side(viewport.width) <= HANDSET_SLIM_MAX_WIDTH
    ? slimHandsetFrame(viewport, badge)
    : handsetFrame(viewport, column, limits, badge);
}
