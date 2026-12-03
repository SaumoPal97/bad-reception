# Implementation Plan

## Overview

Build `src/intent/` in the design's dependency order: lint guard first, then `hosts.ts`, `url.ts`, `surface.ts`, `classify.ts`, `reducer.ts` and `index.ts`. Each property test follows the code it tests.

## Tasks

- [ ] 1. Extend the ESLint config for `src/intent/`
  - Add a block for `src/intent/**/*.ts` to `eslint.config.js`, after the existing `src/engine/**` block.
  - Use `@typescript-eslint/no-restricted-imports` (not the base `no-restricted-imports`) so that one rule covers every import restriction:
    - `paths`: `chrome`, with the message "Intent detection must not use extension APIs."
    - `patterns`: a `group` of `**/background/**`, `**/platform/**`, `**/popup/**`, `**/content/**` and `**/demo/**`.
    - `patterns`: a second `group` of `**/engine` and `**/engine/**` with `allowTypeImports: true` and the message "Intent detection may import only types from the engine." This enforces Requirement 12.2 by lint. The design says this cannot be enforced; the typescript-eslint rule option makes it possible, so this task deviates from the design on that point.
  - Add `no-restricted-globals` for `chrome`, `window`, `document`, `location`, `navigator`, `localStorage`, `sessionStorage`, `setTimeout`, `setInterval` and `performance`. Do not list `URL`.
  - Add `no-restricted-properties` for `Date.now` and `performance.now`, with the message "Intent detection must not read a clock."
  - Do not change the `src/engine/**` block or any other block.
  - _Requirements: 12.2, 12.6, 12.7_

- [ ] 2. Implement tracked hosts
  - Create `src/intent/hosts.ts` with `Site`, `TRACKED_HOSTS` (the exact eleven hosts from Requirement 2.1) and `siteForHost`, which lower-cases the host and does an exact lookup. No imports.
  - Doc comment on `siteForHost` stating its invariants (exact match only, case-insensitive, `null` for anything else).
  - Add example tests in `tests/intent/hosts.test.ts`: each of the eleven hosts maps to its Site; mixed-case `WWW.YouTube.COM` maps to `youtube`; `music.youtube.com`, `youtube-nocookie.com`, `youtube.com.example.org`, `notyoutube.com`, `youtube.com.` and `api.x.com` map to `null`.
  - _Requirements: 2.1, 2.2, 2.3, 12.4, 12.5_

- [ ] 3. Implement URL parsing and page keys
  - Create `src/intent/url.ts` with `ParsedUrl`, `parseUrl` and `pageKey`, as in the design. `parseUrl` returns `null` for empty, relative or unparseable strings, schemes other than `http`/`https`, explicit non-default ports and untracked hosts. It reads the host from `URL.hostname`, so credentials are ignored, drops empty path segments, keeps lower-cased and original-case segments, keeps the query string exactly as given, and never reads the fragment. Neither function throws.
  - `pageKey` returns scheme, lower-case host, lower-cased Path_Segments joined by `/`, and the query string, without the fragment; `null` when the string cannot be parsed by `URL`.
  - Doc comment on each public function stating its invariants.
  - Add example tests in `tests/intent/url.test.ts`: `https://user:pass@www.youtube.com/watch` parses as YouTube; `ftp://youtube.com/`, `https://youtube.com:8080/`, `/watch?v=1` and `''` return `null`; `https://youtube.com:443/` parses; `//watch//` gives the segments `['watch']`; two URLs differing only in fragment give the same `pageKey`; `watch?v=A` and `watch?v=B` give different keys.
  - Create `tests/intent/arbitraries.ts` with shared fast-check arbitraries: a tracked-host arbitrary, an untracked-URL arbitrary (lookalike hosts, extra subdomains, trailing dots, other schemes, non-default ports), a junk-string arbitrary, a previous-input arbitrary (string, `null` or `undefined`), and a perturbation combinator (fragment, query, host case, trailing slash, empty segments).
  - _Requirements: 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 9.1, 11.3, 12.4, 12.5_

- [ ] 4. Surface mapping

- [ ] 4.1 Implement surface mapping
  - Create `src/intent/surface.ts` with `YouTubeSurface`, `SocialSurface`, `Surface` and `surfaceFor`, dispatching on `parsed.site` and applying Requirement 4 (YouTube) and Requirement 6 (X and Instagram) in order. Fixed keywords use the lower-cased segments; user-name checks use the original-case segments with the length limits, character classes and reserved words from Requirements 6.8 and 6.17.
  - Doc comment on `surfaceFor` stating its invariants (total over ParsedUrl, result always in the list for the Site, never called for embeds).
  - Add example tests in `tests/intent/surface.test.ts`: YouTube `/`, `/shorts/x`, `/watch`, `/results`, `/feed/subscriptions`, `/feed/history`, `/feed/library`, `/feed/you`, `/playlist`, `/@handle`, `/channel/UC1`, `/c` alone (`other`), `/feed/trending` (`other`); X `/`, `/home`, `/i/web/status/1`, `/jack/status/1`, `/i/flow/login`, `/i/chat`, `/messages`, a 15-character user name (`profile`) and a 16-character one (`other`), `/notifications` (`other`); Instagram `/`, `/explore`, `/explore/search`, `/reel/abc`, `/name/reel/abc`, `/p/abc`, `/name/p/abc`, `/accounts/edit`, `/direct/inbox`, `/create`, `/stories/name` (`other`), a 30-character user name with `.` (`profile`).
  - Extend `tests/intent/arbitraries.ts` with a tracked-URL arbitrary that picks a Site and a surface template, fills ids and user names, and returns the URL together with the expected Surface.
  - _Requirements: 3.5, 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 6.13, 6.14, 6.15, 6.16, 6.17, 6.18, 12.5_

