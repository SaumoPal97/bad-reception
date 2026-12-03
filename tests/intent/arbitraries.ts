import * as fc from 'fast-check';
import { TRACKED_HOSTS, type Site } from '../../src/intent/hosts';
import { initialTabState, reduceTab, type TabState } from '../../src/intent/reducer';
import type { Surface } from '../../src/intent/surface';

/** Number of runs for every property test. */
export const PROPERTY_RUNS = 200;

const TRACKED_HOST_LIST: readonly string[] = [...TRACKED_HOSTS.keys()];

const LABEL_CHARS: readonly string[] = [...'abcdefghijklmnopqrstuvwxyz0123456789'];

const SAFE_CHARS: readonly string[] = [
  ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-',
];

/** A few paths with and without queries, covering both TV and phone pages. */
const SAMPLE_PATHS: readonly string[] = [
  '',
  '/',
  '/watch?v=abc',
  '/shorts/abc',
  '/results?search_query=cats',
  '/@handle',
  '/feed/subscriptions',
  '/home',
  '/jack/status/1',
  '/messages',
  '/p/abc/',
  '/reel/abc',
  '/explore',
];

/** Hosts that look like tracked hosts but are not in the list. */
const LOOKALIKE_HOSTS: readonly string[] = [
  'youtube.com.example.org',
  'notyoutube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'wwwyoutube.com',
  'youtu.be',
  'youtube.co',
  'api.x.com',
  'x.co',
  'twitter.com.example.net',
  'instagram.net',
  'instagram.com.example.test',
];

/** Schemes other than http and https, written before a tracked host. */
const OTHER_SCHEMES: readonly string[] = [
  'ftp',
  'ws',
  'wss',
  'file',
  'chrome',
  'chrome-extension',
  'about',
  'data',
  'javascript',
  'blob',
  'view-source',
  'httpx',
];

/** Strings that are not URLs, are relative, or are malformed in some way. */
const JUNK_STRINGS: readonly string[] = [
  '',
  ' ',
  'not a url',
  '/watch?v=1',
  'watch?v=1',
  'youtube.com/watch',
  '//youtube.com/watch',
  'https://',
  'https:',
  '://',
  'http://[::1',
  'https://youtube.com:99999/',
  'https://%zz/',
  'https://you tube.com/',
  'https://youtube.com\u0000/',
  '\u0000',
  'javascript:alert(1)',
  '#fragment-only',
  '?v=1',
];

const schemeArb: fc.Arbitrary<string> = fc.constantFrom('http', 'https');

const pathArb: fc.Arbitrary<string> = fc.constantFrom(...SAMPLE_PATHS);

const labelArb: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom(...LABEL_CHARS),
  minLength: 1,
  maxLength: 10,
});

const safeTextArb: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom(...SAFE_CHARS),
  maxLength: 12,
});

/** Any one of the eleven tracked hosts, lower-case. */
export const trackedHostArb: fc.Arbitrary<string> = fc.constantFrom(...TRACKED_HOST_LIST);

/** A simple tracked http or https URL on a default port. */
const simpleTrackedUrlArb: fc.Arbitrary<string> = fc
  .record({ scheme: schemeArb, host: trackedHostArb, path: pathArb })
  .map(({ scheme, host, path }) => `${scheme}://${host}${path}`);

const lookalikeHostArb: fc.Arbitrary<string> = fc.constantFrom(...LOOKALIKE_HOSTS);

/** A tracked host with one more label in front, never itself a tracked host. */
const extraSubdomainHostArb: fc.Arbitrary<string> = fc
  .record({ label: labelArb, host: trackedHostArb })
  .map(({ label, host }) => `${label}.${host}`)
  .filter((host) => !TRACKED_HOSTS.has(host));

/** A tracked host with a trailing dot. */
const trailingDotHostArb: fc.Arbitrary<string> = trackedHostArb.map((host) => `${host}.`);

const untrackedHostUrlArb: fc.Arbitrary<string> = fc
  .record({
    scheme: schemeArb,
    host: fc.oneof(lookalikeHostArb, extraSubdomainHostArb, trailingDotHostArb),
    path: pathArb,
  })
  .map(({ scheme, host, path }) => `${scheme}://${host}${path}`);

