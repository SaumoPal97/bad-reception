import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../src/engine/config';
import type { ViewingContext } from '../../src/engine/sanitise';
import { advanceSignal } from '../../src/engine/signal';
import {
  UNTRACKED,
  classify,
  toViewingContext,
  type Intent,
  type Mode,
} from '../../src/intent/classify';
import type { Site } from '../../src/intent/hosts';
import type { Surface } from '../../src/intent/surface';
import {
  PROPERTY_RUNS,
  junkStringArb,
  perturbUrl,
  previousInputArb,
  trackedHostArb,
  trackedUrlArb,
  untrackedUrlArb,
  type Perturbations,
  type TrackedUrlCase,
} from './arbitraries';

/** The three Intents from the Glossary, written out independently. */
const INTENTS: ReadonlySet<string> = new Set(['passive', 'intentional', 'untracked']);

/** The three Sites, written out independently. */
const SITES: ReadonlySet<string> = new Set(['youtube', 'x', 'instagram']);

/** The ten YouTube surfaces from the Glossary, written out independently. */
const YOUTUBE_SURFACES: ReadonlySet<Surface> = new Set<Surface>([
  'home',
  'shorts',
  'watch',
  'search',
  'subscriptions',
  'channel',
  'playlist',
  'history',
  'library',
  'other',
]);

/** The ten social surfaces from the Glossary, written out independently. */
const SOCIAL_SURFACES: ReadonlySet<Surface> = new Set<Surface>([
  'home',
  'explore',
  'search',
  'reels',
  'profile',
  'post',
  'messages',
  'settings',
  'compose',
  'other',
]);

function surfacesFor(site: Site): ReadonlySet<Surface> {
  return site === 'youtube' ? YOUTUBE_SURFACES : SOCIAL_SURFACES;
}

/** Any current URL: junk strings, untracked URLs and tracked URLs. */
const currentUrlArb: fc.Arbitrary<string> = fc.oneof(
  junkStringArb,
  untrackedUrlArb,
  trackedUrlArb.map(({ url }) => url),
);

/** The YouTube Tracked_Hosts, written out independently. */
const YOUTUBE_HOSTS: readonly string[] = ['youtube.com', 'www.youtube.com', 'm.youtube.com'];

const EMBED_ID_CHARS: readonly string[] = [...'abcxyzABCXYZ0189_-'];

/** `word` with each letter independently in upper or lower case. */
function anyCaseArb(word: string): fc.Arbitrary<string> {
  const chars = [...word];
  return fc
    .array(fc.boolean(), { minLength: chars.length, maxLength: chars.length })
    .map((upper) => chars.map((ch, i) => (upper[i] === true ? ch.toUpperCase() : ch)).join(''));
}

/**
 * A YouTube embed URL: a YouTube Tracked_Host in any letter case, a first Path_Segment of
 * `embed` in any letter case, an optional id, an optional trailing slash and query.
 */
const embedUrlArb: fc.Arbitrary<string> = fc
  .record({
    scheme: fc.constantFrom('http', 'https'),
    host: fc.constantFrom(...YOUTUBE_HOSTS).chain(anyCaseArb),
    keyword: anyCaseArb('embed'),
    id: fc.string({ unit: fc.constantFrom(...EMBED_ID_CHARS), maxLength: 11 }),
    trailing: fc.constantFrom('', '/'),
    query: fc.constantFrom('', '?autoplay=1', '?start=30&list=abc'),
  })
  .map(({ scheme, host, keyword, id, trailing, query }) => {
    const idPart = id === '' ? '' : `/${id}`;
    return `${scheme}://${host}/${keyword}${idPart}${trailing}${query}`;
  });

/** The Mode a URL must get, or `unknown` for junk strings with no fixed expectation. */
type ExpectedMode = Mode | null | 'unknown';

interface ModeCase {
  readonly url: string;
  readonly expected: ExpectedMode;
}

function trackedModeCase({ url, site }: TrackedUrlCase): ModeCase {
  return { url, expected: site === 'youtube' ? 'tv' : 'phone' };
}

