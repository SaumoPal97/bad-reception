/**
 * The Page_Palette: every colour the try-it page, the TV_Set, the Phone_Handset, the
 * Broadcast, the Avatars and the Feed_Photos define (Requirement 18.3). `styles.css`
 * declares the same colours as custom properties, and the Scene_Model, the Avatar and the
 * Feed_Photo generators name them through `ShapeColour`, so nothing on the page is drawn
 * in a colour that is not listed here.
 *
 * Names are kebab-case, so a stylesheet custom property can carry the same name
 * (`--page-bg`). Groups by prefix: page and controls (no prefix), `tv-` and `brass`
 * (the TV_Set), `phone-` and `feed-` (the Phone_Handset and the Sample_Feed), the
 * Broadcast (`sky-`, `star`, `moon`, `cloud`, `hill-`, `town`, `window-glow`, `ghost`,
 * `caption-`, `pumpkin`), `avatar-` (Avatar colours only) and `photo-` (Feed_Photos).
 *
 * Hues: the page is a blue near-black night; the accent is the popup's phosphor green
 * (#94F0A2); the focus ring is amber at 38°, the popup's amber. Every warm colour (wood,
 * brass, amber, moon, cream, pumpkin, crust) sits at an HSL hue of 35° to 50°, and
 * nothing has a hue from 330° through 0° to 30° with saturation above 0.6, so no colour
 * is Saturated_Red (Requirement 18.3).
 *
 * Contrast ratios (WCAG 2, from `relativeLuminance`, worked by hand to two places):
 *   text   text on page-bg 15.4, text on panel 13.9, text-muted on page-bg 8.8,
 *          text-muted on panel 7.9, accent on page-bg 14.0, accent on panel 12.5,
 *          page-bg on accent 14.0, amber on page-bg 10.5, amber on panel 9.4,
 *          feed-ink on phone-screen 9.8, feed-ink-muted on phone-screen 5.5,
 *          feed-ink on feed-card 11.2, feed-ink-muted on feed-card 6.3,
 *          caption-text on caption-bar 9.3, amber on caption-bar 5.6
 *   focus  amber on page-bg 10.5, amber on panel 9.4, amber on phone-bezel 5.2,
 *          amber on phone-body 7.2, focus-ring-lcd on phone-screen 5.3,
 *          focus-ring-lcd on feed-card 6.0
 *
 * Pure: no DOM, Chrome, timer, clock or random source.
 */

import { rgbFromHex, type Rgb } from '../content/shared/colour';

/**
 * Every colour the page defines, by name.
 *
 * Invariants: frozen; every value is an `Rgb` with whole channels 0..255, parsed from the
 * hex written beside its name; no two names share a value; no value is Saturated_Red;
 * every name of an Avatar colour starts with `avatar-` and no other name does.
 */
