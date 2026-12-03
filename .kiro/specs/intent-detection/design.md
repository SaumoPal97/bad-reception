# Design Document

## Overview

Intent detection is a set of pure TypeScript functions and types in `src/intent/`. Every function takes all its inputs as arguments and returns a new value. There is no clock, storage, DOM, `location` or Chrome API. The only platform type it touches is the standard `URL` class, which is available in Node, in content scripts, in the service worker and on the try-it page. The module exports a Classifier (current URL plus optional previous URL to a Classification), a Reducer (per-tab navigation state machine), and a mapping from the resulting Intent to the engine's `ViewingContext`.

The content scripts observe a stream of URLs on single-page apps and feed them to the Reducer; the service worker reads the Reducer's Classification to pick a drain or refill rate; the try-it page uses the Classifier directly to label its sample pages. All of them share one implementation.

Design decisions:

- **Everything flows from one parsed, normalised view of a URL.** A single internal step parses a string with the `URL` class, rejects anything that is not a tracked `http`/`https` page on a default port, and produces a small normalised record (Site, Path_Segments, query string). Case folding, fragment and query stripping, and empty-segment removal all happen there, so Requirement 3 holds structurally rather than rule by rule.
- **Surface is decided before Intent.** Surface depends only on the current URL. Intent depends on the Surface and, for watch and post pages, on the Previous_Surface. This split is why a watch page's Intent is a function of the Previous_Surface alone (Requirement 5.6) and why two previous URLs with the same Surface give the same result.
- **The Previous_Page is reduced to a single value, the Previous_Surface, early.** If the previous URL is absent, malformed, untracked or on a different Site, it collapses to `"none"`. Nothing downstream sees the previous URL itself, which makes the "same site, same tab" rule (Requirement 8) and determinism (Requirement 1.7) easy to state and to test.
- **Parse, do not throw.** Every entry point catches a failed `URL` parse and returns an untracked Classification (Classifier) or an untracked current page (Reducer). No input string can raise (Requirement 11).
- **The Reducer holds plain data.** Tab_State is strings, `null` and plain objects only, so a caller can structurally clone it into `chrome.storage.local`. The Reducer never mutates its input; it returns a new state.
- **Types come from the engine.** `ViewingContext` is imported as a type from `src/engine/`, never re-declared (Requirement 10.4).

## Architecture

```
src/
  intent/
    hosts.ts        TRACKED_HOSTS, Site, siteForHost (exact host -> Site | null)
    url.ts          ParsedUrl, parseUrl (URL -> normalised record | null), pageKey
    surface.ts      Surface, surfaceFor (ParsedUrl -> Surface) for YouTube and social
    classify.ts     Classification, classify, toViewingContext
    reducer.ts      TabState, initialTabState, reduceTab
    index.ts        named re-exports
  engine/
    sanitise.ts     ViewingContext (imported as a type only)
  content/shared/   unaffected
tests/
  intent/           mirrors src/intent; *.property.test.ts for properties
```

Dependency direction: `index.ts` depends on the others; `reducer.ts` depends on `classify.ts` and `url.ts`; `classify.ts` depends on `surface.ts`, `url.ts` and `hosts.ts`; `surface.ts` depends on `url.ts` and `hosts.ts`; `url.ts` depends on `hosts.ts`; `hosts.ts` depends on nothing. The only cross-directory import is the `ViewingContext` type from `src/engine/sanitise.ts`.

```mermaid
flowchart TD
  index --> reducer
  index --> classify
  reducer --> classify
  reducer --> url
  classify --> surface
  classify --> url
  classify --> hosts
  surface --> url
  surface --> hosts
  url --> hosts
  classify -. type only .-> engine[engine/sanitise ViewingContext]
```

## Components and Interfaces

### hosts.ts

```ts
export type Site = 'youtube' | 'x' | 'instagram';

export const TRACKED_HOSTS: ReadonlyMap<string, Site>; // lower-case host -> Site

export function siteForHost(host: string): Site | null; // lower-cases, exact match, else null
```

`siteForHost` lower-cases the host and looks it up in `TRACKED_HOSTS`. A host with a trailing dot, an extra subdomain, `music.youtube.com`, `youtube-nocookie.com` or `youtube.com.example.org` is absent from the map and returns `null` (Requirement 2.1, 2.3).