/** Current URLs labelled with the Mode the requirements give them. */
const modeCaseArb: fc.Arbitrary<ModeCase> = fc.oneof(
  trackedUrlArb.map(trackedModeCase),
  embedUrlArb.map((url): ModeCase => ({ url, expected: null })),
  untrackedUrlArb.map((url): ModeCase => ({ url, expected: null })),
  junkStringArb.map((url): ModeCase => ({ url, expected: 'unknown' })),
);

/** A freshly built string equal to `value`, code unit by code unit. */
function copyString(value: string): string {
  return value.split('').join('');
}

/** The eleven Tracked_Hosts from Requirement 2.1, written out independently. */
const TRACKED_HOST_NAMES: ReadonlySet<string> = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'x.com',
  'www.x.com',
  'mobile.x.com',
  'twitter.com',
  'www.twitter.com',
  'mobile.twitter.com',
  'instagram.com',
  'www.instagram.com',
]);

const LOOKALIKE_LABEL_CHARS: readonly string[] = [...'abcdefghijklmnopqrstuvwxyz0123456789'];

/** One host label of letters and digits. */
const lookalikeLabelArb: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom(...LOOKALIKE_LABEL_CHARS),
  minLength: 1,
  maxLength: 8,
});

/** A top-level label that is never all digits, so the host never parses as IPv4. */
const topLabelArb: fc.Arbitrary<string> = fc.constantFrom('org', 'net', 'test', 'example', 'io');

/**
 * A host built from a Tracked_Host that is not itself a Tracked_Host: the tracked host
 * followed by more labels (`youtube.com.example.org`), a prefix glued on
 * (`notyoutube.com`, `my-x.com`) or an extra subdomain (`music.youtube.com`).
 */
const generatedLookalikeHostArb: fc.Arbitrary<string> = fc
  .record({
    host: trackedHostArb,
    label: lookalikeLabelArb,
    top: topLabelArb,
    kind: fc.constantFrom('suffix', 'prefix', 'hyphen-prefix', 'subdomain'),
  })
  .map(({ host, label, top, kind }) => {
    switch (kind) {
      case 'suffix':
        return `${host}.${label}.${top}`;
      case 'prefix':
        return `${label}${host}`;
      case 'hyphen-prefix':
        return `${label}-${host}`;
      default:
        return `${label}.${host}`;
    }
  })
  .filter((host) => !TRACKED_HOST_NAMES.has(host));

const lookalikePathArb: fc.Arbitrary<string> = fc.constantFrom(
  '',
  '/',
  '/watch?v=abc',
  '/shorts/abc',
  '/home',
  '/jack/status/1',
  '/p/abc/',
);

/** An http or https URL on a generated lookalike host. */
const generatedLookalikeUrlArb: fc.Arbitrary<string> = fc
  .record({
    scheme: fc.constantFrom('http', 'https'),
    host: generatedLookalikeHostArb,
    path: lookalikePathArb,
  })
  .map(({ scheme, host, path }) => `${scheme}://${host}${path}`);

/**
 * A URL whose user name is a Tracked_Host but whose real host is untracked, such as
 * `https://youtube.com@example.org/watch`. The host decides, not the credentials.
 */
const trackedUserNameUrlArb: fc.Arbitrary<string> = fc
  .record({
    scheme: fc.constantFrom('http', 'https'),
    user: trackedHostArb,
    label: lookalikeLabelArb,
    top: topLabelArb,
    path: lookalikePathArb,
  })
  .map(({ scheme, user, label, top, path }) => `${scheme}://${user}@${label}.${top}${path}`);

/** Any URL that must be untracked, from the shared and the local generators. */
const anyUntrackedUrlArb: fc.Arbitrary<string> = fc.oneof(
  untrackedUrlArb,
  generatedLookalikeUrlArb,
  trackedUserNameUrlArb,
);

const CREDENTIAL_CHARS: readonly string[] = [...'abcXYZ019_'];

const credentialTextArb: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom(...CREDENTIAL_CHARS),
  maxLength: 8,
});

/** A `user` or `user:pass` credential part, without the trailing `@`. */
const credentialsArb: fc.Arbitrary<string> = fc
  .record({
    user: credentialTextArb.filter((user) => user !== ''),
    pass: fc.option(credentialTextArb, { nil: null }),
  })
  .map(({ user, pass }) => (pass === null ? user : `${user}:${pass}`));

