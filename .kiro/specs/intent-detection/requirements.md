# Requirements Document

## Introduction

Intent detection is the pure page-classification logic in `src/intent/`. Given the URL of the page in a tab and the URL of the page the tab showed just before it, it says whether the page is `passive`, `intentional` or `untracked`, which effect mode applies (`tv` for YouTube, `phone` for the social sites, none for untracked pages), and which surface it recognised (for example `home`, `shorts` or `watch`). It also provides a small reducer for per-tab navigation state, because the tracked sites are single-page apps and a content script sees a stream of URLs, and a mapping from the classification to the engine's `ViewingContext`.

This spec covers `src/intent/` and the ESLint rules that guard it. The module uses no Chrome APIs, no DOM, no `location`, no storage, no timers and no clock. Inputs are plain strings and plain data. The standard `URL` class is allowed. It must be importable from Vitest, content scripts, the service worker and the try-it page. It may import types from `src/engine/`.

Out of scope: the content scripts that observe navigation, the service worker, time tracking, storage, the effects, the popup and the try-it page UI.

Decisions taken where the product notes were silent (reviewable):

- Tracked hosts are an exact list (Requirement 2.1). `www.x.com`, `mobile.x.com`, `www.twitter.com`, `mobile.twitter.com` and `www.instagram.com` are included as the usual aliases. A host with a trailing dot (`youtube.com.`), any other subdomain and any explicit non-default port are untracked.
- No query parameter affects the classification. `/watch` is a watch page with or without `v`, and `/results` is a search page with or without `search_query`. Query strings matter only for telling one page from the next in the reducer.
- Fixed path keywords (`shorts`, `watch`, `feed`, `status` and so on) are matched without regard to letter case. Empty path segments are ignored, so a trailing slash or a doubled slash changes nothing. Credentials in the URL (`user:pass@`) are ignored.
- The previous page counts only when it is on the same tracked site as the current page; x.com and twitter.com count as one site. A previous page that is untracked, malformed, absent, or on a different tracked site counts as "no previous page", which matches "a link from another site" in the notes.
- YouTube surfaces with no rule of their own (for example `/feed/trending`, `/live/<id>`, `/hashtag/<tag>`) get the surface `other` and are intentional, as the notes require. A watch page reached from an `other` YouTube page is intentional.
- YouTube embeds are paths starting `/embed` on a tracked YouTube host. `youtube-nocookie.com` is untracked because it is not in the host list.
- Settings and account pages share one surface, `settings`. On X this covers `/settings`, `/account`, `/login`, `/logout`, `/signup` and `/i/flow`. On Instagram it covers `/accounts`.
- X direct messages include both `/messages` and `/i/chat`.
- A single Instagram reel (`/reel/<id>`) is surface `reels` and always passive, not a single post. Instagram stories and other unrecognised social pages get the surface `other` and are passive.
- A root path on X (`/`) is the home feed.
- The reducer ignores a URL whose page key (Requirement 9.1) equals the current page's key, so a content script that reports the same URL twice does not turn a watch page into "watch reached from watch". The query string is part of the page key, so `watch?v=A` followed by `watch?v=B` is a new page.
- An untracked classification carries `null` for both mode and surface.

## Glossary

