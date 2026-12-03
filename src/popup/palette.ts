/**
 * The Popup_Palette: every colour the popup defines (Requirement 14.1). The stylesheet
 * reads them as CSS variables from `paletteCssVariables()` and the Bitmap_Meter takes its
 * canvas fills from `POPUP_PALETTE`, so the popup draws no colour that is not listed here.
 *
 * The hues follow the Effects: the glass and panel are near-blacks with the same slight
 * green cast as the TV's blanking bar and slate, the greens sit at about 130° like a
 * green phosphor, the amber sits at about 38° near the Test_Card's ochre, and the focus
 * ring is the TV's warm phosphor white (`TV_PALETTE.phosphorWhite`).
 *
 * Contrast ratios (WCAG 2), worked from `relativeLuminance`:
 *   text   green on glass 13.9, green on panel 12.1, dimGreen on glass 7.1,
 *          dimGreen on panel 6.2, amber on glass 10.4, amber on panel 9.1,
 *          glass on green 13.9
 *   focus  focusRing on glass 17.2, focusRing on panel 15.0,
 *          focusRingOuter on focusRing 18.1, on green 14.6, on amber 11.0
 *
 * Pure: no DOM, Chrome, timer, clock or random source.
 */

import { relativeLuminance, rgbFromHex, type Rgb } from '../content/shared/colour';

/**
 * Every colour the popup defines, by name.
 *
 * Invariants: frozen; every value is an `Rgb` with whole channels 0..255; no value is
 * Saturated_Red (Requirement 14.5).
 */
export const POPUP_PALETTE = Object.freeze({
  /** The tube-glass background of the whole popup: a near-black with a green cast. */
  glass: rgbFromHex('#0B110D'),
  /** A slightly lighter panel behind the focus and settings sections. */
  panel: rgbFromHex('#16201A'),
  /** Phosphor green: the meter's filled bars, the bitmap type and primary text. */
  green: rgbFromHex('#94F0A2'),
  /** Dim phosphor green: empty-bar outlines, descriptions and hints. */
  dimGreen: rgbFromHex('#5FAE6C'),
  /** Amber: the Demo_Label and warnings such as the Status_Line. */
  amber: rgbFromHex('#F2B54A'),
  /** The keyboard focus outline: the TV's warm phosphor white. */
  focusRing: rgbFromHex('#F2F5DC'),
  /**
   * A dark halo drawn between the focus outline and the control, so the outline stays
   * distinct from a control filled green or amber.
   */
  focusRingOuter: rgbFromHex('#050806'),
} satisfies Readonly<Record<string, Rgb>>);

/** The name of one Popup_Palette colour. */
export type PopupColourName = keyof typeof POPUP_PALETTE;

/** A foreground colour drawn on a background colour, by palette name. */
export interface PopupColourPair {
  readonly foreground: PopupColourName;
  readonly background: PopupColourName;
  /** What the pair is used for, for test messages and readers of the stylesheet. */
  readonly use: string;
}

/**
 * Every colour as a flat list, so one test shows none is Saturated_Red (Requirement 14.5).
 *
 * Invariants: frozen; holds every `POPUP_PALETTE` value and nothing else.
 */
export const POPUP_COLOURS: readonly Rgb[] = Object.freeze(Object.values(POPUP_PALETTE));

/**
 * Every text-on-background pair the popup uses. The stylesheet and the Bitmap_Meter draw
 * text only in these pairs.
 *
 * Invariants: frozen; every name is a `POPUP_PALETTE` key; every pair has a WCAG 2
 * contrast ratio of at least 4.5:1 (Requirement 14.4).
 */
export const POPUP_TEXT_PAIRS: readonly PopupColourPair[] = Object.freeze([
  { foreground: 'green', background: 'glass', use: 'title, meter and primary text' },
  { foreground: 'green', background: 'panel', use: 'primary text in a panel' },
  { foreground: 'dimGreen', background: 'glass', use: 'hints and descriptions' },
  { foreground: 'dimGreen', background: 'panel', use: 'setting descriptions in a panel' },
  { foreground: 'amber', background: 'glass', use: 'Demo_Label and Status_Line' },
  { foreground: 'amber', background: 'panel', use: 'warnings in a panel' },
  { foreground: 'glass', background: 'green', use: 'label of a green-filled button' },
] satisfies PopupColourPair[]);

/**
 * Each focus-ring colour against each colour it is drawn next to.
 *
 * Invariants: frozen; every name is a `POPUP_PALETTE` key; the foreground of every pair
 * is `focusRing` or `focusRingOuter`; every pair has a WCAG 2 contrast ratio of at least
 * 3:1 (Requirement 15.4).
 */
export const POPUP_FOCUS_PAIRS: readonly PopupColourPair[] = Object.freeze([
  { foreground: 'focusRing', background: 'glass', use: 'focus outline on the page' },
  { foreground: 'focusRing', background: 'panel', use: 'focus outline in a panel' },
  { foreground: 'focusRingOuter', background: 'focusRing', use: 'halo against the outline' },
  { foreground: 'focusRingOuter', background: 'green', use: 'halo on a green-filled control' },
  { foreground: 'focusRingOuter', background: 'amber', use: 'halo on an amber control' },
] satisfies PopupColourPair[]);

/**
 * The WCAG 2 contrast ratio of two colours: (L1 + 0.05) / (L2 + 0.05), with L1 the
 * lighter relative luminance.
 *
 * Invariants: pure and never throws; symmetric in its arguments; the result is from 1
 * (same luminance) to 21 (black and white). Channels are sanitised as in
 * `relativeLuminance`.
 */
export function contrastRatio(a: Rgb, b: Rgb): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Two lowercase hex digits for a channel, clamped to 0..255 and rounded. */
function hexChannel(code: number): string {
  const c = Number.isFinite(code) ? Math.round(Math.min(255, Math.max(0, code))) : 0;
  return c.toString(16).padStart(2, '0');
}

/** `--br-` followed by the kebab-case form of a palette name, e.g. `--br-dim-green`. */
function variableName(name: string): string {
  return `--br-${name.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)}`;
}

/**
 * The CSS custom properties for the Popup_Palette, as `[name, value]` pairs such as
 * `['--br-green', '#94f0a2']`, for the page to set on the root element.
 *
 * Invariants: pure and never throws; a new array on every call; exactly one entry per
 * `POPUP_PALETTE` colour, in palette order; every name starts with `--br-` and is the
 * kebab-case form of the palette name; every value is `#rrggbb` in lowercase and parses
 * back with `rgbFromHex` to the palette colour.
 */
export function paletteCssVariables(): Array<[string, string]> {
  return Object.entries(POPUP_PALETTE).map(([name, c]): [string, string] => [
    variableName(name),
    `#${hexChannel(c.r)}${hexChannel(c.g)}${hexChannel(c.b)}`,
  ]);
}
