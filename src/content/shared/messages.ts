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

/** The maker's badge on the TV_Cabinet and the Handset (device-frame 2.2, 3.1). Our own name. */
export const MAKER_BADGE = 'BAD RECEPTION';

/** Drawn by the TV_Cabinet over the Screen while the site is Blocked (device-frame 9.1). */
export const OFF_AIR_TV_LINE = 'BACK ON AIR AFTER A BREAK';

/** Drawn by the Handset over the Screen while the site is Blocked (device-frame 9.1). */
export const OFF_AIR_PHONE_LINE = 'NO SERVICE - TRY AGAIN LATER';

/**
 * Announced once to screen readers each time the site becomes Blocked (device-frame 9.2).
 * It is never drawn, but it is a Message so every on-page word lives in this module.
 */
export const OFF_AIR_ANNOUNCEMENT =
  'Off the air. This site is blocked until signal returns. Time away from tracked sites brings it back.';

/** Every Message above, so tests can check that the Bitmap_Font covers them all. */
export const MESSAGES: readonly string[] = [
  SEARCHING,
  NO_SERVICE,
  ...SIGN_OFF_LINES,
  TEST_CARD_CAPTION,
  MAKER_BADGE,
  OFF_AIR_TV_LINE,
  OFF_AIR_PHONE_LINE,
  OFF_AIR_ANNOUNCEMENT,
];