- **Classifier**: the pure function in `src/intent/` that turns a current URL and an optional previous URL into a Classification.
- **Reducer**: the pure function in `src/intent/` that turns a Tab_State and a newly reported URL into the next Tab_State.
- **Intent**: one of `passive`, `intentional` or `untracked`.
- **Mode**: the effect mode, `tv` or `phone`, or `null` for untracked pages.
- **Site**: the tracked site a URL belongs to: `youtube`, `x` (x.com and twitter.com together) or `instagram`, or `null` when untracked.
- **Surface**: the name of the recognised page type. YouTube surfaces: `home`, `shorts`, `watch`, `search`, `subscriptions`, `channel`, `playlist`, `history`, `library`, `other`. Social surfaces: `home`, `explore`, `search`, `reels`, `profile`, `post`, `messages`, `settings`, `compose`, `other`. Untracked pages have the surface `null`.
- **Classification**: a plain object holding an Intent, a Mode, a Site and a Surface.
- **Tracked_Host**: a host name in the exact list in Requirement 2.1.
- **Path_Segments**: the URL path split on `/` with empty segments removed. Fixed keywords in Path_Segments are compared without regard to letter case.
- **Page_Key**: a string identifying one page for the Reducer: scheme, lower-case host, Path_Segments joined by `/`, and the query string exactly as given. The fragment is excluded.
- **Previous_Page**: the page the same tab showed immediately before the current one, given as a URL string or absent. The Previous_Page counts only when its Site equals the current page's Site; otherwise the Classifier treats the current page as having no previous page.
- **Previous_Surface**: the Surface of the Previous_Page when the Previous_Page counts, or "none" otherwise.
- **Tab_State**: plain data held per tab by a content script: the current page's Page_Key, Site and Surface (or none for a new visit) and the current Classification.
- **Visit**: one sequence of navigations in one tab, starting with no previous page.
- **Viewing_Context**: the engine type `ViewingContext` in `src/engine/sanitise.ts`: `passive`, `intentional` or `away`.

## Requirements

### Requirement 1: Classification result

**User Story:** As a content-script author, I want one result that names the intent, the mode and the surface, so that the effects, the service worker and the build log read the same facts.

#### Acceptance Criteria

1. THE Classifier SHALL accept a current URL string and an optional Previous_Page URL string, and SHALL return a Classification.
2. THE Classifier SHALL return an Intent of exactly one of `passive`, `intentional` or `untracked`.
3. THE Classifier SHALL return Mode `tv` when, and only when, the current URL is a tracked YouTube page.
4. THE Classifier SHALL return Mode `phone` when, and only when, the current URL is a tracked x.com, twitter.com or instagram.com page.
5. THE Classifier SHALL return Mode `null`, Site `null` and Surface `null` when, and only when, the Intent is `untracked`.
6. WHEN the Intent is not `untracked`, THE Classifier SHALL return a Surface from the list in the Glossary for the current page's Site.
7. THE Classifier SHALL return the same Classification for the same pair of inputs every time, and SHALL compute the result from its inputs only.

### Requirement 2: Tracked hosts and schemes

**User Story:** As a user, I want only the real YouTube and social sites to be tracked, so that lookalike or unrelated sites never drain my signal.

#### Acceptance Criteria

1. THE Classifier SHALL treat exactly these hosts as Tracked_Hosts: `youtube.com`, `www.youtube.com` and `m.youtube.com` (Site `youtube`); `x.com`, `www.x.com`, `mobile.x.com`, `twitter.com`, `www.twitter.com` and `mobile.twitter.com` (Site `x`); `instagram.com` and `www.instagram.com` (Site `instagram`).
2. THE Classifier SHALL compare the host without regard to letter case.
3. IF the current URL's host is not a Tracked_Host, including `music.youtube.com`, `youtube-nocookie.com`, `youtube.com.example.org`, `notyoutube.com` and a host with a trailing dot, THEN THE Classifier SHALL return Intent `untracked`.
4. IF the current URL's scheme is not `http` or `https`, THEN THE Classifier SHALL return Intent `untracked`.
5. IF the current URL has an explicit port other than the scheme's default port, THEN THE Classifier SHALL return Intent `untracked`.
6. THE Classifier SHALL ignore user name and password parts of the URL when deciding the host.
7. IF the current URL's host is a YouTube Tracked_Host and the first Path_Segment is `embed`, THEN THE Classifier SHALL return Intent `untracked`.

### Requirement 3: URL normalisation

**User Story:** As a user, I want small differences in a URL to make no difference, so that the same page is always treated the same way.

#### Acceptance Criteria

1. THE Classifier SHALL return the same Classification for two URLs that differ only in their fragment.
2. THE Classifier SHALL return the same Classification for two URLs that differ only in their query string.
3. THE Classifier SHALL return the same Classification for two URLs that differ only in the letter case of the host.
4. THE Classifier SHALL return the same Classification for two URLs that differ only by a trailing slash or by empty path segments.
5. THE Classifier SHALL compare fixed path keywords without regard to letter case.
6. THE Classifier SHALL apply criteria 1 to 5 to the Previous_Page URL in the same way as to the current URL.

