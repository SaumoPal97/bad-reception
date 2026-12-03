/**
 * Every colour the Effects define. Renderers take their canvas fills, CSS colours and
 * gradient stops from here only, so one test over `ALL_COLOURS` shows that no colour we
 * draw is Saturated_Red (Requirement 7.5, 17.5). Colours that come from the video or the
 * page are not ours and are not listed.
 *
 * The chroma-bleed step multiplies the video frame by pure red and by cyan to split its
 * channels. Those are channel masks applied to the video's own colours, never painted
 * as a colour of ours, so they are deliberately not part of this palette.
 */

import { rgbFromHex, type Rgb } from './colour';
import { NOISE_GREY_MAX, NOISE_GREY_MIN } from './noise';

/** A grey with every channel at the same sRGB code. */
function grey(code: number): Rgb {
  return { r: code, g: code, b: code };
}

/** The colours of the TV_Renderer's layers, the Sign_Off slate and the Antenna_Control. */
export const TV_PALETTE = Object.freeze({
  /** Warm, slightly green phosphor white: scanline tint, slate type, focus outline. */
  phosphorWhite: rgbFromHex('#F2F5DC'),
  /** The roll's blanking bar, and the focus outline's outer ring. */
  blanking: rgbFromHex('#101210'),
  /** The Sign_Off slate background. */
  slate: rgbFromHex('#15181A'),
  /** The flat plate under full static: the mid noise grey. */
  staticBacking: rgbFromHex('#676767'),
  /** The Antenna_Control's rounded base. */
  antennaBase: rgbFromHex('#22241F'),
  /** The Antenna_Control's brushed-metal rods and ball tips. */
  antennaMetal: rgbFromHex('#A7AA9C'),
  /** The curved-glass vignette and the scanlines' dark lines. */
  vignetteBlack: rgbFromHex('#000000'),
  /** The faint diagonal sheen on the curved glass. */
  sheenWhite: rgbFromHex('#FFFFFF'),
  /** The darkest and brightest snow greys (see `noise.ts`), also the calm grain. */
  noiseDark: grey(NOISE_GREY_MIN),
  noiseLight: grey(NOISE_GREY_MAX),
  /** The warm multiply fill at full colour wash, (255 − 15, 255, 255 − 36). */
  phosphorWash: { r: 240, g: 255, b: 219 },
} satisfies Readonly<Record<string, Rgb>>);

/** The flat four-tone green-grey LCD of phone mode, darkest to palest. */
export const LCD_PALETTE = Object.freeze({
  dark: rgbFromHex('#2B3326'),
  mid: rgbFromHex('#56634A'),
  light: rgbFromHex('#95A282'),
  pale: rgbFromHex('#C4CCAE'),
} satisfies Readonly<Record<string, Rgb>>);

/**
 * The Test_Card's muted colours. Every entry has HSL saturation of at most 0.5, so the
 * card reads as a printed engineering card, not as broadcast colour bars. The brick tone
 * sits at hue 12° with saturation 0.45: red-ish but well under the Saturated_Red limit.
 */
export const TEST_CARD_PALETTE = Object.freeze({
  /** The surround outside the frame. */
  background: rgbFromHex('#1A1C18'),
  /** The centre panel behind the TV drawing. */
  panel: rgbFromHex('#23271F'),
  /** The caption plate. */
  plate: rgbFromHex('#101210'),
  /** Frame, tile rules, registration ticks, line art and caption: a muted phosphor white. */
  cardWhite: rgbFromHex('#EEF0DC'),
  /** The dark ground of the line-pair gratings. */
  gratingDark: rgbFromHex('#101210'),
  ochre: rgbFromHex('#BD9442'),
  sage: rgbFromHex('#80A06A'),
  slateBlue: rgbFromHex('#56749F'),
  dustyTeal: rgbFromHex('#4B8B8B'),
  brick: rgbFromHex('#A6543F'),
} satisfies Readonly<Record<string, Rgb>>);

/** The Test_Card's eight-step grey wedge, darkest to lightest, in near-even lightness steps. */
export const GREY_WEDGE: readonly Rgb[] = Object.freeze(
  [20, 52, 84, 116, 148, 180, 212, 240].map(grey),
);

/**
 * Every colour the Effects define: the TV, LCD and Test_Card palettes and the grey wedge.
 * Any colour a renderer paints, including CSS colours and gradient stops, is one of these.
 */
export const ALL_COLOURS: readonly Rgb[] = Object.freeze([
  ...Object.values(TV_PALETTE),
  ...Object.values(LCD_PALETTE),
  ...Object.values(TEST_CARD_PALETTE),
  ...GREY_WEDGE,
]);