### url.ts

```ts
export interface ParsedUrl {
  readonly site: Site;
  readonly segments: readonly string[]; // lower-cased for comparison where fixed keywords are matched
  readonly rawSegments: readonly string[]; // original case, for user names
  readonly query: string; // the search string exactly as given, including leading '?' or ''
}

export function parseUrl(input: string): ParsedUrl | null;
export function pageKey(input: string): string | null;
```

`parseUrl` returns `null` when the string is empty, is not absolute, fails `URL` parsing, uses a scheme other than `http`/`https`, has an explicit non-default port, or has an untracked host. Otherwise it splits the path on `/`, drops empty segments, and keeps both a lower-cased copy (for fixed-keyword matching) and the original-case copy (for user-name matching, Requirement 6.8 and 6.17). User name and password in the URL are ignored because the host comes from `URL.hostname` (Requirement 2.6). The fragment is never read.

`pageKey` builds the Reducer's Page_Key from scheme, lower-case host, lower-cased Path_Segments joined by `/`, and the query string exactly as given, excluding the fragment (Requirement 9.1). It returns `null` for a string that cannot be parsed at all, which the Reducer treats as an untracked current page.

Note on the YouTube embed rule (Requirement 2.7): an embed is a tracked host, so `parseUrl` returns a record for it; `classify` maps a YouTube page whose first segment is `embed` to `untracked` before computing a surface.

### surface.ts

```ts
export type YouTubeSurface =
  | 'home' | 'shorts' | 'watch' | 'search' | 'subscriptions'
  | 'channel' | 'playlist' | 'history' | 'library' | 'other';

export type SocialSurface =
  | 'home' | 'explore' | 'search' | 'reels' | 'profile'
  | 'post' | 'messages' | 'settings' | 'compose' | 'other';

export type Surface = YouTubeSurface | SocialSurface;

export function surfaceFor(parsed: ParsedUrl): Surface;
```

`surfaceFor` dispatches on `parsed.site`. YouTube follows Requirement 4 in order (empty path to `home`, then the fixed first-segment and `feed/*` rules, then channel forms, then `other`). X and Instagram follow Requirement 6 in order, including the user-name forms with their reserved-word exclusions and character-class and length limits. The `embed` case is handled in `classify`, not here, so `surfaceFor` is only ever called for pages that have a surface.

### classify.ts

```ts
import type { ViewingContext } from '../engine/sanitise';

export interface Classification {
  readonly intent: 'passive' | 'intentional' | 'untracked';
  readonly mode: 'tv' | 'phone' | null;
  readonly site: Site | null;
  readonly surface: Surface | null;
}

export const UNTRACKED: Classification; // { intent: 'untracked', mode: null, site: null, surface: null }

export function classify(currentUrl: string, previousUrl?: string | null): Classification;
export function toViewingContext(intent: Classification['intent']): ViewingContext;
```

Algorithm:

1. `parsed = parseUrl(currentUrl)`. If `null`, return `UNTRACKED` (Requirement 2.3–2.5, 11.3).
2. If `parsed.site` is `youtube` and the first segment is `embed`, return `UNTRACKED` (Requirement 2.7).
3. `surface = surfaceFor(parsed)`; `mode = parsed.site === 'youtube' ? 'tv' : 'phone'`.
4. Compute `previousSurface`: parse `previousUrl`; if it is absent, `null`, unparseable, or its Site differs from `parsed.site`, use `"none"`; otherwise use `surfaceFor` of the previous parse. For a YouTube embed previous page, treat it as `"none"` (it is untracked as a page type). (Requirement 8.)
5. Pick Intent from Site, Surface and `previousSurface` per Requirements 5 and 7.
6. Return `{ intent, mode, site: parsed.site, surface }`.

`toViewingContext` maps `passive → passive`, `intentional → intentional`, `untracked → away` (Requirement 10).

Intent rules, consolidated:

- YouTube `shorts`, `home`: `passive`. YouTube `search`, `subscriptions`, `channel`, `playlist`, `history`, `library`, `other`: `intentional`.
- YouTube `watch`: `intentional` when `previousSurface` is `none` or one of the intentional YouTube surfaces; `passive` when `previousSurface` is `home`, `shorts` or `watch`.
- Social `home`, `explore`, `search`, `reels`, `profile`, `other`: `passive`. Social `messages`, `settings`, `compose`: `intentional`.
- Social `post`: `intentional` when `previousSurface` is `none`; `passive` when `previousSurface` is any surface of the same Site.