/** `url` with `credentials@` written after the scheme's `://`. */
function withCredentials(url: string, credentials: string): string {
  return url.replace('://', `://${credentials}@`);
}

/**
 * Which perturbations to apply. Any subset, so each kind is also tried on its own
 * (Requirements 3.1 to 3.4 each speak of URLs that differ only in one part).
 */
const perturbationsArb: fc.Arbitrary<Perturbations> = fc.record({
  fragment: fc.boolean(),
  query: fc.boolean(),
  hostCase: fc.boolean(),
  slashes: fc.boolean(),
});

/** A tracked URL from the surface templates and a perturbed variant of it. */
const perturbedTrackedArb: fc.Arbitrary<readonly [string, string]> = fc
  .tuple(trackedUrlArb, perturbationsArb)
  .chain(([{ url }, which]) =>
    perturbUrl(url, which).map((variant): readonly [string, string] => [url, variant]),
  );

type PreviousInput = string | null | undefined;

/** A previous input paired with itself, for inputs that are not perturbed. */
function unchanged(previous: PreviousInput): readonly [PreviousInput, PreviousInput] {
  return [previous, previous];
}

/**
 * A previous input and the variant to compare it with. A tracked previous URL is
 * perturbed (Requirement 3.6); any other previous input is kept as it is, since
 * `perturbUrl` only applies to absolute http or https URLs.
 */
const previousPairArb: fc.Arbitrary<readonly [PreviousInput, PreviousInput]> = fc.oneof(
  previousInputArb.map(unchanged),
  perturbedTrackedArb,
);

/** YouTube surfaces that are passive whatever the previous page (Requirement 5.1). */
const YOUTUBE_PASSIVE_SURFACES: ReadonlySet<Surface> = new Set<Surface>(['home', 'shorts']);

/** Social surfaces that are passive whatever the previous page (Requirement 7.1). */
const SOCIAL_PASSIVE_SURFACES: ReadonlySet<Surface> = new Set<Surface>([
  'home',
  'explore',
  'search',
  'reels',
  'profile',
  'other',
]);

function isAlwaysPassive({ site, surface }: TrackedUrlCase): boolean {
  const passive = site === 'youtube' ? YOUTUBE_PASSIVE_SURFACES : SOCIAL_PASSIVE_SURFACES;
  return passive.has(surface);
}

/** A tracked URL whose Surface is passive whatever the previous page. */
const alwaysPassiveUrlArb: fc.Arbitrary<TrackedUrlCase> = trackedUrlArb.filter(isAlwaysPassive);

/** Any previous input, with tracked pages from every Site and surface over-represented. */
const anyPreviousArb: fc.Arbitrary<PreviousInput> = fc.oneof(
  previousInputArb,
  trackedUrlArb.map(({ url }) => url),
);

/** YouTube surfaces that are intentional whatever the previous page (Requirement 5.2). */
const YOUTUBE_INTENTIONAL_SURFACES: ReadonlySet<Surface> = new Set<Surface>([
  'search',
  'subscriptions',
  'channel',
  'playlist',
  'history',
  'library',
  'other',
]);

/** Social surfaces that are intentional whatever the previous page (Requirement 7.2). */
const SOCIAL_INTENTIONAL_SURFACES: ReadonlySet<Surface> = new Set<Surface>([
  'messages',
  'settings',
  'compose',
]);

function isAlwaysIntentional({ site, surface }: TrackedUrlCase): boolean {
  const intentional =
    site === 'youtube' ? YOUTUBE_INTENTIONAL_SURFACES : SOCIAL_INTENTIONAL_SURFACES;
  return intentional.has(surface);
}

/** A tracked URL whose Surface is intentional whatever the previous page. */
const alwaysIntentionalUrlArb: fc.Arbitrary<TrackedUrlCase> =
  trackedUrlArb.filter(isAlwaysIntentional);

const watchIdArb: fc.Arbitrary<string> = fc.string({
  unit: fc.constantFrom(...EMBED_ID_CHARS),
  minLength: 1,
  maxLength: 11,
});