- [ ] 4.2 Write property test for surface mapping (Property 10)
  - Create `tests/intent/surface.property.test.ts`.
  - **Property 10: Surface mapping matches the tables**
  - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 6.13, 6.14, 6.15, 6.16, 6.17, 6.18**

- [ ] 5. Classifier and viewing-context mapping

- [ ] 5.1 Implement the classifier and the viewing-context mapping
  - Create `src/intent/classify.ts` with `Classification`, a frozen `UNTRACKED`, `classify` and `toViewingContext`, following the design's algorithm: parse, reject YouTube `embed`, compute the Surface, reduce the previous URL to a Previous_Surface (`none` when absent, malformed, untracked, an embed, or on a different Site), then pick the Intent from the consolidated rules.
  - Import `ViewingContext` with `import type` from `../engine/sanitise`. Do not declare a local copy.
  - `classify` never throws; wrap the parse so any failure returns `UNTRACKED`.
  - Doc comment on each public function stating its invariants.
  - Add example tests in `tests/intent/classify.test.ts`: `/embed/x` is untracked; a watch page from search, from a channel, from `/feed/trending` and with no previous page is intentional; a watch page from home, Shorts and another watch page is passive; a watch page with an x.com previous page is intentional; an X post with no previous page is intentional and from the X home feed is passive; an X post with a twitter.com previous page is passive (one Site); an Instagram post with an X previous page is intentional; `toViewingContext` for each Intent.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.7, 3.6, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 7.1, 7.2, 7.3, 7.4, 8.1, 8.2, 8.3, 8.4, 8.5, 10.1, 10.2, 10.3, 10.4, 11.1, 11.3, 11.4, 12.5_

- [ ] 5.2 Write property test for a total classification (Property 1)
  - Create `tests/intent/classify.property.test.ts` and add this property.
  - **Property 1: Classification is total and never throws**
  - **Validates: Requirements 1.2, 1.5, 1.6, 11.1, 11.3, 11.4**

- [ ] 5.3 Write property test for determinism (Property 2)
  - **Property 2: Classification is deterministic**
  - **Validates: Requirements 1.7**

- [ ] 5.4 Write property test for mode (Property 3)
  - **Property 3: Mode names the Site exactly**
  - **Validates: Requirements 1.3, 1.4, 1.5, 2.7**

- [ ] 5.5 Write property test for untracked input (Property 4)
  - **Property 4: Untracked hosts, schemes and ports are untracked**
  - **Validates: Requirements 2.3, 2.4, 2.5, 2.6, 8.5, 11.3**

- [ ] 5.6 Write property test for normalisation (Property 5)
  - **Property 5: Normalisation does not change the result**
  - **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

- [ ] 5.7 Write property test for passive surfaces (Property 6)
  - **Property 6: Shorts and home are passive whatever the previous page**
  - **Validates: Requirements 5.1, 7.1**

- [ ] 5.8 Write property test for intentional surfaces (Property 7)
  - **Property 7: Fixed intentional surfaces do not depend on the previous page**
  - **Validates: Requirements 5.2, 7.2**

- [ ] 5.9 Write property test for watch pages (Property 8)
  - **Property 8: A watch page depends only on the previous surface**
  - **Validates: Requirements 5.3, 5.4, 5.5, 5.6**

- [ ] 5.10 Write property test for social posts (Property 9)
  - **Property 9: A social post is intentional exactly when there is no counting previous page**
  - **Validates: Requirements 7.3, 7.4, 8.1, 8.2, 8.3, 8.4**

- [ ] 5.11 Write property test for the viewing-context mapping (Property 11)
  - **Property 11: Intent maps to the engine's viewing context**
  - **Validates: Requirements 10.1, 10.2, 10.3, 10.4**

- [ ] 5.12 Write property test for page keys (Property 15)
  - Create `tests/intent/url.property.test.ts`. This property tests `pageKey` from task 3, but its last clause also calls `classify`, so it is placed after task 5.1.
  - **Property 15: Page keys ignore the fragment and fold host case**
  - **Validates: Requirements 9.1, 3.1, 3.2, 3.3**

- [ ] 6. Per-tab reducer