### reducer.ts

```ts
export interface TabState {
  readonly currentKey: string | null;
  readonly currentUrl: string | null;
  readonly classification: Classification;
}

export const initialTabState: TabState; // { currentKey: null, currentUrl: null, classification: UNTRACKED }

export function reduceTab(state: TabState, reportedUrl: string): TabState;
```

Algorithm:

1. `key = pageKey(reportedUrl)`.
2. If `state.currentKey !== null` and `key === state.currentKey`, return `state` unchanged (Requirement 9.4; the consecutive-duplicate guard).
3. Otherwise classify `reportedUrl` with `state.currentUrl` as the Previous_Page (which is `null` for a new Visit, Requirement 9.5), and return a new `TabState` with the reported URL and its key as current (Requirement 9.3, 9.7).
4. A `reportedUrl` that `pageKey` cannot produce a key for is recorded with `currentKey` equal to a sentinel distinct from any real key (the raw string prefixed so it can never collide with a valid key), `currentUrl` set to the reported string, and Classification `UNTRACKED`; `reduceTab` never throws (Requirement 9.9, 11.2).

`reduceTab` reads only `state` and `reportedUrl`, and returns a fresh object; it never mutates `state` (Requirement 9.7). Tab_State holds only strings, `null` and plain objects, so it is safe to persist (Requirement 9.8).

### index.ts

Named re-exports of `Site`, `Surface`, `Classification`, `UNTRACKED`, `classify`, `toViewingContext`, `TabState`, `initialTabState`, `reduceTab`, and `pageKey`.

## Data Models

| Name | Shape | Notes |
|---|---|---|
| Site | `'youtube' \| 'x' \| 'instagram'` | `null` outside a Classification means untracked |
| Surface | YouTube or social surface string | `null` only when untracked |
| Classification | `{ intent, mode, site, surface }` | Plain JSON; `UNTRACKED` is the frozen untracked value |
| ViewingContext | `'passive' \| 'intentional' \| 'away'` | Imported as a type from `src/engine/` |
| ParsedUrl | `{ site, segments, rawSegments, query }` | Internal; not exported from `index.ts` |
| TabState | `{ currentKey, currentUrl, classification }` | Plain JSON; serialisable for `chrome.storage.local` |
| Page_Key | `string` | scheme + lower host + lower segments + query, no fragment |

All exported types are plain JSON-compatible data so a content script can copy or persist them.

## Error Handling

| Input problem | Behaviour |
|---|---|
| Current URL empty, relative, or unparseable | Classifier returns `UNTRACKED` |
| Scheme not `http`/`https` | `UNTRACKED` |
| Explicit non-default port | `UNTRACKED` |
| Untracked host (lookalike, extra subdomain, trailing dot) | `UNTRACKED` |
| YouTube `embed` page | `UNTRACKED` |
| Previous URL absent, `null`, malformed, untracked, or different Site | Previous_Surface is `none` |
| Reported URL unparseable in the Reducer | Current page recorded with `UNTRACKED`; no throw |
| Any string input anywhere | No function throws |

No function in `src/intent/` throws for any string input.

## Testing Strategy

- Vitest in the Node environment (no DOM); fast-check for properties, at least 200 runs each (`numRuns: 200`).
- Each correctness property below is one test in a `*.property.test.ts` file under `tests/intent/`, titled with its property number and the requirement it validates. Tag format: **Feature: intent-detection, Property {number}: {property_text}**.
- Example-based tests cover the concrete URLs named in the requirements: `music.youtube.com`, `youtube-nocookie.com`, `youtube.com.example.org`, `notyoutube.com`, a trailing-dot host, `/feed/subscriptions`, `/feed/history`, `/feed/library`, `@handle`, `/channel/<id>`, `x.com` root, `/i/web/status/<id>`, `/i/flow/...`, `/i/chat`, Instagram `/reel/<id>`, `/p/<id>`, `/accounts`, and a 15-character vs 16-character X user name.
- Shared fast-check arbitraries live in `tests/intent/arbitraries.ts`: a tracked-URL arbitrary (picks a Site, a surface template and fills ids/handles), an untracked-host arbitrary (lookalikes, extra subdomains, trailing dots, other schemes, non-default ports), a "junk string" arbitrary for the no-throw properties, a query/fragment/case/trailing-slash perturbation combinator, and a URL-sequence arbitrary for the Reducer.
- A lint rule enforces Requirement 12 for `src/intent/**` (see ESLint section below).