export const PAGE_PALETTE = Object.freeze({
  // ---- Page and controls ----
  /** The page background: a deep night blue-black. */
  'page-bg': rgbFromHex('#0B0E1A'),
  /** The Signal_Panel and section panels: a little lighter than the page. */
  panel: rgbFromHex('#151A2C'),
  /** Panel borders, rules and the slider track. */
  'panel-edge': rgbFromHex('#2A3352'),
  /** Body text: warm off-white (hue 44°). */
  text: rgbFromHex('#EDE6D3'),
  /** Secondary text: descriptions, notes and the footer. */
  'text-muted': rgbFromHex('#A9AFC2'),
  /** Phosphor green accent: the Stage_Name, links, the slider thumb, filled buttons. */
  accent: rgbFromHex('#94F0A2'),
  /** Deep phosphor green: the filled part of the slider track and switch tracks. */
  'accent-deep': rgbFromHex('#2F6B3C'),
  /** Amber (hue 38°): the focus ring and warning text such as the failure line. */
  amber: rgbFromHex('#F2B54A'),
  /** The focus ring drawn on the pale LCD (dark amber, hue 39°), where amber is too light. */
  'focus-ring-lcd': rgbFromHex('#6B4A0E'),

  // ---- TV_Set: walnut cabinet, brass knobs, speaker grille ----
  /** The darkest walnut: cabinet edges and deep grain lines. */
  'tv-wood-dark': rgbFromHex('#3A2B14'),
  /** The main walnut of the cabinet. */
  'tv-wood': rgbFromHex('#5A4322'),
  /** Walnut grain streaks. */
  'tv-wood-grain': rgbFromHex('#6A512B'),
  /** The lit top edge of the cabinet bevel. */
  'tv-wood-light': rgbFromHex('#7A5E34'),
  /** The dark inner bevel framing the screen. */
  'tv-bevel': rgbFromHex('#1C1810'),
  /** The screen glass behind the picture: a near-black with a phosphor-green cast. */
  'tv-glass': rgbFromHex('#0B120E'),
  /** The speaker grille cloth. */
  'tv-grille': rgbFromHex('#1A1712'),
  /** The slots in the speaker grille. */
  'tv-grille-slot': rgbFromHex('#0E0C09'),
  /** Brass knob highlight. */
  'brass-light': rgbFromHex('#E8C770'),
  /** Brass knob face. */
  brass: rgbFromHex('#B8913E'),
  /** Brass knob shadow and rim. */
  'brass-shadow': rgbFromHex('#6E5424'),

  // ---- Phone_Handset and Sample_Feed ----
  /** The slate phone body. */
  'phone-body': rgbFromHex('#2B3139'),
  /** The bezel round the screen: lighter than the body, still dark. */
  'phone-bezel': rgbFromHex('#3E4652'),
  /** Keypad key caps. */
  'phone-key': rgbFromHex('#4A5360'),
  /** Key cap borders and shadow. */
  'phone-key-edge': rgbFromHex('#1F242B'),
  /** The earpiece slot. */
  'phone-earpiece': rgbFromHex('#15191F'),
  /** The LCD screen background: a pale green-grey. */
  'phone-screen': rgbFromHex('#C9D6AE'),
  /** A Sample_Post card on the LCD: a little paler than the screen. */
  'feed-card': rgbFromHex('#D9E3C3'),
  /** Dividers between posts. */
  'feed-divider': rgbFromHex('#A3B38A'),
  /** Post text and account names: LCD ink. */
  'feed-ink': rgbFromHex('#1E2A1C'),
  /** Handles and ages: lighter LCD ink. */
  'feed-ink-muted': rgbFromHex('#435238'),

  // ---- Broadcast ----
  /** Night sky band 1, the top: deep indigo. */
  'sky-1': rgbFromHex('#141A4A'),
  /** Night sky band 2. */
  'sky-2': rgbFromHex('#22225E'),
  /** Night sky band 3. */
  'sky-3': rgbFromHex('#36286E'),
  /** Night sky band 4. */
  'sky-4': rgbFromHex('#4A2F78'),
  /** Night sky band 5, at the horizon: violet. */
  'sky-5': rgbFromHex('#5E3A80'),
  /** The fixed stars: a cool white. They never twinkle. */
  star: rgbFromHex('#E9ECFF'),
  /** The moon: a warm pale yellow (hue 46°). */
  moon: rgbFromHex('#F4E2A6'),
  /** The moon's craters. */
  'moon-shade': rgbFromHex('#E2CC88'),
  /** The soft halo round the moon, drawn at low alpha. */
  'moon-halo': rgbFromHex('#D8C894'),
  /** Cloud tops: silvery blue. */
  'cloud-light': rgbFromHex('#C3CDE3'),
  /** Cloud bodies. */
  cloud: rgbFromHex('#9AA8C8'),
  /** Cloud undersides. */
  'cloud-shadow': rgbFromHex('#6E7BA0'),
  /** The far hills: dark teal. */
  'hill-far': rgbFromHex('#1F5A5E'),
  /** The near hills: deep sea green. */
  'hill-near': rgbFromHex('#12403F'),
  /** The moonlit ridge line of the hills: sea green. */
  'hill-line': rgbFromHex('#3FA89A'),
  /** The town's roofs in silhouette. */
  town: rgbFromHex('#0C1220'),
  /** Lit windows in the town (hue 40°). */
  'window-glow': rgbFromHex('#F2C46A'),
  /** The ghost's body: a pale glowing mint white. */
  ghost: rgbFromHex('#E6F4F0'),
  /** The glow round the ghost, drawn at low alpha. */
  'ghost-glow': rgbFromHex('#B8E6DA'),
  /** The ghost's eyes. */
  'ghost-eye': rgbFromHex('#1A1F3A'),
  /** The lower-third caption bar: a strong deep blue. */
  'caption-bar': rgbFromHex('#123C8C'),
  /** The thin teal stripe along the top of the caption bar. */
  'caption-stripe': rgbFromHex('#36C2B0'),
  /** The caption's programme line: cream. The channel line is amber. */
  'caption-text': rgbFromHex('#FFF4D6'),
  /** Pumpkin orange (hue 36°): pumpkins in the town and a kite. */
  pumpkin: rgbFromHex('#E89E2E'),

  // ---- Avatar colours (backgrounds, then figures) ----
  'avatar-indigo': rgbFromHex('#2E3A8C'),
  'avatar-teal': rgbFromHex('#1F6B6B'),
  'avatar-plum': rgbFromHex('#5B3478'),
  'avatar-moss': rgbFromHex('#3F5E2A'),
  'avatar-ink': rgbFromHex('#1E2433'),
  'avatar-cream': rgbFromHex('#F3E6C4'),
  'avatar-mint': rgbFromHex('#A8E6CF'),
  'avatar-sky': rgbFromHex('#A9C8F5'),
  'avatar-gold': rgbFromHex('#E8C45A'),
  'avatar-lilac': rgbFromHex('#D7C2F0'),

  // ---- Feed_Photo colours ----
  /** Moon over roofs: the night sky. */
  'photo-sky': rgbFromHex('#23306A'),
  /** Moon over roofs: the roofs. */
  'photo-roof': rgbFromHex('#121729'),
  /** Moon over roofs: chimneys and roof edges. */
  'photo-chimney': rgbFromHex('#2A2F45'),
  /** Loaf: the crust (hue 36°). */
  'photo-crust': rgbFromHex('#B07C2E'),
  /** Loaf: the cut crumb. */
  'photo-crumb': rgbFromHex('#EBD3A0'),
  /** Loaf: pumpkin seeds. */
  'photo-seed': rgbFromHex('#5E7A3A'),
  /** Loaf: the plate. */
  'photo-plate': rgbFromHex('#E6E1D3'),
  /** Loaf: the blue table cloth. */
  'photo-cloth': rgbFromHex('#3B5A78'),
  /** Kites: the daytime sky. */
  'photo-day-sky': rgbFromHex('#8FC3E8'),
  /** Kites: a teal kite. */
  'photo-kite-teal': rgbFromHex('#1FA39A'),
  /** Kites: a violet kite. */
  'photo-kite-violet': rgbFromHex('#7A4FC0'),
  /** Kites: the common's grass. */
  'photo-grass': rgbFromHex('#4F8A3C'),
  /** Kites: the tree. */
  'photo-tree': rgbFromHex('#2F5A2A'),
  /** Kites: the kite strings. */
  'photo-string': rgbFromHex('#F5F0E1'),
  /** Cat on a sill: the wall. */
  'photo-wall': rgbFromHex('#3B4A5C'),
  /** Cat on a sill: the windowsill. */
  'photo-sill': rgbFromHex('#C9B48A'),
  /** Cat on a sill: the cat. */
  'photo-cat': rgbFromHex('#2A2A33'),
  /** Cat on a sill: the cat's eyes. */
  'photo-cat-eye': rgbFromHex('#D8E05A'),
  /** Cat on a sill: the window pane. */
  'photo-pane': rgbFromHex('#9FB7D6'),
  /** Cat on a sill: the curtain. */
  'photo-curtain': rgbFromHex('#6E5A9A'),
} as const satisfies Record<string, Rgb>);