- [ ] 6.1 Implement the per-tab reducer
  - Create `src/intent/reducer.ts` with `TabState`, a frozen `initialTabState` and `reduceTab`, following the design: return the input state when the Page_Key equals the current key; otherwise classify the reported URL with the current URL as the Previous_Page and return a new state. For a URL with no Page_Key, record the reported string, a sentinel key that cannot equal any real key, and `UNTRACKED`. Never mutate the input and never throw.
  - Doc comment on each public function stating its invariants.
  - Add example tests in `tests/intent/reducer.test.ts`: home then watch is passive; search then watch is intentional; the same watch URL reported twice keeps the state identical; watch with a new fragment is ignored; `watch?v=A` then `watch?v=B` is passive; an empty string and `not a url` give `untracked`; a valid URL after a malformed one is classified with no counting previous page; the state survives `structuredClone` and `JSON.stringify` round trips.
  - Extend `tests/intent/arbitraries.ts` with a URL-sequence arbitrary (tracked, untracked and junk URLs mixed) and a reachable-Tab_State arbitrary built by folding a sequence through `reduceTab`.
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.9, 11.2, 12.5_

- [ ] 6.2 Write property test for the reducer and classifier agreeing (Property 12)
  - Create `tests/intent/reducer.property.test.ts` and add this property.
  - **Property 12: The reducer agrees with the classifier on the last step**
  - **Validates: Requirements 9.3, 9.5, 9.6**

- [ ] 6.3 Write property test for repeated keys and immutability (Property 13)
  - **Property 13: The reducer ignores a repeated page key and never mutates its input**
  - **Validates: Requirements 9.2, 9.4, 9.7, 9.8**

- [ ] 6.4 Write property test for a reducer that never throws (Property 14)
  - **Property 14: The reducer never throws**
  - **Validates: Requirements 9.9, 11.2**

- [ ] 7. Assemble the public entry point and check portability
  - Create `src/intent/index.ts` with named re-exports of `Site`, `Surface`, `Classification`, `UNTRACKED`, `classify`, `toViewingContext`, `TabState`, `initialTabState`, `reduceTab` and `pageKey`. Do not export `ParsedUrl` or `parseUrl`.
  - Add `tests/intent/index.test.ts` that imports only from `src/intent/index.ts` in the Node environment, classifies one URL per Site, runs one reducer step and maps one Intent to a ViewingContext.
  - Add a test that reads each file in `src/intent/` and fails if it contains `chrome.`, `document`, `window`, `location`, `localStorage`, `sessionStorage`, `setTimeout`, `setInterval`, `Date.now`, `performance.now`, `export default`, the word `any` as a type, or an import from the project's own source other than an `import type` from `../engine/`.
  - _Requirements: 10.4, 12.1, 12.2, 12.3, 12.4, 12.5_

- [ ] 8. Record the work
  - Append an entry to `docs/build-log.md` for the completed task groups, in the format of the existing entries: what was added, the tracked-host list and Page_Key decisions, the lint rule used for type-only engine imports (`@typescript-eslint/no-restricted-imports` with `allowTypeImports`) as a deviation from the design, any counterexamples fast-check found, and any other deviation from this spec.
  - _Requirements: 12.5_

- [ ] 9. Operator verification: all tests and lint pass
  - Left for the operator to confirm. Do not mark this task complete without the operator's confirmation.
  - Run `npm test` and `npm run lint` and confirm both exit clean.
  - Confirm the lint probes: in a scratch file under `src/intent/`, `import type { ViewingContext } from '../engine/sanitise'` is accepted; `import { sanitiseSignal } from '../engine/sanitise'`, `import x from '../content/shared/stages'` and a use of `location` or `Date.now()` are rejected. Delete the scratch file afterwards.
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 12.2, 12.3, 12.6, 12.7_

## Notes

- Property tests use fast-check with `numRuns: 200` and are titled with the tag **Feature: intent-detection, Property {number}: {property_text}**.
- Each property test task sits directly after the code task it tests. Property 15 is the one exception in file terms: it tests `pageKey` (task 3) but also needs `classify` (task 5.1).
- Property test tasks are not marked optional, to match the signal-engine plan.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2"] },
    { "id": 1, "tasks": ["3"] },
    { "id": 2, "tasks": ["4.1"] },
    { "id": 3, "tasks": ["4.2", "5.1"] },
    { "id": 4, "tasks": ["5.2", "5.12"] },
    { "id": 5, "tasks": ["5.3", "6.1"] },
    { "id": 6, "tasks": ["5.4", "6.2"] },
    { "id": 7, "tasks": ["5.5", "6.3"] },
    { "id": 8, "tasks": ["5.6", "6.4"] },
    { "id": 9, "tasks": ["5.7", "7"] },
    { "id": 10, "tasks": ["5.8"] },
    { "id": 11, "tasks": ["5.9"] },
    { "id": 12, "tasks": ["5.10"] },
    { "id": 13, "tasks": ["5.11"] },
    { "id": 14, "tasks": ["8"] },
    { "id": 15, "tasks": ["9"] }
  ]
}
```