/**
 * A YouTube watch URL: a YouTube Tracked_Host in any letter case, a first Path_Segment of
 * `watch` in any letter case, an optional trailing slash and an optional `v` query.
 */
const watchUrlArb: fc.Arbitrary<string> = fc
  .record({
    scheme: fc.constantFrom('http', 'https'),
    host: fc.constantFrom(...YOUTUBE_HOSTS).chain(anyCaseArb),
    keyword: anyCaseArb('watch'),
    trailing: fc.constantFrom('', '/'),
    id: fc.option(watchIdArb, { nil: null }),
  })
  .map(({ scheme, host, keyword, trailing, id }) => {
    const query = id === null ? '' : `?v=${id}`;
    return `${scheme}://${host}/${keyword}${trailing}${query}`;
  });

/** The Previous_Surface a previous input must reduce to, worked out by the test. */
type ExpectedPreviousSurface = Surface | 'none';

/** Two previous inputs that must reduce to the same Previous_Surface. */
interface PreviousPair {
  readonly first: PreviousInput;
  readonly second: PreviousInput;
  readonly previousSurface: ExpectedPreviousSurface;
}

/** A tracked YouTube page from the surface templates, labelled with its Surface. */
const youTubeCaseArb: fc.Arbitrary<TrackedUrlCase> = trackedUrlArb.filter(
  ({ site }) => site === 'youtube',
);

/** The groups of `cases` that share a Surface and have at least two members. */
function sharedSurfaceGroups(cases: readonly TrackedUrlCase[]): (readonly TrackedUrlCase[])[] {
  const groups = new Map<Surface, TrackedUrlCase[]>();
  for (const c of cases) {
    const group = groups.get(c.surface);
    if (group === undefined) groups.set(c.surface, [c]);
    else group.push(c);
  }
  return [...groups.values()].filter((group) => group.length >= 2);
}

/** Two cases that share a Surface, as a pair labelled with that Surface. */
function toPreviousPair(picked: readonly TrackedUrlCase[]): PreviousPair {
  const [a, b] = picked;
  if (a === undefined || b === undefined) throw new Error('Test bug: fewer than two cases');
  return { first: a.url, second: b.url, previousSurface: a.surface };
}

/** Two different members of a group, as a pair labelled with their shared Surface. */
function pairFromGroup(group: readonly TrackedUrlCase[]): fc.Arbitrary<PreviousPair> {
  const picked = fc.shuffledSubarray([...group], { minLength: 2, maxLength: 2 });
  return picked.map(toPreviousPair);
}

/** One more YouTube case than there are YouTube surfaces. */
const YOUTUBE_CASE_COUNT = YOUTUBE_SURFACES.size + 1;

/**
 * Two different YouTube URLs with the same labelled Surface. Eleven YouTube cases over ten
 * surfaces always contain a shared Surface (pigeonhole), so no draw is rejected.
 */
const sameYouTubeSurfacePairArb: fc.Arbitrary<PreviousPair> = fc
  .array(youTubeCaseArb, { minLength: YOUTUBE_CASE_COUNT, maxLength: YOUTUBE_CASE_COUNT })
  .chain((cases) => fc.constantFrom(...sharedSurfaceGroups(cases)))
  .chain(pairFromGroup);

/**
 * Junk strings that cannot name a YouTube host, so they are never a counting YouTube
 * previous page. Tabs and newlines are dropped first because `URL` ignores them.
 */
const junkWithoutYouTubeArb: fc.Arbitrary<string> = junkStringArb.filter(
  (value) => !/youtube\.com/i.test(value.replace(/[\t\n\r]/g, '')),
);

/**
 * A previous input that must count as no previous page for a YouTube page: absent,
 * `null`, malformed, untracked, a YouTube embed, or a tracked page on another Site.
 */
const noneInputArb: fc.Arbitrary<PreviousInput> = fc.oneof(
  fc.constant(null),
  fc.constant(undefined),
  junkWithoutYouTubeArb,
  untrackedUrlArb,
  embedUrlArb,
  trackedUrlArb.filter(({ site }) => site !== 'youtube').map(({ url }) => url),
);