### ESLint configuration

`eslint.config.js` gains a block for `src/intent/**/*.ts`, mirroring the existing `src/engine/**` block, so the lint step fails if an intent module reaches outside its sandbox (Requirement 12.6, 12.7):

```js
{
  files: ['src/intent/**/*.ts'],
  rules: {
    '@typescript-eslint/no-restricted-imports': [
      'error',
      {
        paths: [{ name: 'chrome', message: 'Intent detection must not use extension APIs.' }],
        patterns: [
          { group: ['**/background/**', '**/platform/**', '**/popup/**', '**/content/**', '**/demo/**'] },
          {
            group: ['**/engine', '**/engine/**'],
            allowTypeImports: true,
            message: 'Intent detection may import only types from the engine.',
          },
        ],
      },
    ],
    'no-restricted-globals': [
      'error',
      'chrome', 'window', 'document', 'location', 'navigator',
      'localStorage', 'sessionStorage', 'setTimeout', 'setInterval', 'performance',
    ],
    'no-restricted-properties': [
      'error',
      { object: 'Date', property: 'now', message: 'Intent detection must not read a clock.' },
      { object: 'performance', property: 'now', message: 'Intent detection must not read a clock.' },
    ],
  },
},
```

The standard `URL` class is a global constructor and is not restricted, so Requirement 12.7 is satisfied by leaving it off the `no-restricted-globals` list. Imports from `background`, `platform`, `popup`, `content` and `demo` are blocked. Imports from `src/engine/` are allowed only as type imports (`import type` or inline `type` specifiers): typescript-eslint's `no-restricted-imports` with `allowTypeImports: true` reports any value import from the engine, so Requirement 12.2 is enforced by lint. The base `no-restricted-imports` rule is not used in this block, because the typescript-eslint rule extends it and running both would duplicate reports.

## Correctness Properties

A property is a statement that must hold for all generated inputs. Unless stated otherwise, "any URL string" means an arbitrary string (including empty, relative, non-`http`, and random junk), and "tracked URL" means a URL whose host is in `TRACKED_HOSTS`, whose scheme is `http`/`https`, and whose port is the default. "Previous input" means an arbitrary string, `null`, or `undefined`.

### Property 1: Classification is total and never throws

For any current URL string and any previous input, `classify` returns a Classification whose `intent` is one of `passive`, `intentional` or `untracked`, and never throws. When `intent` is `untracked`, `mode`, `site` and `surface` are all `null`; when `intent` is not `untracked`, `mode` is `tv` or `phone`, `site` is non-null, and `surface` is a surface listed for that Site.

**Validates: Requirements 1.2, 1.5, 1.6, 11.1, 11.3, 11.4**

### Property 2: Classification is deterministic

For any current URL string and any previous input, calling `classify` twice with the same pair of inputs returns equal Classifications, and the result is computed from the inputs only.

**Validates: Requirements 1.7**

### Property 3: Mode names the Site exactly

For any current URL string and any previous input, `classify` returns `mode` `tv` if and only if the page is a tracked YouTube page (not an embed), `phone` if and only if it is a tracked x.com, twitter.com or instagram.com page, and `null` if and only if the Intent is `untracked`.

**Validates: Requirements 1.3, 1.4, 1.5, 2.7**

### Property 4: Untracked hosts, schemes and ports are untracked

For any generated untracked URL, including lookalikes (`youtube.com.example.org`, `notyoutube.com`, `music.youtube.com`, `youtube-nocookie.com`), extra subdomains, trailing-dot hosts, non-`http`/`https` schemes, and explicit non-default ports, and for any previous input, `classify` returns `UNTRACKED`. User name and password parts of an otherwise tracked URL do not make it untracked.

**Validates: Requirements 2.3, 2.4, 2.5, 2.6, 8.5, 11.3**

### Property 5: Normalisation does not change the result

