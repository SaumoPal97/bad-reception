/**
 * Colour arithmetic for the Effects: WCAG 2 relative luminance, HSL, and the
 * Saturated_Red test (Requirement 7.5, 17.5). Pure functions with no DOM import.
 */

/** An sRGB colour. Each channel is an sRGB code from 0 to 255. */
export interface Rgb {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** A colour in HSL: hue in degrees [0, 360), saturation and lightness from 0 to 1. */
export interface Hsl {
  readonly h: number;
  readonly s: number;
  readonly l: number;
}

/** Start of the hue range, in degrees, that counts as red (330°, round through 0°). */
export const RED_HUE_FROM = 330;

/** End of the hue range, in degrees, that counts as red (30°). */
export const RED_HUE_TO = 30;

/** HSL saturation above which a red hue counts as Saturated_Red. */
export const SATURATED_RED_MIN_S = 0.6;

/** A channel as a fraction 0..1: non-finite counts as 0, others are clamped to 0..255. */
function unitChannel(code: number): number {
  if (typeof code !== 'number' || !Number.isFinite(code)) return 0;
  return Math.min(255, Math.max(0, code)) / 255;
}

/** The WCAG 2 linear value of one sRGB channel given as a fraction 0..1. */
function linear(c: number): number {
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/**
 * The WCAG 2 relative luminance of a colour:
 * 0.2126 R + 0.7152 G + 0.0722 B over the linearised channels.
 *
 * Invariants: pure and never throws; the result is from 0 (black) to 1 (white).
 * A channel that is not finite counts as 0; others are clamped to 0..255.
 */
export function relativeLuminance(c: Rgb): number {
  const r = linear(unitChannel(c.r));
  const g = linear(unitChannel(c.g));
  const b = linear(unitChannel(c.b));
  return Math.min(1, Math.max(0, 0.2126 * r + 0.7152 * g + 0.0722 * b));
}

/**
 * The HSL form of a colour, by the standard RGB to HSL conversion.
 *
 * Invariants: pure and never throws; `h` is in [0, 360), `s` and `l` are in 0..1.
 * A grey (all channels equal) has `h` 0 and `s` 0. Channels are sanitised as in
 * `relativeLuminance`.
 */
export function toHsl(c: Rgb): Hsl {
  const r = unitChannel(c.r);
  const g = unitChannel(c.g);
  const b = unitChannel(c.b);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l };

  const s = Math.min(1, d / (1 - Math.abs(2 * l - 1)));
  let h: number;
  if (max === r) h = 60 * ((((g - b) / d) % 6) + 6);
  else if (max === g) h = 60 * ((b - r) / d + 2);
  else h = 60 * ((r - g) / d + 4);
  h %= 360;
  return { h, s, l };
}

/**
 * Whether a colour is Saturated_Red: its HSL hue is from 330° through 0° to 30°
 * (both ends included) and its HSL saturation is above 0.6.
 *
 * Invariants: pure and never throws; true exactly when `toHsl(c)` has
 * `h >= 330 || h <= 30` and `s > 0.6`. Greys are never Saturated_Red.
 */
export function isSaturatedRed(c: Rgb): boolean {
  const { h, s } = toHsl(c);
  return s > SATURATED_RED_MIN_S && (h >= RED_HUE_FROM || h <= RED_HUE_TO);
}

/**
 * Parses a `#RRGGBB` hex colour.
 *
 * Invariants: pure and never throws; a string that is not `#` followed by exactly six
 * hex digits gives black. Every channel of the result is a whole number 0..255.
 */
export function rgbFromHex(hex: string): Rgb {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return { r: 0, g: 0, b: 0 };
  const n = Number.parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
}

/**
 * The CSS form of a colour, `rgba(r, g, b, a)`, for canvas fills and stylesheets.
 *
 * Invariants: pure and never throws; channels are sanitised as in `relativeLuminance`
 * and rounded to whole codes; `alpha` is clamped to 0..1 and a non-finite alpha
 * counts as 1. The colour drawn is always the colour passed in.
 */
export function cssColour(c: Rgb, alpha = 1): string {
  const a =
    typeof alpha === 'number' && Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1;
  const r = Math.round(unitChannel(c.r) * 255);
  const g = Math.round(unitChannel(c.g) * 255);
  const b = Math.round(unitChannel(c.b) * 255);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}
