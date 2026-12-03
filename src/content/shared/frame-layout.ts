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