const otherSchemeUrlArb: fc.Arbitrary<string> = fc
  .record({ scheme: fc.constantFrom(...OTHER_SCHEMES), host: trackedHostArb, path: pathArb })
  .map(({ scheme, host, path }) => `${scheme}://${host}${path}`);

const nonDefaultPortUrlArb: fc.Arbitrary<string> = fc
  .record({
    scheme: schemeArb,
    host: trackedHostArb,
    port: fc.integer({ min: 0, max: 65535 }),
    path: pathArb,
  })
  .filter(({ scheme, port }) => port !== (scheme === 'http' ? 80 : 443))
  .map(({ scheme, host, port, path }) => `${scheme}://${host}:${port}${path}`);

/**
 * A URL that must be untracked: a lookalike host, an extra subdomain, a
 * trailing-dot host, a scheme other than http or https, or an explicit
 * non-default port on a tracked host.
 */
export const untrackedUrlArb: fc.Arbitrary<string> = fc.oneof(
  untrackedHostUrlArb,
  otherSchemeUrlArb,
  nonDefaultPortUrlArb,
);

/** Any string at all, with empty, relative and malformed URLs over-represented. */
export const junkStringArb: fc.Arbitrary<string> = fc.oneof(
  fc.string(),
  fc.string({ unit: 'binary' }),
  fc.constantFrom(...JUNK_STRINGS),
  fc.webUrl(),
  untrackedUrlArb,
);

/** A previous-page input: a string of any kind, null, or undefined. */
export const previousInputArb: fc.Arbitrary<string | null | undefined> = fc.oneof(
  fc.constant(null),
  fc.constant(undefined),
  simpleTrackedUrlArb,
  untrackedUrlArb,
  junkStringArb,
);

/** Which parts of a URL `perturbUrl` may change. Every part is on by default. */
export interface Perturbations {
  /** Replace the fragment with another fragment or none. */
  readonly fragment?: boolean;
  /** Replace the query string with another query string or none. */
  readonly query?: boolean;
  /** Change the letter case of the host name (not the scheme, path or query). */
  readonly hostCase?: boolean;
  /** Add empty path segments and a trailing slash, keeping the non-empty segments. */
  readonly slashes?: boolean;
}

const fragmentTextArb: fc.Arbitrary<string> = safeTextArb.map((text) => `#${text}`);

const fragmentArb: fc.Arbitrary<string> = fc.option(fragmentTextArb, { nil: '' });

const queryArb: fc.Arbitrary<string> = fc
  .array(fc.record({ key: safeTextArb, value: safeTextArb }), { maxLength: 3 })
  .map((pairs) => {
    if (pairs.length === 0) return '';
    return `?${pairs.map(({ key, value }) => `${key}=${value}`).join('&')}`;
  });

function applyCase(chars: readonly string[], upper: readonly boolean[]): string {
  let out = '';
  chars.forEach((ch, i) => {
    out += upper[i] === true ? ch.toUpperCase() : ch;
  });
  return out;
}

function hostCaseArb(host: string): fc.Arbitrary<string> {
  const chars = [...host];
  const length = chars.length;
  return fc
    .array(fc.boolean(), { minLength: length, maxLength: length })
    .map((upper) => applyCase(chars, upper));
}

function joinWithSlashes(segments: readonly string[], leading: readonly number[]): string {
  let out = '';
  segments.forEach((segment, i) => {
    out += `${'/'.repeat(leading[i] ?? 1)}${segment}`;
  });
  return out;
}

function slashedPathArb(segments: readonly string[]): fc.Arbitrary<string> {
  const length = segments.length;
  return fc
    .record({
      leading: fc.array(fc.integer({ min: 1, max: 3 }), { minLength: length, maxLength: length }),
      trailing: fc.integer({ min: 0, max: 2 }),
    })
    .map(({ leading, trailing }) => joinWithSlashes(segments, leading) + '/'.repeat(trailing));
}

/**
 * Variants of an absolute http or https URL that the classifier must treat as
 * the same page: another fragment, another query string, another letter case
 * of the host, and extra empty path segments or a trailing slash. Each
 * perturbation can be switched off. The scheme, the port and the non-empty
 * path segments are kept exactly; a user name and password are dropped.
 * Throws if `url` cannot be parsed by `URL`, which is a bug in the calling test.
 */
