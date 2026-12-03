/**
 * The Messages: the only text the Effects draw on the page (Requirement 24.1). Every
 * one is drawn with the Bitmap_Font, so every character here must have a glyph in
 * `GLYPHS`. The wording is our own and names no real broadcaster, phone maker or
 * network (Requirement 24.3).
 */

/** Shown on and off over the feed at phone stage 4. */
export const SEARCHING = 'Searching for network…';

/** Shown over the feed at phone stage 5. */
export const NO_SERVICE = 'No Service';

/** The TV Sign_Off slate at stage 5, one entry per line, top to bottom. */
export const SIGN_OFF_LINES = ["THAT'S ALL FOR TONIGHT", 'GOODNIGHT'] as const;

/** The caption under the Test_Card at TV stage 5. */
export const TEST_CARD_CAPTION = 'PLEASE STAND BY';

/** Every Message above, so tests can check that the Bitmap_Font covers them all. */
export const MESSAGES: readonly string[] = [
  SEARCHING,
  NO_SERVICE,
  ...SIGN_OFF_LINES,
  TEST_CARD_CAPTION,
];