### Requirement 4: YouTube surfaces

**User Story:** As a TV-mode author, I want each YouTube page named by what it is, so that the rules and the effects can refer to it.

#### Acceptance Criteria

1. WHEN the Path_Segments on a YouTube Tracked_Host are empty, THE Classifier SHALL return Surface `home`.
2. WHEN the first Path_Segment is `shorts`, THE Classifier SHALL return Surface `shorts`.
3. WHEN the first Path_Segment is `watch`, THE Classifier SHALL return Surface `watch`.
4. WHEN the first Path_Segment is `results`, THE Classifier SHALL return Surface `search`.
5. WHEN the Path_Segments begin `feed`, `subscriptions`, THE Classifier SHALL return Surface `subscriptions`.
6. WHEN the Path_Segments begin `feed`, `history`, THE Classifier SHALL return Surface `history`.
7. WHEN the Path_Segments begin `feed` followed by `library`, `you` or `playlists`, THE Classifier SHALL return Surface `library`.
8. WHEN the first Path_Segment is `playlist`, THE Classifier SHALL return Surface `playlist`.
9. WHEN the first Path_Segment starts with `@`, or the first Path_Segment is `channel`, `c` or `user` followed by at least one further segment, THE Classifier SHALL return Surface `channel`.
10. WHEN a page on a YouTube Tracked_Host matches none of criteria 1 to 9 and is not an embed, THE Classifier SHALL return Surface `other`.

### Requirement 5: YouTube intent

**User Story:** As a user, I want Shorts and the home feed to drain fast and the videos I chose to drain slowly, so that the product punishes drift and not deliberate viewing.

#### Acceptance Criteria

1. WHEN the Surface is `shorts` or `home`, THE Classifier SHALL return Intent `passive` whatever the Previous_Page.
2. WHEN the Surface is `search`, `subscriptions`, `channel`, `playlist`, `history`, `library` or `other`, THE Classifier SHALL return Intent `intentional` whatever the Previous_Page.
3. WHEN the Surface is `watch` and the Previous_Surface is `search`, `subscriptions`, `channel`, `playlist`, `history`, `library` or `other`, THE Classifier SHALL return Intent `intentional`.
4. WHEN the Surface is `watch` and the Previous_Surface is `home`, `shorts` or `watch`, THE Classifier SHALL return Intent `passive`.
5. WHEN the Surface is `watch` and the Previous_Surface is none, THE Classifier SHALL return Intent `intentional`.
6. THE Classifier SHALL compute the Intent of a watch page from the Previous_Surface only, so that two Previous_Page URLs with the same Previous_Surface give the same Classification.

### Requirement 6: Social surfaces

**User Story:** As a phone-mode author, I want each x.com, twitter.com and instagram.com page named by what it is, so that the rules and the effects can refer to it.

#### Acceptance Criteria