export function perturbUrl(url: string, which: Perturbations = {}): fc.Arbitrary<string> {
  const parsed = new URL(url);
  const { fragment = true, query = true, hostCase = true, slashes = true } = which;
  const segments = parsed.pathname.split('/').filter((segment) => segment !== '');
  const port = parsed.port === '' ? '' : `:${parsed.port}`;
  return fc
    .record({
      host: hostCase ? hostCaseArb(parsed.hostname) : fc.constant(parsed.hostname),
      path: slashes ? slashedPathArb(segments) : fc.constant(parsed.pathname),
      query: query ? queryArb : fc.constant(parsed.search),
      fragment: fragment ? fragmentArb : fc.constant(parsed.hash),
    })
    .map((p) => `${parsed.protocol}//${p.host}${port}${p.path}${p.query}${p.fragment}`);
}

/** A tracked URL together with the Site and Surface the requirements give it. */
export interface TrackedUrlCase {
  readonly url: string;
  readonly site: Site;
  readonly surface: Surface;
}

/** A path (with any query) and the Surface it must map to. */
interface PathCase {
  readonly path: string;
  readonly surface: Surface;
}

/**
 * Every fixed path keyword and reserved user name on any tracked site,
 * lower-case. Generated ids never equal one of these in any letter case, so an
 * id cannot change which rule applies.
 */
const KEYWORDS: ReadonlySet<string> = new Set([
  'about',
  'account',
  'accounts',
  'c',
  'channel',
  'chat',
  'compose',
  'create',
  'developer',
  'direct',
  'embed',
  'explore',
  'feed',
  'flow',
  'history',
  'home',
  'i',
  'legal',
  'library',
  'login',
  'logout',
  'messages',
  'notifications',
  'p',
  'playlist',
  'playlists',
  'privacy',
  'reel',
  'reels',
  'results',
  'search',
  'settings',
  'shorts',
  'signup',
  'status',
  'stories',
  'subscriptions',
  'tos',
  'user',
  'watch',
  'web',
  'you',
]);

/**
 * Words that are never an X user name (Requirement 6.8), lower-case. Written
 * out here instead of imported so that a mistake in the source is not copied.
 */