For any tracked URL and any previous input, perturbing the current URL (and, independently, the previous URL) by changing the fragment, changing the query string, changing the letter case of the host, or adding a trailing slash or empty path segments, leaves the Classification unchanged.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

### Property 6: Shorts and home are passive whatever the previous page

For any YouTube URL whose Surface is `shorts` or `home`, and any previous input, the Intent is `passive`. The same holds for any social URL whose Surface is `home`, `explore`, `search`, `reels`, `profile` or `other`.

**Validates: Requirements 5.1, 7.1**

### Property 7: Fixed intentional surfaces do not depend on the previous page

For any YouTube URL whose Surface is `search`, `subscriptions`, `channel`, `playlist`, `history`, `library` or `other`, and any previous input, the Intent is `intentional`. For any social URL whose Surface is `messages`, `settings` or `compose`, and any previous input, the Intent is `intentional`.

**Validates: Requirements 5.2, 7.2**

### Property 8: A watch page depends only on the previous surface

For any YouTube watch URL and any two previous URLs that have the same Previous_Surface (including both counting as `none`), `classify` returns equal Classifications. The Intent is `intentional` when the Previous_Surface is `none` or one of the intentional YouTube surfaces, and `passive` when the Previous_Surface is `home`, `shorts` or `watch`.

**Validates: Requirements 5.3, 5.4, 5.5, 5.6**

### Property 9: A social post is intentional exactly when there is no counting previous page

For any social post URL, the Intent is `intentional` when the Previous_Surface is `none` (previous page absent, malformed, untracked, or on a different Site) and `passive` when the previous page is any surface of the same Site.

**Validates: Requirements 7.3, 7.4, 8.1, 8.2, 8.3, 8.4**

### Property 10: Surface mapping matches the tables

For any tracked YouTube URL, `surfaceFor` returns the surface required by Requirement 4 for its Path_Segments, and the result is always one of the ten YouTube surfaces. For any tracked x or Instagram URL, `surfaceFor` returns the surface required by Requirement 6, and the result is always one of the ten social surfaces. In particular an X user name is `profile` only within 1–15 characters of the allowed class and only when it is not a reserved word, and an Instagram user name is `profile` only within 1–30 characters of its allowed class and not a reserved word.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 6.13, 6.14, 6.15, 6.16, 6.17, 6.18**

### Property 11: Intent maps to the engine's viewing context

For any current URL string and any previous input, `toViewingContext(classify(...).intent)` is `passive` when the Intent is `passive`, `intentional` when the Intent is `intentional`, and `away` when the Intent is `untracked`.

**Validates: Requirements 10.1, 10.2, 10.3, 10.4**

### Property 12: The reducer agrees with the classifier on the last step

For any URL sequence of length 2 or more in which no two consecutive URLs have equal Page_Keys, feeding the sequence to `reduceTab` from `initialTabState` gives a final Classification equal to `classify` applied to the last URL with the second-to-last URL as the Previous_Page. For a single reported URL from the initial state, the Classification equals `classify` of that URL with no Previous_Page.

**Validates: Requirements 9.3, 9.5, 9.6**

### Property 13: The reducer ignores a repeated page key and never mutates its input

For any Tab_State the Reducer can produce and any reported URL whose Page_Key equals the current page's Page_Key, `reduceTab` returns a Tab_State equal to the one passed in. For any such state and any reported string, `reduceTab` does not mutate the input state (the input is deep-equal to a snapshot taken before the call) and returns a Tab_State whose fields are only strings, `null` and plain objects.

**Validates: Requirements 9.2, 9.4, 9.7, 9.8**

### Property 14: The reducer never throws

For any reported string, including empty and malformed URLs, and any Tab_State the Reducer produced, `reduceTab` returns a Tab_State without throwing, and a malformed or empty reported URL yields a current page with Intent `untracked`.

**Validates: Requirements 9.9, 11.2**

### Property 15: Page keys ignore the fragment and fold host case

For any two tracked URLs that differ only in their fragment, or only in the letter case of their host, `pageKey` returns equal keys. For any two tracked URLs that differ in their query string, `pageKey` returns different keys (the query is part of the key), while `classify` returns the same Classification.

**Validates: Requirements 9.1, 3.1, 3.2, 3.3**