1. WHEN the Site is `x` and the Path_Segments are empty or are exactly `home`, THE Classifier SHALL return Surface `home`.
2. WHEN the Site is `x` and the first Path_Segment is `explore`, THE Classifier SHALL return Surface `explore`.
3. WHEN the Site is `x` and the first Path_Segment is `search`, THE Classifier SHALL return Surface `search`.
4. WHEN the Site is `x` and the first Path_Segment is `messages`, or the Path_Segments begin `i`, `chat`, THE Classifier SHALL return Surface `messages`.
5. WHEN the Site is `x` and the first Path_Segment is `settings`, `account`, `login`, `logout` or `signup`, or the Path_Segments begin `i`, `flow`, THE Classifier SHALL return Surface `settings`.
6. WHEN the Site is `x` and the first Path_Segment is `compose`, THE Classifier SHALL return Surface `compose`.
7. WHEN the Site is `x` and the Path_Segments begin `i`, `web`, `status` followed by a further segment, or the second Path_Segment is `status` followed by a further segment, THE Classifier SHALL return Surface `post`.
8. WHEN the Site is `x` and the first Path_Segment is a user name of 1 to 15 characters from `A-Z`, `a-z`, `0-9` and `_` that is not one of `home`, `explore`, `search`, `messages`, `settings`, `account`, `login`, `logout`, `signup`, `compose`, `notifications`, `i`, `tos` or `privacy`, and criterion 7 does not apply, THE Classifier SHALL return Surface `profile`.
9. WHEN the Site is `instagram` and the Path_Segments are empty, THE Classifier SHALL return Surface `home`.
10. WHEN the Site is `instagram` and the Path_Segments begin `explore`, `search`, THE Classifier SHALL return Surface `search`.
11. WHEN the Site is `instagram` and the first Path_Segment is `explore` and criterion 10 does not apply, THE Classifier SHALL return Surface `explore`.
12. WHEN the Site is `instagram` and the first Path_Segment is `reels` or `reel`, or the second Path_Segment is `reel` followed by a further segment, THE Classifier SHALL return Surface `reels`.
13. WHEN the Site is `instagram` and the first Path_Segment is `p` followed by a further segment, or the second Path_Segment is `p` followed by a further segment, THE Classifier SHALL return Surface `post`.
14. WHEN the Site is `instagram` and the first Path_Segment is `direct`, THE Classifier SHALL return Surface `messages`.
15. WHEN the Site is `instagram` and the first Path_Segment is `accounts`, THE Classifier SHALL return Surface `settings`.
16. WHEN the Site is `instagram` and the first Path_Segment is `create`, THE Classifier SHALL return Surface `compose`.
17. WHEN the Site is `instagram` and the first Path_Segment is a user name of 1 to 30 characters from `A-Z`, `a-z`, `0-9`, `.` and `_` that is not one of `explore`, `reels`, `reel`, `p`, `direct`, `accounts`, `create`, `stories`, `about`, `legal`, `developer` or `web`, and criteria 12 and 13 do not apply, THE Classifier SHALL return Surface `profile`.
18. WHEN a page on an x or instagram Tracked_Host matches none of the criteria for its Site, THE Classifier SHALL return Surface `other`.

### Requirement 7: Social intent

**User Story:** As a user, I want feeds to drain fast and messaging or settings to drain slowly, so that the product targets scrolling and not the useful parts of these sites.

#### Acceptance Criteria

1. WHEN the Site is `x` or `instagram` and the Surface is `home`, `explore`, `search`, `reels`, `profile` or `other`, THE Classifier SHALL return Intent `passive` whatever the Previous_Page.
2. WHEN the Site is `x` or `instagram` and the Surface is `messages`, `settings` or `compose`, THE Classifier SHALL return Intent `intentional` whatever the Previous_Page.
3. WHEN the Surface is `post` and the Previous_Surface is none, THE Classifier SHALL return Intent `intentional`.
4. WHEN the Surface is `post` and the Previous_Surface is any Surface of the same Site, THE Classifier SHALL return Intent `passive`.

### Requirement 8: Previous page

**User Story:** As a user, I want "how I got here" judged only from the same site in the same tab, so that a link I followed from elsewhere counts as a deliberate choice.

#### Acceptance Criteria

1. WHEN the Previous_Page is absent, THE Classifier SHALL treat the Previous_Surface as none.
2. IF the Previous_Page is malformed, empty, untracked or uses a scheme other than `http` or `https`, THEN THE Classifier SHALL treat the Previous_Surface as none.
3. WHEN the Previous_Page has a Site different from the current page's Site, THE Classifier SHALL treat the Previous_Surface as none.
4. WHEN the Previous_Page has the same Site as the current page, THE Classifier SHALL use the Previous_Page's Surface as the Previous_Surface, computed from the Previous_Page URL alone.
5. WHEN the current page is untracked, THE Classifier SHALL return Intent `untracked` whatever the Previous_Page.

### Requirement 9: Per-tab navigation reducer