/** Two previous inputs that both count as no previous page. */
const nonePairArb: fc.Arbitrary<PreviousPair> = fc
  .tuple(noneInputArb, noneInputArb)
  .map(([first, second]): PreviousPair => ({ first, second, previousSurface: 'none' }));

/** Two previous inputs for a watch page with the same Previous_Surface. */
const watchPreviousPairArb: fc.Arbitrary<PreviousPair> = fc.oneof(
  sameYouTubeSurfacePairArb,
  nonePairArb,
);

/** Previous_Surfaces that make a watch page passive (Requirement 5.4). */
const WATCH_PASSIVE_PREVIOUS: ReadonlySet<string> = new Set(['home', 'shorts', 'watch']);

/** An X or Instagram post page from the surface templates, labelled with its Site. */
const socialPostCaseArb: fc.Arbitrary<TrackedUrlCase> = trackedUrlArb.filter(
  ({ site, surface }) => site !== 'youtube' && surface === 'post',
);

/**
 * A previous input labelled with the Site whose pages it counts for, or `null` when it
 * counts as no previous page for every Site (absent, malformed, untracked or an embed).
 */
interface SitedPrevious {
  readonly previous: PreviousInput;
  readonly site: Site | null;
}

function countsForNoSite(previous: PreviousInput): SitedPrevious {
  return { previous, site: null };
}

function sitedTracked({ url, site }: TrackedUrlCase): SitedPrevious {
  return { previous: url, site };
}

/** Any domain name of a Tracked_Host, so junk strings that might name one are dropped. */
const TRACKED_DOMAIN_PATTERN = /(?:youtube|x|twitter|instagram)\.com/i;

/**
 * Junk strings that cannot name any Tracked_Host, so they never count as a previous page.
 * Tabs and newlines are dropped first because `URL` ignores them.
 */
const junkWithoutTrackedHostArb: fc.Arbitrary<string> = junkStringArb.filter(
  (value) => !TRACKED_DOMAIN_PATTERN.test(value.replace(/[\t\n\r]/g, '')),
);

/**
 * Any previous input labelled with the Site it counts for. Tracked pages from the surface
 * templates are labelled with their own Site, so a twitter.com page is labelled `x`.
 */
const sitedPreviousArb: fc.Arbitrary<SitedPrevious> = fc.oneof(
  fc.constantFrom<PreviousInput>(null, undefined).map(countsForNoSite),
  junkWithoutTrackedHostArb.map(countsForNoSite),
  anyUntrackedUrlArb.map(countsForNoSite),
  embedUrlArb.map(countsForNoSite),
  trackedUrlArb.map(sitedTracked),
);

/** A tracked page from the surface templates on `site`, any surface including a post. */
function sameSitePreviousArb(site: Site): fc.Arbitrary<SitedPrevious> {
  return trackedUrlArb.filter((c) => c.site === site).map(sitedTracked);
}

/** A social post page and a labelled previous input. */
interface PostCase {
  readonly post: TrackedUrlCase;
  readonly previous: SitedPrevious;
}

/** `post` with a previous input, a tracked page on the post's Site in about half the runs. */
function withPreviousArb(post: TrackedUrlCase): fc.Arbitrary<PostCase> {
  const previousArb = fc.oneof(sitedPreviousArb, sameSitePreviousArb(post.site));
  return previousArb.map((previous) => ({ post, previous }));
}

const postCaseArb: fc.Arbitrary<PostCase> = socialPostCaseArb.chain(withPreviousArb);

/** The Viewing_Context for each Intent (Requirements 10.1 to 10.3), written out independently. */
const EXPECTED_CONTEXT: Readonly<Record<Intent, ViewingContext>> = {
  passive: 'passive',
  intentional: 'intentional',
  untracked: 'away',
};

/** The three engine Viewing_Contexts, written out independently. */
const VIEWING_CONTEXTS: ReadonlySet<string> = new Set(['passive', 'intentional', 'away']);

const intentArb: fc.Arbitrary<Intent> = fc.constantFrom<Intent>(
  'passive',
  'intentional',
  'untracked',
);

/** A signal in range and up to one hour of elapsed time, for one engine step. */
const engineStepArb = fc.record({
  signal: fc.double({ min: 0, max: 100, noNaN: true }),
  elapsedMs: fc.nat({ max: 3_600_000 }),
  demoMode: fc.boolean(),
});

