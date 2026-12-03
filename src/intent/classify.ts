import type { ViewingContext } from '../engine/sanitise';
import type { Site } from './hosts';
import { surfaceFor, type Surface } from './surface';
import { parseUrl, type ParsedUrl } from './url';

/** How a page is being viewed: drifting, deliberate, or not a tracked page at all. */
export type Intent = 'passive' | 'intentional' | 'untracked';

/** The effect mode for a tracked page: `tv` on YouTube, `phone` on the social sites. */
export type Mode = 'tv' | 'phone';

/** The Classification of a tracked page. Every field is set. */
export interface TrackedClassification {
  readonly intent: 'passive' | 'intentional';
  readonly mode: Mode;
  readonly site: Site;
  readonly surface: Surface;
}

/** The Classification of an untracked page. Mode, Site and Surface are all null. */
export interface UntrackedClassification {
  readonly intent: 'untracked';
  readonly mode: null;
  readonly site: null;
  readonly surface: null;
}

/**
 * The result of classifying a page. Mode, Site and Surface are null exactly when the
 * Intent is `untracked` (Requirement 1.5). Plain data, safe to copy or store.
 */
export type Classification = TrackedClassification | UntrackedClassification;

/** The one untracked Classification. Frozen, so no caller can change it. */
export const UNTRACKED: UntrackedClassification = Object.freeze({
  intent: 'untracked',
  mode: null,
  site: null,
  surface: null,
});

/** The Previous_Surface: the previous page's Surface when it counts, otherwise `none`. */
type PreviousSurface = Surface | 'none';

/** True when a parsed page is a YouTube embed, which is never tracked (Requirement 2.7). */
function isYouTubeEmbed(parsed: ParsedUrl): boolean {
  return parsed.site === 'youtube' && parsed.segments[0] === 'embed';
}

/**
 * Reduces the previous URL to a Previous_Surface (Requirement 8). It is `none` when the
 * previous URL is absent, empty, malformed, untracked, a YouTube embed, or on a Site
 * other than `site`.
 */
function previousSurfaceFor(previousUrl: string | null | undefined, site: Site): PreviousSurface {
  if (previousUrl === undefined || previousUrl === null) return 'none';
  const previous = parseUrl(previousUrl);
  if (previous === null || previous.site !== site || isYouTubeEmbed(previous)) return 'none';
  return surfaceFor(previous);
}

/** Requirement 5: the Intent of a YouTube page. */
function youTubeIntent(surface: Surface, previous: PreviousSurface): 'passive' | 'intentional' {
  if (surface === 'home' || surface === 'shorts') return 'passive';
  if (surface === 'watch') {
    return previous === 'home' || previous === 'shorts' || previous === 'watch'
      ? 'passive'
      : 'intentional';
  }
  return 'intentional';
}

/** Requirement 7: the Intent of an x.com, twitter.com or instagram.com page. */
function socialIntent(surface: Surface, previous: PreviousSurface): 'passive' | 'intentional' {
  if (surface === 'post') return previous === 'none' ? 'intentional' : 'passive';
  if (surface === 'messages' || surface === 'settings' || surface === 'compose') {
    return 'intentional';
  }
  return 'passive';
}

/** The classification algorithm, without the no-throw guard. */
function classifyUnguarded(
  currentUrl: string,
  previousUrl: string | null | undefined,
): Classification {
  const parsed = parseUrl(currentUrl);
  if (parsed === null || isYouTubeEmbed(parsed)) return UNTRACKED;
  const { site } = parsed;
  const surface = surfaceFor(parsed);
  const previous = previousSurfaceFor(previousUrl, site);
  if (site === 'youtube') {
    return { intent: youTubeIntent(surface, previous), mode: 'tv', site, surface };
  }
  return { intent: socialIntent(surface, previous), mode: 'phone', site, surface };
}

/**
 * Classifies the page at `currentUrl`, reached from `previousUrl` in the same tab.
 *
 * Invariants: pure and deterministic, reading only its arguments; never throws for any
 * string, `null` or absent previous URL, returning `UNTRACKED` if anything goes wrong.
 * The Intent is always `passive`, `intentional` or `untracked`. Mode, Site and Surface
 * are null exactly when the Intent is `untracked`, which happens when the current URL
 * is empty, malformed, not `http`/`https`, on a non-default port, on an untracked
 * host, or a YouTube embed, whatever the previous URL. Otherwise Mode is `tv` for
 * YouTube and `phone` for x.com, twitter.com and instagram.com, and Surface is one of
 * the surfaces for that Site. Fragment, query string, host case, trailing slashes and
 * empty path segments of either URL never change the result. The previous URL counts
 * only when it is a tracked, non-embed page on the same Site (x.com and twitter.com
 * are one Site); otherwise the Previous_Surface is `none`. The previous URL affects
 * only YouTube watch pages and social posts, and only through its Surface.
 */
export function classify(currentUrl: string, previousUrl?: string | null): Classification {
  try {
    return classifyUnguarded(currentUrl, previousUrl);
  } catch {
    return UNTRACKED;
  }
}

/** Compile-time check that every Intent has a case. */
function unhandledIntent(intent: never): ViewingContext {
  void intent;
  // Only reachable by a caller that ignores the types. Away never lowers the signal.
  return 'away';
}

/**
 * Maps an Intent to the engine's viewing context.
 *
 * Invariants: pure, total and never throws. `passive` maps to `passive`, `intentional`
 * to `intentional` and `untracked` to `away`. Adding an Intent without a case here
 * fails to compile; any unknown value at run time maps to `away`.
 */
export function toViewingContext(intent: Intent): ViewingContext {
  switch (intent) {
    case 'passive':
      return 'passive';
    case 'intentional':
      return 'intentional';
    case 'untracked':
      return 'away';
    default:
      return unhandledIntent(intent);
  }
}
