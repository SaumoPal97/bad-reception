/**
 * What the wide Handset's keys do (device-frame Requirement 16): a pure map from a key and
 * a site to an action, the names the keys carry, and how far and how a scroll key moves.
 * No DOM, clock, storage or Chrome API, so it runs in Node tests; `device.ts` only performs
 * what it returns.
 */

/** The keys of the wide Handset that operate the site, by id. Digits use their own cap. */
export type HandsetControlKey = 'softLeft' | 'softRight' | 'up' | 'down' | 'center';

/** The sites whose main places the digit keys know. Every other host is `other`. */
export type KeySite = 'instagram' | 'x' | 'other';

/** What a key does. A `go` path is on the site's own origin and starts with one "/". */
export type KeyAction =
  | { readonly kind: 'back' }
  | { readonly kind: 'go'; readonly path: string }
  | { readonly kind: 'scroll'; readonly direction: 'up' | 'down' };

/** One main place a digit key opens. */
interface Place {
  readonly path: string;
  readonly label: string;
}

/** The root path both soft-key Home and the sites' own roots use. */
export const HOME_PATH = '/';

/** The digit keys' main places per site. Every path starts with exactly one "/". */
const PLACES: Readonly<Record<'instagram' | 'x', Readonly<Record<string, Place>>>> = Object.freeze({
  instagram: Object.freeze({
    '1': { path: '/', label: 'Home' },
    '2': { path: '/explore/', label: 'Search' },
    '3': { path: '/reels/', label: 'Reels' },
    '4': { path: '/direct/inbox/', label: 'Messages' },
  }),
  x: Object.freeze({
    '1': { path: '/home', label: 'Home' },
    '2': { path: '/explore', label: 'Explore' },
    '3': { path: '/notifications', label: 'Notifications' },
    '4': { path: '/messages', label: 'Messages' },
  }),
});

/** How much of the screen's height a scroll key moves, as a fraction. */
export const SCROLL_FRACTION = 0.85;

/**
 * The site a host name belongs to.
 *
 * Invariants: pure and total; case-insensitive; one trailing dot ignored; `instagram` for
 * `instagram.com` and its subdomains, `x` for `x.com`, `twitter.com` and their subdomains,
 * `other` for everything else, including a name that merely ends in those letters
 * (`notx.com`).
 */
export function siteForHost(hostname: string): KeySite {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  const on = (domain: string): boolean => host === domain || host.endsWith(`.${domain}`);
  if (on('instagram.com')) return 'instagram';
  if (on('x.com') || on('twitter.com')) return 'x';
  return 'other';
}

/**
 * The action of a key.
 *
 * Invariants: pure and total; never throws, for any key text and any site text.
 * - while `blocked` is true the result is always null;
 * - `softLeft` is `back`; `softRight` is `go` to HOME_PATH; `up` and `down` are `scroll`
 *   in that direction; `center` is null;
 * - the digits "1" to "4" are `go` to the site's main place (see the table in this
 *   module's source) on `instagram` and `x`, and null on `other`; every other key text is
 *   null;
 * - every `go` path starts with exactly one "/" and holds no backslash, so it can only
 *   reach the site the page is already on.
 */
export function keyAction(key: string, site: string, blocked: boolean): KeyAction | null {
  if (blocked) return null;
  switch (key) {
    case 'softLeft':
      return { kind: 'back' };
    case 'softRight':
      return { kind: 'go', path: HOME_PATH };
    case 'up':
      return { kind: 'scroll', direction: 'up' };
    case 'down':
      return { kind: 'scroll', direction: 'down' };
    default:
      break;
  }
  if (site !== 'instagram' && site !== 'x') return null;
  const place = Object.hasOwn(PLACES[site], key) ? PLACES[site][key] : undefined;
  return place === undefined ? null : { kind: 'go', path: place.path };
}

/**
 * The accessible name of a key.
 *
 * Invariants: pure and total; never empty; "Back", "Home", "Scroll up", "Scroll down" and
 * "Select" for the control keys; for a digit with a place on the site the place and the
 * digit ("Search, key 2"); otherwise "Key " and the key's text, with "star" and "hash" for
 * `*` and `#`.
 */
export function keyLabel(key: string, site: string): string {
  switch (key) {
    case 'softLeft':
      return 'Back';
    case 'softRight':
      return 'Home';
    case 'up':
      return 'Scroll up';
    case 'down':
      return 'Scroll down';
    case 'center':
      return 'Select';
    default:
      break;
  }
  if ((site === 'instagram' || site === 'x') && Object.hasOwn(PLACES[site], key)) {
    return `${PLACES[site][key]?.label ?? 'Key'}, key ${key}`;
  }
  if (key === '*') return 'Key star';
  if (key === '#') return 'Key hash';
  return `Key ${key}`;
}

/**
 * How far a scroll key moves the page, in CSS px.
 *
 * Invariants: pure and total; 0 (no scroll) for a screen height that is not finite or not
 * positive; otherwise `round(SCROLL_FRACTION × height)` capped at `floor(height)`, with the
 * sign of the direction (negative for `up`), so its size never exceeds the screen's height
 * (a screen under 1 px tall gives 0); never -0.
 */
export function scrollDelta(direction: 'up' | 'down', screenHeight: number): number {
  if (!Number.isFinite(screenHeight) || screenHeight <= 0) return 0;
  const size = Math.min(Math.round(SCROLL_FRACTION * screenHeight), Math.floor(screenHeight));
  if (size === 0) return 0;
  return direction === 'up' ? -size : size;
}

/**
 * The scroll behaviour for a key press.
 *
 * Invariants: pure and total; `auto` (an instant jump) exactly when calm mode is on,
 * `smooth` otherwise.
 */
export function scrollBehaviour(calm: boolean): 'auto' | 'smooth' {
  return calm ? 'auto' : 'smooth';
}
