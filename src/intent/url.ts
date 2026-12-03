import { siteForHost, type Site } from './hosts';

/** A tracked page URL reduced to the parts the classifier reads. */
export interface ParsedUrl {
  /** The tracked site the host belongs to. */
  readonly site: Site;
  /** Non-empty path segments, lower-cased, for matching fixed keywords. */
  readonly segments: readonly string[];
  /** The same segments in their original case, for matching user names. */
  readonly rawSegments: readonly string[];
  /** The search string as `URL.search` gives it, including the leading `?`, or `''`. */
  readonly query: string;
}

/** Parses an absolute URL string with the standard URL class, or returns null. */
function toUrl(input: string): URL | null {
  if (input === '') return null;
  try {
    return new URL(input);
  } catch {
    return null;
  }
}

/** Splits a URL path on `/` and drops empty segments. Segments stay percent-encoded. */
function pathSegments(pathname: string): string[] {
  return pathname.split('/').filter((segment) => segment !== '');
}

/**
 * Parses a URL string into the normalised view of a tracked page.
 *
 * Invariants: pure and never throws for any string. Returns null when the
 * string is empty, is not an absolute URL, cannot be parsed by `URL`, has a
 * scheme other than `http` or `https`, has an explicit port other than the
 * scheme's default, or has a host that is not exactly a tracked host (so
 * lookalikes, extra subdomains and a trailing dot give null). The host is read
 * from `URL.hostname`, so a user name and password are ignored and letter case
 * does not matter. Empty path segments are dropped, so a trailing slash or a
 * doubled slash changes nothing. Segments are compared as `URL.pathname` gives
 * them, still percent-encoded; `segments` is the lower-cased copy and
 * `rawSegments` keeps the original case, and both have the same length. `query`
 * is `URL.search` unchanged. The fragment is never read, so two URLs that
 * differ only in their fragment give equal results.
 */
export function parseUrl(input: string): ParsedUrl | null {
  const url = toUrl(input);
  if (url === null) return null;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  // URL reports a default port, written or not, as ''.
  if (url.port !== '') return null;
  const site = siteForHost(url.hostname);
  if (site === null) return null;
  const rawSegments = pathSegments(url.pathname);
  return {
    site,
    segments: rawSegments.map((segment) => segment.toLowerCase()),
    rawSegments,
    query: url.search,
  };
}

/**
 * Builds the Page_Key the reducer uses to tell one page from the next.
 *
 * Invariants: pure and never throws for any string. Returns null exactly when
 * the string is empty or cannot be parsed by `URL`; any other string, tracked
 * or not, gets a key. The key is the scheme, the lower-case host (with an
 * explicit non-default port, if any, so a tracked page never shares a key
 * with the same path on another port), the lower-cased non-empty path
 * segments joined by `/`, and `URL.search` unchanged. User name, password and
 * fragment are excluded, so URLs that differ only in those, in host case, by
 * a trailing slash or by empty path segments get equal keys, while URLs that
 * differ in their query string get different keys.
 */
export function pageKey(input: string): string | null {
  const url = toUrl(input);
  if (url === null) return null;
  const segments = pathSegments(url.pathname).map((segment) => segment.toLowerCase());
  return `${url.protocol}//${url.host.toLowerCase()}/${segments.join('/')}${url.search}`;
}