/** Runs one engine step in `context` and checks the engine accepts it (Requirement 10.4). */
function expectEngineAccepts(
  context: ViewingContext,
  step: { readonly signal: number; readonly elapsedMs: number; readonly demoMode: boolean },
): void {
  const next = advanceSignal({ ...step, context }, DEFAULT_CONFIG);
  expect(Number.isFinite(next)).toBe(true);
  expect(next).toBeGreaterThanOrEqual(0);
  expect(next).toBeLessThanOrEqual(100);
}

describe('intent-detection classifier properties', () => {
  // Feature: intent-detection, Property 1: Classification is total and never throws
  // Validates: Requirements 1.2, 1.5, 1.6, 11.1, 11.3, 11.4
  it('Property 1: classification is total and never throws', () => {
    fc.assert(
      fc.property(currentUrlArb, previousInputArb, (currentUrl, previousUrl) => {
        const result = classify(currentUrl, previousUrl);
        expect(INTENTS.has(result.intent)).toBe(true);
        if (result.intent === 'untracked') {
          expect(result.mode).toBeNull();
          expect(result.site).toBeNull();
          expect(result.surface).toBeNull();
          return;
        }
        expect(SITES.has(result.site)).toBe(true);
        expect(result.mode).toBe(result.site === 'youtube' ? 'tv' : 'phone');
        expect(surfacesFor(result.site).has(result.surface)).toBe(true);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: intent-detection, Property 2: Classification is deterministic
  // Validates: Requirements 1.7
  it('Property 2: classification is deterministic', () => {
    fc.assert(
      fc.property(currentUrlArb, previousInputArb, (currentUrl, previousUrl) => {
        const first = classify(currentUrl, previousUrl);
        const again = classify(currentUrl, previousUrl);
        const previousCopy =
          typeof previousUrl === 'string' ? copyString(previousUrl) : previousUrl;
        const fromCopies = classify(copyString(currentUrl), previousCopy);
        expect(again).toEqual(first);
        expect(fromCopies).toEqual(first);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: intent-detection, Property 3: Mode names the Site exactly
  // Validates: Requirements 1.3, 1.4, 1.5, 2.7
  it('Property 3: mode names the Site exactly', () => {
    fc.assert(
      fc.property(modeCaseArb, previousInputArb, ({ url, expected }, previousUrl) => {
        const result = classify(url, previousUrl);
        if (expected !== 'unknown') expect(result.mode).toBe(expected);
        expect(result.mode === 'tv').toBe(result.site === 'youtube');
        expect(result.mode === 'phone').toBe(result.site === 'x' || result.site === 'instagram');
        expect(result.mode === null).toBe(result.intent === 'untracked');
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: intent-detection, Property 4: Untracked hosts, schemes and ports are untracked
  // Validates: Requirements 2.3, 2.4, 2.5, 2.6, 8.5, 11.3
  it('Property 4: untracked hosts, schemes and ports are untracked', () => {
    // Any untracked current URL is UNTRACKED whatever the previous input (2.3-2.5, 8.5).
    fc.assert(
      fc.property(anyUntrackedUrlArb, previousInputArb, (currentUrl, previousUrl) => {
        expect(classify(currentUrl, previousUrl)).toEqual(UNTRACKED);
      }),
      { numRuns: PROPERTY_RUNS },
    );
    // An untracked previous page counts as no previous page (Glossary, Requirement 8.2).
    fc.assert(
      fc.property(trackedUrlArb, anyUntrackedUrlArb, ({ url }, previousUrl) => {
        const withoutPrevious = classify(url, null);
        expect(classify(url, previousUrl)).toEqual(withoutPrevious);
        expect(classify(url, undefined)).toEqual(withoutPrevious);
      }),
      { numRuns: PROPERTY_RUNS },
    );
    // Credentials on an otherwise tracked URL do not make it untracked (2.6).
    fc.assert(
      fc.property(
        trackedUrlArb,
        credentialsArb,
        previousInputArb,
        ({ url }, credentials, previousUrl) => {
          const result = classify(withCredentials(url, credentials), previousUrl);
          expect(result.intent).not.toBe('untracked');
          expect(result).toEqual(classify(url, previousUrl));
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: intent-detection, Property 5: Normalisation does not change the result
  // Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
  it('Property 5: normalisation does not change the result', () => {
    // trackedUrlArb writes fixed keywords in random letter case, so the surfaces it
    // expects (checked in Property 10) already cover keyword case (3.5).
    fc.assert(
      fc.property(
        perturbedTrackedArb,
        previousPairArb,
        ([current, currentVariant], [previous, previousVariant]) => {
          const expected = classify(current, previous);
          expect(classify(currentVariant, previous)).toEqual(expected);
          expect(classify(current, previousVariant)).toEqual(expected);
          expect(classify(currentVariant, previousVariant)).toEqual(expected);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: intent-detection, Property 6: Shorts and home are passive whatever the previous page
  // Validates: Requirements 5.1, 7.1
  it('Property 6: shorts and home are passive whatever the previous page', () => {
    fc.assert(
      fc.property(alwaysPassiveUrlArb, anyPreviousArb, ({ url, site, surface }, previousUrl) => {
        const result = classify(url, previousUrl);
        expect(result.intent).toBe('passive');
        expect(result.site).toBe(site);
        expect(result.surface).toBe(surface);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: intent-detection, Property 7: Fixed intentional surfaces do not depend on the previous page
  // Validates: Requirements 5.2, 7.2
  it('Property 7: fixed intentional surfaces do not depend on the previous page', () => {
    fc.assert(
      fc.property(
        alwaysIntentionalUrlArb,
        anyPreviousArb,
        ({ url, site, surface }, previousUrl) => {
          const result = classify(url, previousUrl);
          expect(result.intent).toBe('intentional');
          expect(result.site).toBe(site);
          expect(result.surface).toBe(surface);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: intent-detection, Property 8: A watch page depends only on the previous surface
  // Validates: Requirements 5.3, 5.4, 5.5, 5.6
  it('Property 8: a watch page depends only on the previous surface', () => {
    fc.assert(
      fc.property(watchUrlArb, watchPreviousPairArb, (url, { first, second, previousSurface }) => {
        const result = classify(url, first);
        expect(classify(url, second)).toEqual(result);
        const intent = WATCH_PASSIVE_PREVIOUS.has(previousSurface) ? 'passive' : 'intentional';
        expect(result).toEqual({ intent, mode: 'tv', site: 'youtube', surface: 'watch' });
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: intent-detection, Property 9: A social post is intentional exactly when there is no counting previous page
  // Validates: Requirements 7.3, 7.4, 8.1, 8.2, 8.3, 8.4
  it('Property 9: a social post is intentional exactly when no previous page counts', () => {
    fc.assert(
      fc.property(postCaseArb, ({ post, previous }) => {
        // The previous page counts only when it is a tracked page on the post's own Site.
        const counts = previous.site === post.site;
        const intent = counts ? 'passive' : 'intentional';
        const expected = { intent, mode: 'phone', site: post.site, surface: 'post' };
        expect(classify(post.url, previous.previous)).toEqual(expected);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: intent-detection, Property 11: Intent maps to the engine's viewing context
  // Validates: Requirements 10.1, 10.2, 10.3, 10.4
  it("Property 11: intent maps to the engine's viewing context", () => {
    // Each Intent on its own maps as Requirements 10.1 to 10.3 say.
    fc.assert(
      fc.property(intentArb, engineStepArb, (intent, step) => {
        const context = toViewingContext(intent);
        expect(context).toBe(EXPECTED_CONTEXT[intent]);
        expectEngineAccepts(context, step);
      }),
      { numRuns: PROPERTY_RUNS },
    );
    // The Intent of any Classification maps the same way, to a context the engine accepts.
    fc.assert(
      fc.property(
        currentUrlArb,
        previousInputArb,
        engineStepArb,
        (currentUrl, previousUrl, step) => {
          const { intent } = classify(currentUrl, previousUrl);
          const context = toViewingContext(intent);
          expect(VIEWING_CONTEXTS.has(context)).toBe(true);
          expect(context).toBe(EXPECTED_CONTEXT[intent]);
          expectEngineAccepts(context, step);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
