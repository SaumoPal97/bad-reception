import type { ParsedUrl } from './url';

/** The recognised page types on YouTube. */
export type YouTubeSurface =
  | 'home'
  | 'shorts'
  | 'watch'
  | 'search'
  | 'subscriptions'
  | 'channel'
  | 'playlist'
  | 'history'
  | 'library'
  | 'other';

/** The recognised page types on x.com, twitter.com and instagram.com. */
export type SocialSurface =
  | 'home'
  | 'explore'
  | 'search'
  | 'reels'
  | 'profile'
  | 'post'
  | 'messages'
  | 'settings'
  | 'compose'
  | 'other';

/** A recognised page type on any tracked site. */
export type Surface = YouTubeSurface | SocialSurface;

/** First segments on X that name a settings or account page (Requirement 6.5). */
const X_SETTINGS: ReadonlySet<string> = new Set([
  'settings',
  'account',
  'login',
  'logout',
  'signup',
]);

/** Lower-case words that are never an X user name (Requirement 6.8). */
const X_RESERVED: ReadonlySet<string> = new Set([
  'home',
  'explore',
  'search',
  'messages',
  'settings',
  'account',
  'login',
  'logout',
  'signup',
  'compose',
  'notifications',
  'i',
  'tos',
  'privacy',
]);

/** Lower-case words that are never an Instagram user name (Requirement 6.17). */
const INSTAGRAM_RESERVED: ReadonlySet<string> = new Set([
  'explore',
  'reels',
  'reel',
  'p',
  'direct',
  'accounts',
  'create',
  'stories',
  'about',
  'legal',
  'developer',
  'web',
]);

const X_USER_NAME = /^[A-Za-z0-9_]{1,15}$/;

const INSTAGRAM_USER_NAME = /^[A-Za-z0-9._]{1,30}$/;

/**
 * True when the original-case segment matches the user-name pattern and its
 * lower-cased form is not a reserved word.
 */
function isUserName(
  raw: string | undefined,
  lower: string | undefined,
  pattern: RegExp,
  reserved: ReadonlySet<string>,
): boolean {
  if (raw === undefined || lower === undefined) return false;
  return pattern.test(raw) && !reserved.has(lower);
}

/** Requirement 4, applied in order to lower-cased segments. */
function youTubeSurface(segments: readonly string[]): YouTubeSurface {
  const [first, second] = segments;
  if (first === undefined) return 'home';
  if (first === 'shorts') return 'shorts';
  if (first === 'watch') return 'watch';
  if (first === 'results') return 'search';
  if (first === 'feed') {
    if (second === 'subscriptions') return 'subscriptions';
    if (second === 'history') return 'history';
    if (second === 'library' || second === 'you' || second === 'playlists') return 'library';
    // No later rule matches a first segment of `feed`.
    return 'other';
  }
  if (first === 'playlist') return 'playlist';
  if (first.startsWith('@')) return 'channel';
  if ((first === 'channel' || first === 'c' || first === 'user') && second !== undefined) {
    return 'channel';
  }
  return 'other';
}

/** Requirement 6.1 to 6.8 and 6.18, applied in order. */
function xSurface(segments: readonly string[], rawSegments: readonly string[]): SocialSurface {
  const [first, second, third, fourth] = segments;
  if (first === undefined) return 'home';
  if (first === 'home' && second === undefined) return 'home';
  if (first === 'explore') return 'explore';
  if (first === 'search') return 'search';
  if (first === 'messages' || (first === 'i' && second === 'chat')) return 'messages';
  if (X_SETTINGS.has(first) || (first === 'i' && second === 'flow')) return 'settings';
  if (first === 'compose') return 'compose';
  if (first === 'i' && second === 'web' && third === 'status' && fourth !== undefined) {
    return 'post';
  }
  if (second === 'status' && third !== undefined) return 'post';
  if (isUserName(rawSegments[0], first, X_USER_NAME, X_RESERVED)) return 'profile';
  return 'other';
}

/** Requirement 6.9 to 6.18, applied in order. */
function instagramSurface(
  segments: readonly string[],
  rawSegments: readonly string[],
): SocialSurface {
  const [first, second, third] = segments;
  if (first === undefined) return 'home';
  if (first === 'explore') return second === 'search' ? 'search' : 'explore';
  if (first === 'reels' || first === 'reel') return 'reels';
  if (second === 'reel' && third !== undefined) return 'reels';
  if (first === 'p' && second !== undefined) return 'post';
  if (second === 'p' && third !== undefined) return 'post';
  if (first === 'direct') return 'messages';
  if (first === 'accounts') return 'settings';
  if (first === 'create') return 'compose';
  if (isUserName(rawSegments[0], first, INSTAGRAM_USER_NAME, INSTAGRAM_RESERVED)) {
    return 'profile';
  }
  return 'other';
}

/**
 * Names the page type of a parsed tracked URL.
 *
 * Invariants: pure, total over every ParsedUrl and never throws. The result
 * depends only on `parsed.site`, `parsed.segments` and `parsed.rawSegments`;
 * the query string never matters. For Site `youtube` the result is one of the
 * ten YouTube surfaces, chosen by Requirement 4 in order; for Sites `x` and
 * `instagram` it is one of the ten social surfaces, chosen by Requirement 6
 * in order. Fixed keywords are matched against the lower-cased segments, so
 * letter case does not matter. User names are checked on the original-case
 * first segment against the length limit and character class for the Site
 * (1 to 15 of `A-Za-z0-9_` on X, 1 to 30 of `A-Za-z0-9._` on Instagram), and
 * a name that is a reserved word in any letter case is never a profile. Pages
 * that match no rule get `other`. A YouTube embed is untracked and is rejected
 * by the classifier before this function is called; if called for one, it
 * returns `other`.
 */
export function surfaceFor(parsed: ParsedUrl): Surface {
  if (parsed.site === 'youtube') return youTubeSurface(parsed.segments);
  if (parsed.site === 'x') return xSurface(parsed.segments, parsed.rawSegments);
  return instagramSurface(parsed.segments, parsed.rawSegments);
}