const X_RESERVED_NAMES: ReadonlySet<string> = new Set([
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

/** Words that are never an Instagram user name (Requirement 6.17), lower-case. */
const INSTAGRAM_RESERVED_NAMES: ReadonlySet<string> = new Set([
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

const X_NAME_CHARS: readonly string[] = [
  ...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_',
];

const IG_NAME_CHARS: readonly string[] = [...X_NAME_CHARS, '.'];

/** The tracked hosts of one Site. */
function hostsFor(site: Site): string[] {
  return TRACKED_HOST_LIST.filter((host) => TRACKED_HOSTS.get(host) === site);
}

/** A fixed keyword in any letter case (Requirement 3.5). */
function keywordArb(word: string): fc.Arbitrary<string> {
  return hostCaseArb(word);
}

/** One of several fixed keywords, in any letter case. */
function oneKeywordArb(...words: string[]): fc.Arbitrary<string> {
  return fc.constantFrom(...words).chain((word) => keywordArb(word));
}

/** Joins path segments with `/`, leaving out empty ones. */
function pathOf(...parts: fc.Arbitrary<string>[]): fc.Arbitrary<string> {
  return fc.tuple(...parts).map((values) => `/${values.filter((v) => v !== '').join('/')}`);
}

/** A path with or without a `?key=id` query. */
function withQuery(path: fc.Arbitrary<string>, key: string): fc.Arbitrary<string> {
  return fc
    .tuple(path, fc.option(idArb, { nil: null }))
    .map(([p, id]) => (id === null ? p : `${p}?${key}=${id}`));
}

function caseOf(surface: Surface, path: fc.Arbitrary<string>): fc.Arbitrary<PathCase> {
  return path.map((p) => ({ path: p, surface }));
}

function nameArb(
  chars: readonly string[],
  minLength: number,
  maxLength: number,
): fc.Arbitrary<string> {
  return fc.string({ unit: fc.constantFrom(...chars), minLength, maxLength });
}

/** An id or slug that is never a fixed keyword or reserved word in any case. */
const idArb: fc.Arbitrary<string> = fc
  .string({ unit: fc.constantFrom(...SAFE_CHARS), minLength: 1, maxLength: 11 })
  .filter((id) => !KEYWORDS.has(id.toLowerCase()));

const optionalIdArb: fc.Arbitrary<string> = fc.option(idArb, { nil: '' });

function isFreeXName(name: string): boolean {
  return !X_RESERVED_NAMES.has(name.toLowerCase());
}

/** `.` and `..` are dot segments that `URL` removes from the path, so they are never names. */
function isFreeIgName(name: string): boolean {
  if (name === '.' || name === '..') return false;
  return !INSTAGRAM_RESERVED_NAMES.has(name.toLowerCase());
}

/** A valid X user name that is not reserved in any letter case. */
const xNameArb: fc.Arbitrary<string> = nameArb(X_NAME_CHARS, 1, 15).filter(isFreeXName);

/** A valid Instagram user name that is not reserved and is not a dot segment. */
const igNameArb: fc.Arbitrary<string> = nameArb(IG_NAME_CHARS, 1, 30).filter(isFreeIgName);

/** A name with a character outside the class: `-` for both sites, also `.` on X. */
function invalidNameArb(chars: readonly string[], separators: string[]): fc.Arbitrary<string> {
  return fc
    .tuple(nameArb(chars, 1, 7), fc.constantFrom(...separators), nameArb(chars, 1, 7))
    .map(([a, separator, b]) => `${a}${separator}${b}`);
}

const rootArb: fc.Arbitrary<string> = fc.constantFrom('', '/');

const youTubeCaseArb: fc.Arbitrary<PathCase> = fc.oneof(
  caseOf('home', rootArb),
  caseOf('shorts', pathOf(keywordArb('shorts'), optionalIdArb)),
  caseOf('watch', withQuery(pathOf(keywordArb('watch')), 'v')),
  caseOf('search', withQuery(pathOf(keywordArb('results')), 'search_query')),
  caseOf('subscriptions', pathOf(keywordArb('feed'), keywordArb('subscriptions'))),
  caseOf('history', pathOf(keywordArb('feed'), keywordArb('history'))),
  caseOf('library', pathOf(keywordArb('feed'), oneKeywordArb('library', 'you', 'playlists'))),
  caseOf('playlist', withQuery(pathOf(keywordArb('playlist')), 'list')),
  caseOf('channel', pathOf(idArb.map((id) => `@${id}`), optionalIdArb)),
  caseOf('channel', pathOf(oneKeywordArb('channel', 'c', 'user'), idArb, optionalIdArb)),
  caseOf('other', pathOf(keywordArb('feed'), optionalIdArb)),
  caseOf('other', pathOf(keywordArb('feed'), keywordArb('trending'))),
  caseOf('other', pathOf(oneKeywordArb('channel', 'c', 'user'))),
  caseOf('other', pathOf(oneKeywordArb('live', 'hashtag'), idArb)),
);

const xCaseArb: fc.Arbitrary<PathCase> = fc.oneof(
  caseOf('home', rootArb),
  caseOf('home', pathOf(keywordArb('home'))),
  caseOf('explore', pathOf(keywordArb('explore'), optionalIdArb)),
  caseOf('search', withQuery(pathOf(keywordArb('search')), 'q')),
  caseOf('messages', pathOf(keywordArb('messages'), optionalIdArb)),
  caseOf('messages', pathOf(keywordArb('i'), keywordArb('chat'), optionalIdArb)),
  caseOf(
    'settings',
    pathOf(oneKeywordArb('settings', 'account', 'login', 'logout', 'signup'), optionalIdArb),
  ),
  caseOf('settings', pathOf(keywordArb('i'), keywordArb('flow'), optionalIdArb)),
  caseOf('compose', pathOf(keywordArb('compose'), optionalIdArb)),
  caseOf('post', pathOf(keywordArb('i'), keywordArb('web'), keywordArb('status'), idArb)),
  caseOf('post', pathOf(xNameArb, keywordArb('status'), idArb)),
  caseOf('profile', pathOf(xNameArb, fc.constantFrom('', 'media', 'likes', 'with_replies'))),
  caseOf('other', pathOf(oneKeywordArb('notifications', 'tos', 'privacy'))),
  caseOf('other', pathOf(keywordArb('i'), idArb)),
  caseOf('other', pathOf(keywordArb('home'), idArb)),
  caseOf('other', pathOf(nameArb(X_NAME_CHARS, 16, 25))),
  caseOf('other', pathOf(invalidNameArb(X_NAME_CHARS, ['-', '.']))),
);

const instagramCaseArb: fc.Arbitrary<PathCase> = fc.oneof(
  caseOf('home', rootArb),
  caseOf('search', pathOf(keywordArb('explore'), keywordArb('search'), optionalIdArb)),
  caseOf('explore', pathOf(keywordArb('explore'))),
  caseOf('explore', pathOf(keywordArb('explore'), idArb, optionalIdArb)),
  caseOf('reels', pathOf(oneKeywordArb('reels', 'reel'), optionalIdArb)),
  caseOf('reels', pathOf(igNameArb, keywordArb('reel'), idArb)),
  caseOf('post', pathOf(keywordArb('p'), idArb)),
  caseOf('post', pathOf(igNameArb, keywordArb('p'), idArb)),
  caseOf('messages', pathOf(keywordArb('direct'), optionalIdArb)),
  caseOf('settings', pathOf(keywordArb('accounts'), optionalIdArb)),
  caseOf('compose', pathOf(keywordArb('create'), optionalIdArb)),
  caseOf('profile', pathOf(igNameArb, fc.constantFrom('', 'tagged', 'saved'))),
  caseOf('other', pathOf(keywordArb('stories'), igNameArb)),
  caseOf('other', pathOf(oneKeywordArb('stories', 'about', 'legal', 'developer', 'web', 'p'))),
  caseOf('other', pathOf(nameArb(IG_NAME_CHARS, 31, 40))),
  caseOf('other', pathOf(invalidNameArb(IG_NAME_CHARS, ['-']))),
);

function siteUrlArb(site: Site, cases: fc.Arbitrary<PathCase>): fc.Arbitrary<TrackedUrlCase> {
  return fc
    .record({ scheme: schemeArb, host: fc.constantFrom(...hostsFor(site)), pathCase: cases })
    .map(({ scheme, host, pathCase }) => ({
      url: `${scheme}://${host}${pathCase.path}`,
      site,
      surface: pathCase.surface,
    }));
}

/**
 * A tracked http or https URL built from a surface template for a random Site
 * and host, with ids and user names filled in and fixed keywords in random
 * letter case, returned with the Site and the Surface Requirements 4 and 6
 * give it. Ids never equal a fixed keyword or reserved word, user names avoid
 * the reserved words in any letter case, and Instagram names are never a `.`
 * or `..` dot segment, so a generated value cannot change the expected Surface.
 */
export const trackedUrlArb: fc.Arbitrary<TrackedUrlCase> = fc.oneof(
  siteUrlArb('youtube', youTubeCaseArb),
  siteUrlArb('x', xCaseArb),
  siteUrlArb('instagram', instagramCaseArb),
);

/** A tracked URL from the surface templates with a fragment added. */
const trackedUrlWithFragmentArb: fc.Arbitrary<string> = fc
  .tuple(trackedUrlArb, fragmentTextArb)
  .map(([c, fragment]) => `${c.url}${fragment}`);

/**
 * One URL a content script might report: a tracked page from the surface templates
 * (sometimes with a fragment), an untracked URL, or a junk string.
 */
export const reportedUrlArb: fc.Arbitrary<string> = fc.oneof(
  { weight: 4, arbitrary: trackedUrlArb.map((c) => c.url) },
  { weight: 1, arbitrary: trackedUrlWithFragmentArb },
  { weight: 2, arbitrary: untrackedUrlArb },
  { weight: 2, arbitrary: junkStringArb },
);

/** A sequence of reported URLs, mixing tracked, untracked and junk strings. */
export const urlSequenceArb: fc.Arbitrary<string[]> = fc.array(reportedUrlArb, { maxLength: 8 });

/** Feeds a URL sequence through the Reducer from the initial Tab_State. */
export function foldUrls(urls: readonly string[], start: TabState = initialTabState): TabState {
  return urls.reduce((state, url) => reduceTab(state, url), start);
}

/** A Tab_State the Reducer can reach from the initial state by some URL sequence. */
export const reachableTabStateArb: fc.Arbitrary<TabState> = urlSequenceArb.map(foldUrls);