/** The name of one Page_Palette colour. */
export type PageColourName = keyof typeof PAGE_PALETTE;

/** The name of one Avatar colour: a Page_Palette name starting with `avatar-`. */
export type AvatarColourName = Extract<PageColourName, `avatar-${string}`>;

/**
 * Every Page_Palette colour as a flat list, so one test shows none is Saturated_Red and
 * the stylesheet test can look colours up (Requirement 18.3).
 *
 * Invariants: frozen; holds every `PAGE_PALETTE` value, in palette order, and nothing else.
 */
export const PAGE_COLOURS: readonly Rgb[] = Object.freeze(Object.values(PAGE_PALETTE));

/**
 * Every text colour with each background it is drawn on, as `[foreground, background]`.
 * The stylesheet and the canvas draw text only in these pairs.
 *
 * Invariants: frozen; every name is a `PAGE_PALETTE` name; every pair has a WCAG 2
 * contrast ratio of at least 4.5:1 (Requirement 16.7).
 */
export const TEXT_PAIRS: readonly (readonly [PageColourName, PageColourName])[] = Object.freeze([
  ['text', 'page-bg'], // 15.4: body text
  ['text', 'panel'], // 13.9: labels in the Signal_Panel
  ['text-muted', 'page-bg'], // 8.8: notes and the footer
  ['text-muted', 'panel'], // 7.9: switch descriptions
  ['accent', 'page-bg'], // 14.0: links
  ['accent', 'panel'], // 12.5: the Stage_Name
  ['page-bg', 'accent'], // 14.0: the label of a green-filled button
  ['amber', 'page-bg'], // 10.5: the renderer-failure line
  ['amber', 'panel'], // 9.4: the reduced-motion and sound notes
  ['feed-ink', 'phone-screen'], // 9.8: post text on the LCD
  ['feed-ink-muted', 'phone-screen'], // 5.5: handles and ages on the LCD
  ['feed-ink', 'feed-card'], // 11.2: post text on a card
  ['feed-ink-muted', 'feed-card'], // 6.3: handles and ages on a card
  ['caption-text', 'caption-bar'], // 9.3: the Broadcast's programme line
  ['amber', 'caption-bar'], // 5.6: the Broadcast's channel line
  ['tv-wood-dark', 'brass'], // 4.7: the maker's badge on the TV_Set (decorative, aria-hidden)
  ['text', 'phone-key'], // 6.2: the digits on the handset's key caps (decorative, aria-hidden)
] as const);

