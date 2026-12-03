# Build log

## 2026-12-03

- Spec and task: none. Project setup session, no application code written.
- Built: Kiro configuration only. Five hooks in `.kiro/hooks/` (lint-on-save, test-after-task, build-log, manifest-guard, no-network-guard) with two helper scripts in `.kiro/hooks/scripts/`. Two custom agents in `.kiro/agents/` (effects-artist, reviewer). The Playwright MCP config in `.kiro/settings/mcp.json` is not created yet: the write was denied by a permission rule.
- Counterexamples and bugs: None. Nothing was executed in this session, so the hooks, agents and MCP config are untested.
- Kiro features used: steering files (read first), hooks, custom agents, MCP.

### Review of the setup session (same day)

- The two task hooks used the trigger name `PostTaskExecution`, which Kiro had inferred. The hook schema reference names it `PostTaskExec`; corrected by hand in `build-log.json` and `test-after-task.json`.
- `.kiro/settings/mcp.json` added by hand with the Playwright server config Kiro proposed, since Kiro's own write to that path was denied.
- `no-network-guard.mjs` was run against five sample events (clean write, `fetch(` in `src/`, a write outside `src/`, an edit removing `eval(`, and unparseable input). It blocked only the `fetch(` write, as intended.
- The setup session was run through Kiro CLI in headless mode with file read and write tools only.

## 2026-12-03

- Spec and tasks: `signal-engine`, tasks 1 to 9.
- Built:
  - Tooling: `package.json`, `tsconfig.json`, `vitest.config.ts`, ESLint flat config, Prettier config.
  - `src/engine/`: `sanitise.ts`, `config.ts`, `signal.ts`, `focus.ts`, `antenna.ts` and `index.ts`, which re-exports the stage mapping.
  - `src/content/shared/stages.ts`: stage thresholds and `stageForSignal`.
  - Tests: example tests per module, shared arbitraries in `tests/engine/arbitraries.ts`, and property tests for all 15 design properties (200 runs each).
    - Signal: Properties 1 to 7.
    - Config: Property 8.
    - Stages: Properties 9 and 10.
    - Antenna: Properties 11 and 12.
    - Focus: Properties 13 and 14.
    - Sanitisers: Property 15.
  - Final run: `npm test` passes 84 tests in 14 files. `npm run lint` (ESLint and `tsc --noEmit`) exits clean.
- Counterexamples and bugs:
  - Property 6 failed on the first run. fast-check reported seed 1256879797, shrunk 34 times, to: signal 0, context `away`, config with `awayRefillPerMinute` 5e-324 (a subnormal), and a generated fraction of 1.48e-22. The test derived the elapsed time as `fraction * room / rate`, which overflowed to Infinity. The engine capped the time at 365 days and returned about 2.6e-318, which is correct. The test's expected value was `rate * Infinity`, which is Infinity.
  - Cause: a test bug, plus a loose spec. The property did not say that the elapsed time must stay within the 365-day cap, where the step is linear. A subnormal rate is a valid config, and the absolute tolerance of 1e-9 is sound near zero.
  - Changes: the test now caps the generated minutes at the 365-day limit. Property 6 in `design.md` and Requirements 3.1 to 3.3 in `requirements.md` now state that the rate applies after the cap. The engine code did not change.
- Lint findings:
  - `.kiro/hooks/scripts/*.mjs` failed `no-undef` on `process`. Fixed by declaring `process` as a read-only global for that path.
  - The allowance for `content/shared/stages` in `no-restricted-imports` never worked: a negated glob cannot re-include a file inside a directory an earlier glob excluded. It was replaced by a regex pattern, `(^|/)content/(?!shared/stages$)`.
  - The regex first failed ESLint's config schema because `patterns` cannot mix strings and objects. The other three globs were moved into a `group` object. The operator confirmed that a probe import of `../content/tv/effect` is rejected and `../content/shared/stages` is accepted.
- Design decisions and deviations:
  - Stage boundary values belong to the better stage (80 is stage 0, 60 is stage 1). Stage 4 is above 0 and below 20, and stage 5 is exactly 0.
  - A NaN signal becomes 100. Negative or NaN elapsed time becomes 0.
  - Focus session length is not scaled by the demo multiplier.
  - `DEFAULT_CONFIG` and the result of `createConfig` are frozen. `createConfig` ignores override fields that are undefined.
  - Added dev dependencies `@eslint/js` and `@types/node`, which the spec did not list.
  - Property 8 is covered by two tests, and Property 7 by two tests.
  - The strict half of Property 4 is asserted only when the rate gap is at least 1e-6 after scaling and the passive result is not clamped.
