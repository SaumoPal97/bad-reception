/** A tracked site. x.com and twitter.com are one site, `x`. */
export type Site = 'youtube' | 'x' | 'instagram';

/** The exact list of tracked hosts, lower-case, each mapped to its Site. */
export const TRACKED_HOSTS: ReadonlyMap<string, Site> = new Map<string, Site>([
  ['youtube.com', 'youtube'],
  ['www.youtube.com', 'youtube'],
  ['m.youtube.com', 'youtube'],
  ['x.com', 'x'],
  ['www.x.com', 'x'],
  ['mobile.x.com', 'x'],
  ['twitter.com', 'x'],
  ['www.twitter.com', 'x'],
  ['mobile.twitter.com', 'x'],
  ['instagram.com', 'instagram'],
  ['www.instagram.com', 'instagram'],
]);

/**
 * Finds the tracked site for a host name.
 *
 * Invariants: pure and never throws; compares without regard to letter case;
 * returns a Site only when the lower-cased host is exactly one of the hosts
 * in TRACKED_HOSTS, with no subdomain, suffix, trailing dot or prefix matching;
 * returns null for every other string, including inherited object keys such
 * as `constructor` or `__proto__`.
 */
export function siteForHost(host: string): Site | null {
  return TRACKED_HOSTS.get(host.toLowerCase()) ?? null;
}