/**
 * Each focus-ring colour with each background it is drawn against, as
 * `[ring, background]`. `amber` is the ring everywhere except on the pale LCD, where
 * `focus-ring-lcd` is used.
 *
 * Invariants: frozen; every name is a `PAGE_PALETTE` name; the ring of every pair is
 * `amber` or `focus-ring-lcd`; every pair has a WCAG 2 contrast ratio of at least 3:1
 * (Requirement 16.2).
 */
export const FOCUS_PAIRS: readonly (readonly [PageColourName, PageColourName])[] = Object.freeze([
  ['amber', 'page-bg'], // 10.5: links and controls on the page
  ['amber', 'panel'], // 9.4: the slider, buttons and switches
  ['amber', 'phone-bezel'], // 5.2: the Sample_Feed's outline lands on the bezel
  ['amber', 'phone-body'], // 7.2: the outline where the bezel is thin
  ['focus-ring-lcd', 'phone-screen'], // 5.3: a ring drawn on the LCD
  ['focus-ring-lcd', 'feed-card'], // 6.0: a ring drawn on a post card
] as const);

/**
 * The pre-checked Avatar colour pairs, as `[background, figure]`. The Avatar generator
 * picks one of these by hash, so its figure is always legible on its tile.
 *
 * Invariants: frozen; both names of every pair are Avatar colours; the two differ; every
 * pair has a WCAG 2 contrast ratio of at least 3:1 (worked by hand: each is 4.4:1 or more).
 */
export const AVATAR_PAIRS: readonly (readonly [AvatarColourName, AvatarColourName])[] =
  Object.freeze([
    ['avatar-indigo', 'avatar-cream'], // 8.1
    ['avatar-indigo', 'avatar-gold'], // 5.9
    ['avatar-indigo', 'avatar-mint'], // 7.1
    ['avatar-teal', 'avatar-cream'], // 5.0
    ['avatar-teal', 'avatar-mint'], // 4.4
    ['avatar-plum', 'avatar-gold'], // 5.7
    ['avatar-plum', 'avatar-mint'], // 6.7
    ['avatar-plum', 'avatar-cream'], // 7.7
    ['avatar-moss', 'avatar-cream'], // 4.4
    ['avatar-ink', 'avatar-lilac'], // 9.5
    ['avatar-ink', 'avatar-sky'], // 9.1
    ['avatar-ink', 'avatar-gold'], // 9.2
  ] as const);