- How it was run: Kiro CLI in headless mode with file read and write tools only. The agent could not run commands. The operator ran `npm install`, `npm test` and `npm run lint` and reported the results back in the session.
- Kiro features used: specs (requirements, design, tasks), steering files, workspace rules, property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 1 (Extend the ESLint config for `src/intent/`).
- Built: a `src/intent/**/*.ts` block in `eslint.config.js` that uses `@typescript-eslint/no-restricted-imports` to block `chrome` and imports from `background`, `platform`, `popup`, `content` and `demo`, and allows engine imports only as types (`allowTypeImports: true`). It also restricts the globals `chrome`, `window`, `document`, `location`, `navigator`, `localStorage`, `sessionStorage`, `setTimeout`, `setInterval` and `performance`, and the properties `Date.now` and `performance.now`. `URL` stays allowed.
- Counterexamples and bugs: None. Tests and lint have not yet been run in this session.
- Deviation: the design said type-only engine imports could not be enforced by lint; the `allowTypeImports` option enforces them. Note that `@typescript-eslint/no-restricted-imports` is marked deprecated in typescript-eslint 8.74.0 (since 8.64.0) in favour of the base rule. It still works; replacing it is left for later.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `intent-detection`, task 2 (Implement tracked hosts).
- Built: `src/intent/hosts.ts` with the `Site` type, `TRACKED_HOSTS` as an eleven-entry `ReadonlyMap`, and `siteForHost`, which lower-cases the host and does an exact lookup. Example tests in `tests/intent/hosts.test.ts` cover each host, mixed case, lookalikes, a trailing-dot host and inherited object keys.
- Counterexamples and bugs: None. Tests and lint have not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `intent-detection`, task 3 (Implement URL parsing and page keys).
- Built: `src/intent/url.ts` with `ParsedUrl`, `parseUrl` and `pageKey`. `parseUrl` returns `null` for empty, relative or unparseable strings, schemes other than `http`/`https`, explicit non-default ports and untracked hosts; it reads the host from `URL.hostname` (so credentials are ignored), drops empty path segments, keeps lower-cased and original-case segments, and keeps `URL.search` as given. Example tests in `tests/intent/url.test.ts`. Shared fast-check arbitraries in `tests/intent/arbitraries.ts`: tracked hosts, untracked URLs (lookalikes, extra subdomains, trailing dots, other schemes, non-default ports), junk strings, previous inputs and a perturbation combinator (fragment, query, host case, trailing slash, empty segments).
- Decisions: the page key includes an explicit non-default port, so a tracked page never shares a key with the same path on another port. Path segments stay percent-encoded as `URL.pathname` gives them; they are not decoded before matching.
- Counterexamples and bugs: None. Tests and lint have not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `intent-detection`, task 4.1 (Implement surface mapping).
- Built: `src/intent/surface.ts` with `YouTubeSurface`, `SocialSurface`, `Surface` and `surfaceFor`, which dispatches on the Site and applies Requirement 4 (YouTube) and Requirement 6 (X and Instagram) in order. Fixed keywords are matched on the lower-cased segments; user names are checked on the original-case first segment against the length limit, character class and reserved words for the Site. Example tests in `tests/intent/surface.test.ts` cover the URLs the task lists. `tests/intent/arbitraries.ts` gained `trackedUrlArb`, which picks a Site and a surface template, fills ids and user names (never a fixed keyword or reserved word in any letter case, and never a `.` or `..` dot segment on Instagram), randomises keyword case, and returns the URL with its expected Site and Surface.
- Counterexamples and bugs: None. Tests and lint have not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `intent-detection`, task 4.2 (Write property test for surface mapping (Property 10)).
- Built: `tests/intent/surface.property.test.ts`, which parses each URL from `trackedUrlArb`, checks that `parseUrl` returns the expected Site, and checks that `surfaceFor` returns the Surface the arbitrary expects and that it is one of the ten surfaces for that Site (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 5.1 (Implement the classifier and the viewing-context mapping).
- Built: `src/intent/classify.ts` with `Classification` as a discriminated union of a tracked and an untracked shape, a frozen `UNTRACKED`, `classify` (wrapped so it never throws and returns `UNTRACKED` on any failure) and `toViewingContext`, which uses a type import of `ViewingContext` from `src/engine/sanitise.ts`. Example tests in `tests/intent/classify.test.ts`.
- Counterexamples and bugs: None. Tests have not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `intent-detection`, task 5.2 (Write property test for a total classification (Property 1)).
- Built: `tests/intent/classify.property.test.ts` with Property 1, which calls `classify` on junk strings, untracked URLs and tracked URLs with an arbitrary previous input (a string of any kind, `null` or `undefined`) and checks that the Intent is one of the three, that Mode, Site and Surface are null exactly when the Intent is `untracked`, and that a tracked result has a valid Site, the matching Mode and a Surface for that Site (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 5.12 (Write property test for page keys (Property 15)).
- Built: `tests/intent/url.property.test.ts`, which checks that changing the fragment or the letter case of the host does not change `pageKey`, and that changing the query string changes the key but not the classification (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 5.3 (Write property test for determinism (Property 2)).
- Built: Property 2 in `tests/intent/classify.property.test.ts`, which classifies the same current URL and previous input twice, and once more from freshly rebuilt copies of the strings, and checks that all three results are equal (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 6.1 (Implement the per-tab reducer).
- Built: `src/intent/reducer.ts` with `TabState`, a frozen `initialTabState` and `reduceTab`. A reported URL whose page key equals the current key returns the same state object. A string that `pageKey` cannot parse is stored under a key with the `!malformed:` sentinel prefix, which no real key can start with, and gets `UNTRACKED`. The body is wrapped in a try/catch that falls back to the same untracked result, so `reduceTab` never throws. Example tests for the reducer, and URL-sequence and reachable-state arbitraries in `tests/intent/arbitraries.ts`.
- Counterexamples and bugs: None. Tests have not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `intent-detection`, task 5.4 (Write property test for mode (Property 3)).
- Built: Property 3 in `tests/intent/classify.property.test.ts`, with a local generator of YouTube embed URLs (any host letter case, `embed` in any letter case, optional id, trailing slash and query). It checks that Mode is `tv` exactly for tracked YouTube pages, `phone` exactly for X and Instagram pages, and `null` exactly when the page is untracked (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 6.2 (Write property test for the reducer and classifier agreeing (Property 12)).
- Built: `tests/intent/reducer.property.test.ts`, which folds a URL sequence with no consecutive repeated page keys through the Reducer and checks that the final Classification equals `classify(last, secondToLast)` (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 5.5 (Write property test for untracked input (Property 4)).
- Built: Property 4 in `tests/intent/classify.property.test.ts`, with local generators of lookalike hosts (a tracked host with labels appended, a prefix glued on, a hyphenated prefix or an extra subdomain) and of user-info tricks such as `https://youtube.com@abc.org/`, where the tracked name is only the user name. It checks that every such URL, and every shared untracked URL, is `UNTRACKED` for any previous input; that an untracked previous page gives the same result as no previous page; and that adding a user name and password to a tracked URL does not change its Classification (200 runs each).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 6.3 (Write property test for repeated keys and immutability (Property 13)).
- Built: Property 13 in `tests/intent/reducer.property.test.ts`. For reachable Tab_States it checks that `reduceTab` does not mutate its input, that reporting a URL with the current page key (the same URL repeated, or the same page with another fragment) returns the same state object, and that the result is plain data that survives a JSON round trip unchanged (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 5.6 (Write property test for normalisation (Property 5)).
- Built: Property 5 in `tests/intent/classify.property.test.ts`. Fragment, query string, host letter case and trailing or empty-slash perturbations, alone or combined, on the current URL, the previous URL or both leave the Classification unchanged (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 6.4 (Write property test for a reducer that never throws (Property 14)).
- Built: Property 14 in `tests/intent/reducer.property.test.ts`. For reachable states and states round-tripped through JSON, fed junk strings, unicode strings and URLs, `reduceTab` never throws, the Intent is one of the three, a new state stores the reported URL, and a string with no page key is `untracked` (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 5.7 (Write property test for passive surfaces (Property 6)).
- Built: Property 6 in `tests/intent/classify.property.test.ts`. YouTube `home` and `shorts` pages, and social `home`, `explore`, `search`, `reels`, `profile` and `other` pages, are `passive` for any previous input, including tracked previous URLs from every Site (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 7 (Assemble the public entry point and check portability).
- Built: `src/intent/index.ts` with named re-exports. `parseUrl`, `ParsedUrl`, `TRACKED_HOSTS`, `siteForHost` and `surfaceFor` stay internal; `Intent`, `Mode`, `TrackedClassification`, `UntrackedClassification`, `YouTubeSurface` and `SocialSurface` are exported as well as the names the design lists. `tests/intent/index.test.ts` checks the entry point's exports and runs a comment- and string-aware scan of the `src/intent/` sources for forbidden globals, `any` types and non-type engine imports.
- Counterexamples and bugs: None. Tests have not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `intent-detection`, task 5.8 (Write property test for intentional surfaces (Property 7)).
- Built: Property 7 in `tests/intent/classify.property.test.ts`. YouTube `search`, `subscriptions`, `channel`, `playlist`, `history`, `library` and `other` pages, and social `messages`, `settings` and `compose` pages, are `intentional` for any previous input (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 5.9 (Write property test for watch pages (Property 8)).
- Built: Property 8 in `tests/intent/classify.property.test.ts`. Two previous inputs with the same Previous_Surface give equal Classifications for a YouTube watch page, and the Intent is `passive` exactly when the previous page is `home`, `shorts` or `watch` (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 5.10 (Write property test for social posts (Property 9)).
- Built: Property 9 in `tests/intent/classify.property.test.ts`, with previous inputs labelled by the Site they count for. An X or Instagram post is `passive` exactly when the previous page is a tracked page on the same Site (x.com and twitter.com are one Site), and `intentional` otherwise (200 runs).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `intent-detection`, task 5.11 (Write property test for the viewing-context mapping (Property 11)).
- Built: Property 11 in `tests/intent/classify.property.test.ts`. Each Intent maps to `passive`, `intentional` or `away`, and the context mapped from the Intent of any Classification is one of the engine's viewing contexts and is accepted by the engine's `advanceSignal`, which returns a finite signal from 0 to 100 (200 runs each).
- Counterexamples and bugs: None. The test has not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and tasks: `intent-detection`, tasks 1 to 7 (summary entry for task 8).
- Built:
  - `src/intent/`: `hosts.ts`, `url.ts`, `surface.ts`, `classify.ts`, `reducer.ts` and `index.ts`.
  - Lint: a `src/intent/**/*.ts` block in `eslint.config.js`.
  - Tests in `tests/intent/`: example tests for hosts, url, surface, classify, reducer and index; property tests in `surface.property.test.ts`, `classify.property.test.ts`, `url.property.test.ts` and `reducer.property.test.ts`, covering Properties 1 to 15 (200 runs each); shared arbitraries in `arbitraries.ts`.
- Tracked hosts: `youtube.com`, `www.youtube.com`, `m.youtube.com`, `x.com`, `www.x.com`, `mobile.x.com`, `twitter.com`, `www.twitter.com`, `mobile.twitter.com`, `instagram.com` and `www.instagram.com`. Matching is exact after lower-casing; x.com and twitter.com are one Site, `x`.
- Page_Key decisions:
  - The key is the scheme, the lower-case host, the lower-cased non-empty path segments joined by `/`, and the query string exactly as given. The fragment is excluded.
  - `pageKey` uses `URL.host`, so an explicit non-default port is part of the key.
  - Path segments stay percent-encoded as `URL.pathname` gives them.
  - A string that `URL` cannot parse has no key. The reducer stores it under a sentinel key that starts with `!malformed:`, which no real key can start with.
  - Lower-casing the segments follows `tasks.md`. The Page_Key definition in `requirements.md` says only "Path_Segments joined by `/`".
- Lint rule for type-only engine imports: `@typescript-eslint/no-restricted-imports` with `allowTypeImports: true` on a `**/engine` and `**/engine/**` pattern group. `design.md` was corrected to describe this rule before implementation, so it is not a deviation from the design. The rule is marked deprecated in typescript-eslint 8.74.0, and the base `no-restricted-imports` in ESLint 9.39 supports `allowTypeImports` itself. Switching to the base rule is a possible follow-up.
- Counterexamples and bugs: None recorded. No tests, lint or type-check have been run in this session, because the implementing agents had file tools only. Task 9 (operator verification with `npm test` and `npm run lint`) is pending.
- Deviations from the spec:
  - `pageKey` includes an explicit non-default port. The Page_Key definition names only the lower-case host.
  - `src/intent/index.ts` also exports `Intent`, `Mode`, `TrackedClassification`, `UntrackedClassification`, `YouTubeSurface` and `SocialSurface`, beyond the names task 7 lists. `ParsedUrl` and `parseUrl` stay internal, as specified.
  - The portability scan in `tests/intent/index.test.ts` accepts an engine import only as a whole-statement `import type`. It rejects an inline `import { type X } from '../engine/...'`, which the lint rule allows.
  - The title of the Property 9 test is shortened from the design wording to "a social post is intentional exactly when no previous page counts". The comment above it keeps the full design wording.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook), sub-agents (tasks run by spec task execution sub-agents), property-based testing from the spec's correctness properties.

- Operator check for `intent-detection`: `npm test` passes 246 tests in 24 files and `npm run lint` exits clean on the first run, with no changes needed.