**User Story:** As a content-script author on a single-page app, I want to feed each URL the tab navigates to into one pure function, so that the classification follows the tab without me tracking history by hand.

#### Acceptance Criteria

1. THE Reducer SHALL compute the Page_Key of a URL from its scheme, lower-case host, Path_Segments and query string, excluding the fragment.
2. THE Reducer SHALL provide an initial Tab_State for a new Visit that has no current page and Classification Intent `untracked`.
3. WHEN a URL is reported and its Page_Key differs from the current page's Page_Key, THE Reducer SHALL return a new Tab_State whose current page is the reported URL and whose Classification equals the Classifier's result for the reported URL with the previous current page as the Previous_Page.
4. WHEN the reported URL's Page_Key equals the current page's Page_Key, THE Reducer SHALL return a Tab_State equal to the one passed in.
5. WHEN the Tab_State has no current page, THE Reducer SHALL classify the reported URL with no Previous_Page.
6. FOR ALL URL sequences of length 2 or more with no two consecutive equal Page_Keys, feeding the sequence to the Reducer from the initial Tab_State SHALL give the same final Classification as the Classifier applied to the last URL with the second-to-last URL as the Previous_Page.
7. THE Reducer SHALL return a new Tab_State instead of changing the one passed in.
8. THE Reducer SHALL hold Tab_State as plain data containing only strings, `null` and plain objects, so that a caller can copy or store it.
9. IF a reported URL is malformed or empty, THEN THE Reducer SHALL record a current page with Classification Intent `untracked` and SHALL NOT throw.

### Requirement 10: Mapping to the engine's viewing context

**User Story:** As the service-worker author, I want one function from Intent to Viewing_Context, so that the engine receives the right drain or refill rate.

#### Acceptance Criteria

1. WHEN the Intent is `passive`, THE Classifier module SHALL map the Intent to Viewing_Context `passive`.
2. WHEN the Intent is `intentional`, THE Classifier module SHALL map the Intent to Viewing_Context `intentional`.
3. WHEN the Intent is `untracked`, THE Classifier module SHALL map the Intent to Viewing_Context `away`.
4. THE Classifier module SHALL use the `ViewingContext` type exported by `src/engine/` rather than declare its own copy.

### Requirement 11: Bad input

**User Story:** As a developer, I want any string handled without an exception, so that an odd URL cannot break a content script or the service worker.

#### Acceptance Criteria

1. THE Classifier SHALL never throw for any current URL string and any Previous_Page string or absence.
2. THE Reducer SHALL never throw for any Tab_State it produced and any reported string.
3. IF the current URL is empty, is not an absolute URL, or cannot be parsed by the standard `URL` class, THEN THE Classifier SHALL return Intent `untracked`.
4. THE Classifier SHALL return a Classification that satisfies Requirement 1 for every input, including malformed input.

### Requirement 12: Purity and portability

**User Story:** As a maintainer, I want intent detection to run anywhere, so that the same code serves tests, content scripts, the service worker and the try-it page.

#### Acceptance Criteria

1. THE modules under `src/intent/` SHALL NOT import `chrome`, DOM globals, `location`, `localStorage`, timers or a clock (`Date.now`, `performance.now`).
2. THE modules under `src/intent/` SHALL import from `src/engine/` only, and only types, among the project's own source directories.
3. THE modules under `src/intent/` SHALL be importable in a plain Node Vitest environment without a DOM.
4. THE modules under `src/intent/` SHALL use named exports only, SHALL have no runtime dependencies, and SHALL have no `any` type.
5. THE modules under `src/intent/` SHALL have a doc comment on every public function that states its invariants.
6. THE ESLint configuration SHALL fail the lint step if a module under `src/intent/` imports `chrome`, imports from `background`, `platform`, `popup`, `content` or `demo`, or uses the globals `chrome`, `window`, `document`, `location`, `navigator`, `localStorage`, `sessionStorage`, `setTimeout`, `setInterval` or `performance`, or calls `Date.now`.
7. THE ESLint configuration SHALL allow modules under `src/intent/` to use the standard `URL` class.
