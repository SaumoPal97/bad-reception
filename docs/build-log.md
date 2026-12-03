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

## 2026-12-03

- Spec and task: `extension-shell`, task 1 (Prepare tooling, types and lint rules).
- Built: added `vite` ^6.3.0 and `@types/chrome` ^0.1.0 as dev dependencies, and the `DOM` lib and `chrome` types in `tsconfig.json`. New ESLint blocks restrict the `chrome` global everywhere in `src/` outside `src/platform/`; keep `src/background/events.ts` and `src/background/messages.ts` free of platform, content and popup imports and of the `chrome`, DOM, timer and clock globals; and give `scripts/**/*.mjs` the Node globals it uses. `release/` is ignored in the ESLint config and `.gitignore`.
- Counterexamples and bugs: None. Lint and type-check have not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 2.1 (Implement the platform adapters and fakes).
- Built: `src/platform/storage.ts`, `alarms.ts`, `runtime.ts` and `index.ts` with the `StorageArea`, `Alarms`, `Runtime`, `Clock` and `Platform` interfaces, real adapters that reach `chrome` only when a member is used (so the modules import cleanly in Node), a structural `Sender` type, and the `chromePlatform()` and `fakePlatform()` builders. The Fakes are `FakeStorage` (structured clones, synchronous `onChanged` with `local` and old and new values on every `set`, one-shot read and write failures), `FakeAlarms` (records info, `fire(name)`, one-shot alarms removed on firing), `FakeRuntime` (fixed `id`, `deliver` with Chrome's first-response and `return true` rules, records `sent`, `rejectSendMessage`, `fireInstalled` and `fireStartup`) and `FakeClock` (`set` and `advance`).
- Decisions: the real storage adapter's `onChanged` listens on `chrome.storage.onChanged` and forwards the area name, so readers filter on `local` themselves. The alarms interface's `get` returns `{ name }` or `null`, as in the design; tests read an alarm's info through `FakeAlarms.info(name)`.
- Counterexamples and bugs: None. Lint, type-check and tests have not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 3 (Implement the stored state and its repair).
- Built: `src/engine/state.ts` with `TabEntry`, `RateOverrides`, `Settings`, `StoredState`, `STATE_VERSION`, `freshState`, `repairState` (total: each field is read once inside a try/catch, so throwing getters and revoked proxies count as missing fields) and `activeConfig`, re-exported from `src/engine/index.ts`. Example tests are in `tests/engine/state.test.ts`. `tests/engine/arbitraries.ts` gained `storedStateArb`, `junkValueArb`, `clockArb`, plus the helpers `timeMsArb`, `settingsArb`, `validRateOverridesArb` and `clockNearArb` (readings relative to a base time, with backward jumps).
- Decisions: a non-finite clock reading becomes 0 (the epoch), the same choice `startFocusSession` makes. A tab key must be a canonical decimal safe integer, so `"07"` and `"9007199254740993"` are dropped. Every `-0` is stored as `0`, so a repaired state survives a JSON round trip unchanged. A plain object here is one whose prototype is `Object.prototype` or `null`.
- Counterexamples and bugs: None. Tests, lint and type-check have not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `extension-shell`, task 2.2 (Write example tests for the fakes).
- Built: example tests in `tests/platform/` for `FakeStorage`, `FakeAlarms`, `FakeRuntime`, `FakeClock` and `fakePlatform()`. They cover missing keys, round trips, change events with old and new values, one-shot forced read and write failures, creating, getting, clearing and firing alarms by name, and message delivery with synchronous and delayed responses.
- Counterexamples and bugs: None.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 4.1 (Implement the Settler).
- Built: the pure `src/engine/settle.ts`. It splits the settled interval at every stale-limit end and at the Session_End, applies the focus bonus there (at `settledAtMs` if the session ended earlier, or at the settle time if it ends exactly then), and prunes stale tabs.
- Counterexamples and bugs: while reasoning about two-step settling, the implementer found that `advanceSignal` caps each call at 365 days. A long gap split in two therefore refilled more than the same gap settled whole. Fixed by extending a step past the cap linearly from the capped step. This departs slightly from "`advanceSignal` once per part" (Requirement 3.2). Found by reasoning, not by a fast-check run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 4.2 (Write property test for two-step settling (Property 2)).
- Built: `tests/engine/settle.property.test.ts` with two Property 2 tests, 200 runs each. The first draws a state from `storedStateArb` with `settledAtMs` from 1.6e12 to 2e12 ms, and finite clocks `t1 <= t2` around it. The clocks can be exactly at a stale-limit end, at the Session_End or at `settledAtMs`, up to two weeks later, or up to a week earlier (backward). It checks that `settle(settle(s, t1), t2)` has a signal within 1e-9 of `settle(s, t2)` and every other field exactly equal. The second test draws any `storedStateArb` state and any finite clocks, including `clockArb`, and checks only the exact equality of every field other than the signal.
- Counterexamples and bugs: none found by reasoning; the tests have not yet been run. A spec issue was found by reasoning: Requirement 3.7 promises the 1e-9 Tolerance for all valid states and clock readings, but it cannot hold for arbitrary doubles.
  - Cause: settling to `t1` adds a split there. When the clock values differ greatly in size (for example `settledAtMs` 0.1 and `t1` 5e12), a subtraction can round by about 5e-4 ms. The demo multiplier and the rate turn that into more than 1e-9 of signal.
  - Test domain: the signal is therefore compared only where every time lies in [2^40, 2^41) ms, roughly 2004 to 2039, where every difference is exact. Real clock readings are integer milliseconds in that range. The rounding is not a fault in `settle`, and `settle.ts` was not changed.
  - Non-finite clocks are excluded. A NaN or infinite reading counts as no time under Effective_Time, so with a finite `t1` later than `settledAtMs` and `t2` = +Infinity, one step stays at `settledAtMs` and two steps stay at `t1`.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 5.1 (Implement the Event_Reducer).
- Built: the pure `src/background/events.ts`. `reduceEvent` settles first, then applies one event. Reports manage Tab_Entries and abandon a running session. Demo mode shortens a focus session when it starts. Settings changes are all-or-nothing on `rateOverrides`. `set-signal` works only in demo mode. Added `PartialSettingsMessage`, which the design names but does not define. The reducer also guards bad tab ids and non-finite or unknown override fields itself. Added example tests in `tests/background/events.test.ts` and the `eventArb` and `eventSequenceArb` generators in `tests/background/arbitraries.ts`.
- Counterexamples and bugs: None. Tests have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 6.1 (Implement the Message_Validator).
- Built: the pure `src/background/messages.ts` with its own structural `Sender` interface and `validateMessage(message, sender, extensionId)`, which returns an `Event` or `null`. It imports only types from `./events`, `../engine` and `../intent`; the EngineConfig field list is a local object whose mapped type makes the compiler reject a missing or extra field. The whole check runs inside a try/catch, so throwing getters and revoked proxies give `null`. Example tests are in `tests/background/messages.test.ts`. `tests/background/arbitraries.ts` gained `messageArb` (well-formed, extra-field and junk messages), `senderArb` (top-frame tabs, extension pages, wrong senders and junk), their parts, `acceptedMessageArb` and `TEST_EXTENSION_ID`.
- Decisions:
  - A plain object has prototype `Object.prototype` or `null`, as in `repairState`. A message is also rejected when it has a symbol key, a non-enumerable field or an accessor. The validator reads property descriptors and never runs a getter.
  - A report's tab id must be a safe integer of 0 or more, the same test the reducer uses. Requirement 9.1 says only "integer". The validator does not check the sender's `id` on a report.
  - A Control_Message's sender must have no `tab` field, or `tab` equal to `undefined`. `tab: null` is rejected. An empty `extensionId` accepts nothing.
  - `update-settings` accepts an empty `rateOverrides` object, which resets the overrides. Whether the overrides pass `validateConfig` is left to the reducer.
  - `-0` becomes `0` in `tabId` and `signal`, and the Event holds fresh copies of every value.
- Counterexamples and bugs: None. Tests, lint and type-check have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 4.3 (Write property test for stale tabs (Property 3)).
- Built: Property 3 tests in `tests/engine/settle.property.test.ts`. They check that a tab that stops reporting drains the signal only until 25 s of real time after its last report, and that the rest of the interval refills as away time. Gaps run up to ten years, with demo mode on and off.
- Counterexamples and bugs: None found by reasoning. The tests have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 5.2 (Write property test for the signal staying in range (Property 1)).
- Built: `tests/background/events.property.test.ts` with Property 1. For any valid starting state and any event sequence, every state `reduceEvent` returns has a finite signal from 0 to 100 and satisfies the stored-state shape of Requirement 1. The sequences include NaN, infinite and backward clock readings and set-signal messages with any number.
- Counterexamples and bugs: None found by reasoning. The tests have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 6.2 (Write property test for total repair and validation (Property 8)).
- Built: `tests/background/messages.property.test.ts` with seven Property 8 tests, 200 runs each.
  - `repairState` on `junkValueArb` and any `clockArb` reading returns a state that satisfies Requirement 1, and repairing that result again at another clock reading gives an equal new object.
  - The same holds for valid states where the whole state, `settings`, `rateOverrides`, `tabs`, one Tab_Entry or `focus` is replaced by a hostile object: a throwing getter, a proxy whose every trap throws, a revoked proxy, a transparent proxy, a symbol key, a non-enumerable field or a foreign prototype.
  - Repairing a state from `storedStateArb` returns an equal new object (Requirement 2.12).
  - `validateMessage` on `messageArb`, with any sender (including hostile senders) and any extension id value, returns `null` or a well-formed Event: exact fields per kind, never `tick` or `focus-end`, a safe non-negative `tabId`, a known intent, a boolean `visible`, one or more known settings of the right types, and a finite `signal` from 0 to 100 that is never `-0`. The message is left unchanged.
  - Hostile well-formed messages, with the hostile part at the top or in `settings`, give `null` and no getter on the message runs. A transparent proxy is the only hostile kind allowed to pass, since it cannot be told apart from a plain object.
  - Extra-field and junk messages give `null` from any sender, and a well-formed message from a sender that may not send it gives `null`.
- Counterexamples and bugs: None found by reasoning. The tests have not yet been run. Requirement 9.6 (a rejected message leaves the stored state unchanged) is a service-worker rule. This file checks only the pure part: the validator returns `null` and does not mutate the message. Task 8.2 covers the write.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 4.4 (Write property test for no viewing tabs (Property 4)).
- Built: Property 4 tests in `tests/engine/settle.property.test.ts`. They check that the settled signal never falls when every tab is stale or there are no tabs (with any clock reading, demo mode, gaps past the 365-day cap and focus completion), and when the clock reading lets no time pass, whatever the tabs (200 runs each).
- Counterexamples and bugs: None found by reasoning. The tests have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 5.3 (Write property test for the focus bonus (Property 6)).
- Built: Property 6 tests in `tests/background/events.property.test.ts`. They generate event sequences that hit each session's end exactly and check three things: the focus bonus is applied only on the step that completes a running session (compared against a run without the session), a Viewing report before the end leaves the session abandoned, and each session completes at most once. A fixed-seed coverage check confirms the generator reaches these cases (200 runs each).
- Counterexamples and bugs: None found by reasoning. The tests have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 4.5 (Write property test for an added passive viewer (Property 5)).
- Built: two Property 5 tests in `tests/engine/settle.property.test.ts`, 200 runs each:
  - Added viewer: a state and the same state with one extra `passive` Tab_Entry. The new tab id can be small, any 31-bit number or above 2^32, and its `lastReportMs` is 0 to a week before `settledAtMs`, including the stale-limit edges. Settling both to the same clock reading gives a signal with the viewer no higher than without it, within the 1e-9 Tolerance, and the same focus session. The clock readings include the split points, the Session_End, short and two-week gaps, backward jumps, NaN and infinities.
  - Tab order: a state is padded with tabs whose ids are above 2^32 and then rebuilt with its tabs in a shuffled order. Both orders settle to exactly equal states for any clock reading.
- Design reading: Property 5 is stated over `settle` alone, not over event histories, so no `reduceEvent` test was needed. Adding a Tab_Entry directly is not a report event, so a running session is not abandoned, and both runs get the bonus at the same Session_End.
- Why the property holds: the Session_End is a split point in both runs, and the extra split at the viewer's window end does not change the result within one context. Within one context, two clamped steps equal one step, and the cap extension is linear. On each part, the passive step is no higher than the intentional or away step from the same signal. Each step and the bonus `min(100, s + focusBonus)` never decrease when the starting signal rises, so by induction over the parts the run with the viewer ends no higher.
- Test domain: the extra split changes how part lengths round, so, as in Property 2, the signal comparison runs only when every time involved is in [2^40, 2^41) ms. In that range the subtractions are exact. Non-finite clock readings are kept. Outside the range, the differences in rounding can be larger than the Tolerance at the 10000x demo multiplier. That comes from floating point, not from a fault in the Settler.
- Tab order note: tab ids below 2^32 - 1 are array-index keys, which JavaScript always lists in ascending order. Reordering only those ids would test nothing, so the order test adds ids above 2^32, which keep their insertion order.
- Counterexamples and bugs: None found by reasoning. The tests have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 5.4 (Write property test for hidden reports (Property 11)).
- Built: Property 11 in `tests/background/events.property.test.ts`. It checks that handling a hidden or untracked report and then settling to any later time never gives a lower signal than settling the same state to that time without the report. The states include running focus sessions, and every clock time is kept in [2^40, 2^41) ms, where the subtractions are exact. A seeded check confirms that some generated reports remove a tab that would have drained, so the signal comes out higher (200 runs each).
- Counterexamples and bugs: None found by reasoning. The tests have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 5.5 (Write property test for per-tab reports (Property 12)).
- Built: Property 12 in `tests/background/events.property.test.ts`, 200 runs each.
  - The generator draws any valid state, often with a running session. Three in four reports are Viewing reports; the rest are hidden or untracked. Tab ids are mostly the state's own tabs, plus the shared few ids and the invalid ids -1, 1.5 and NaN. Clock readings are a step after `settledAtMs`, or a backward, NaN or infinite reading.
  - Each result is compared with `settle(state, nowMs)`. Version, `settledAtMs`, signal (exactly) and settings must equal the settled state's. Every Tab_Entry other than the sender tab's must equal the settled state's, so only the Settler's pruning can remove one.
  - A Viewing report must set the sender tab's entry to its intent and the Effective_Time. It abandons the session when that is still running after settling, and otherwise leaves the settled session unchanged.
  - Any other report must remove the sender tab's entry and leave the settled session unchanged. A report with an invalid tab id must give exactly the settled state.
  - A seeded check confirms the generator reaches cases that keep another tab, replace the sender's existing entry and abandon a session.
- Design reading: the design states Property 12 for Viewing reports only. Requirement 10.3 covers every Page_Report, so hidden and untracked reports are included too.
- Counterexamples and bugs: None found by reasoning. The tests have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 5.6 (Write property test for settings changes (Property 13)).
- Built: Property 13 in `tests/background/events.property.test.ts`, three tests at 200 runs each.
  - Single change: any valid state (often with a running session), a change from `settingsChangeArb` or one that only toggles demo mode, handled a clock step after `settledAtMs` or at a backward, NaN or infinite reading. Each result is compared with `settle(state, nowMs)`, which settles with the old settings. When the message's `rateOverrides` fail `validateConfig` after `createConfig`, the result must equal the settled state exactly. Otherwise it must equal the settled state with every field the message holds set, every omitted field kept, and the overrides replaced as a whole.
  - Sequence: a running session and up to 20 settings changes, half of them demo-mode toggles, a clock step apart. After every change, the session's `startedAtMs` and `lengthMs` equal the starting ones, whether it is still running or settling has completed it.
  - A seeded check confirms the generators reach rejected overrides, accepted override replacements and demo-mode toggles while a session is still running.
- Counterexamples and bugs: None found by reasoning. The tests have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 5.7 (Write property test for set-signal (Property 14)).
- Built: Property 14 in `tests/background/events.property.test.ts`, two tests at 200 runs each.
  - The generator draws any valid state (often with a running session) with demo mode forced on or off, a finite signal from 0 to 100 from `signalArb` (stage boundaries over-represented), and a clock reading a step after `settledAtMs` or a backward, NaN or infinite one.
  - Each result is compared with `settle(state, nowMs)`. With demo mode on it must equal the settled state with only the signal set to the message's value, so tabs, focus, settings, version and `settledAtMs` are the settled ones (Requirement 11.5). With demo mode off it must equal the settled state exactly, signal included (Requirement 11.6). The response is `{ ok: true }` with the same state.
  - A seeded check confirms the generator reaches demo-on cases where the new value differs from the settled signal, and demo-off cases where the ignored value differs from it.
- Design reading: the property covers only in-range values, as the design states and as the Message_Validator enforces. Out-of-range and non-finite values in demo mode are already covered by Property 1.
- Counterexamples and bugs: None found by reasoning. The tests have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.
## 2026-12-03

- Spec and task: `extension-shell`, task 6.3 (Write property test for deterministic replay (Property 7)).
- Built: three Property 7 tests in `tests/background/events.property.test.ts`, 200 runs each.
  - Worker path: a valid state and up to 30 inputs with non-decreasing clock readings, sometimes starting up to a week before `settledAtMs`. Most inputs are well-formed messages from a sender allowed to send them (`acceptedMessageArb`); the rest are any message from any sender (`messageArb`, `senderArb`) or a `tick` or `focus-end` alarm. Each input is handled as the worker does: `validateMessage`, then `repairState` of the stored JSON, then `reduceEvent`, and the result is written back through a JSON round trip. A rejected message writes nothing. Replaying the same scenario twice, with an unrelated replay in between, and interleaved step by step with that unrelated replay, must give strictly equal storage and per-input results. The final stored state must also equal reducing the accepted Events in memory with no storage in between. The starting state and the inputs must be unchanged afterwards.
  - Reducer path: the same checks for `reduceEvent` alone over `eventSequenceArb`. Along the sequence, settling a structured clone equals settling the state, and repairing the state's JSON round trip gives the state back.
  - A seeded check confirms the generated replays both accept and reject messages and move the signal.
- Design reading: "computes its result from its arguments only" was tested as observable behaviour: equal arguments give equal results, whatever ran before or in between. A hidden dependency on the real clock or `Math.random` would only show up if it changed a result. The lint rules from task 1 forbid those globals in these modules.
- Counterexamples and bugs: None found by reasoning. The tests have not yet been run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 7 (Checkpoint - Ensure all tests pass). The agent could not run commands, so the checkpoint was done as a static review. The operator still has to run `npm install`, `npm test` and `npm run lint`.
- Built: no new code. Reviewed `src/platform/*.ts`, `src/engine/state.ts`, `src/engine/settle.ts`, `src/engine/index.ts`, `src/background/events.ts`, `src/background/messages.ts`, every test and arbitraries file under `tests/platform/`, `tests/engine/` (state, settle, arbitraries, index) and `tests/background/`, plus `package.json`, `tsconfig.json`, `eslint.config.js`, `.prettierrc`, `vitest.config.ts` and the engine and intent modules they import. The checks covered:
  - strict TypeScript, including `noUncheckedIndexedAccess`;
  - import paths and exported names;
  - unused imports and variables;
  - the ESLint restrictions on `src/engine/` and `src/background/events.ts` and `messages.ts`;
  - fast-check 4.11 API use;
  - lines longer than Prettier's 100-character limit;
  - every example test in these files, worked through by hand against the code.
- Counterexamples and bugs:
  - `parseOverrides` in `src/background/messages.ts` copied override values unchanged. `validateMessage`'s doc comment says `-0` becomes `0` in an accepted Event. It now applies `noNegativeZero`, as the `tabId` and `signal` paths already did. The reducer already removed `-0`, so the stored state was never affected.
  - Not fixed, environment only: `@types/chrome` is not in `node_modules` and `package-lock.json` does not list it. `tsc` fails with "Cannot find type definition file for 'chrome'" until `npm install` runs. The Chrome signatures that `src/platform/` relies on could not be checked against the installed `.d.ts`.
  - No other problems found. The only lines over 100 characters are comments, which Prettier does not wrap.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 8.1 (Implement the service worker wiring).
- Built: `src/background/worker.ts` with `startWorker(platform)`, which registers all four listeners synchronously and runs every event through one promise queue (read, repair, validate, reduce, write, update the `focus-end` alarm, respond). Storage and alarm failures are contained, and nothing is kept in memory between events. `src/background/service-worker.ts` is the build entry and calls `startWorker(chromePlatform())`.
- Counterexamples and bugs: None; not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 9.1 (Implement the Signal_Reading builder).
- Built: `src/content/shared/reading.ts`, whose pure `buildReading` settles the stored state and returns the signal, its stage and a 0..1 progress through that stage from `STAGE_THRESHOLDS`, with example tests.
- Counterexamples and bugs: the task's example "80 gives stage 1 progress 0" contradicted `stageForSignal` (80 is stage 0, progress 1). The test follows the real thresholds and checks that 79.999 gives stage 1 with progress near 0 instead.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 10.2 (Write the manifest and its test).
- Built: `public/manifest.json` (Manifest V3, permissions `storage` and `alarms` only, module service worker `service-worker.js`, `content/tv.js` for the YouTube hosts and `content/phone.js` for the x.com, twitter.com and instagram.com hosts in `TRACKED_HOSTS`, top frame only, `document_idle`, icons at 16, 32, 48 and 128 px), and `tests/public/manifest.test.ts`, which checks it against `package.json` and `TRACKED_HOSTS`.
- Counterexamples and bugs: None; not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 11.1 (Implement the icon script).
- Built: `scripts/icons.mjs` (only `node:zlib`, `node:fs`, `node:path` and `node:url`; run with `npm run icons`), which draws four rising green reception bars and writes reproducible RGBA PNGs at 16, 32, 48 and 128 px to `public/icons/`. Also `scripts/icons.d.mts` and a test that checks PNG structure, CRCs, transparency and byte-identical output.
- Counterexamples and bugs: None; not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 11.2 (Implement the dist check).
- Built: `scripts/dist-check.mjs` (Node built-ins only). It reports content bundles that contain `import`/`export` or `import(`; any bundle that contains `eval(`, `new Function`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource` or `sendBeacon`; missing files named in the manifest; and permissions other than exactly `storage` and `alarms`. Also `scripts/dist-check.d.mts` and fixture-folder tests.
- Counterexamples and bugs: None; not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 8.2 (Write integration tests for the service worker with the fakes).
- Built: `tests/background/worker.test.ts`, 13 example tests that drive `startWorker(fakePlatform())`. They cover:
  - each listener working when fired right after `startWorker` returns;
  - install with empty storage writing the fresh state and creating `tick` at 0.5 minutes;
  - startup keeping a stored state's signal, tabs, focus and settings, dropping an unknown field and leaving an existing `tick` alarm alone;
  - two reports delivered without awaiting both reaching storage;
  - rejected messages (a control message from a tab, a report from a sub-frame, `null`) getting `{ ok: false }` with no write and no alarm change;
  - an accepted message's state equalling the stored state;
  - `start-focus` setting `focus-end` at the Session_End, and `cancel-focus` clearing it;
  - `focus-end` after the Session_End applying the bonus once (30 + 25 refill + 40 = 95), with no second bonus from a repeated `focus-end` or a later `tick`;
  - an unknown alarm changing nothing;
  - forced read and write failures giving `{ ok: false }` (no `focus-end` after a failed write) and the next event succeeding;
  - a failed install read still creating `tick`;
  - `runtime.sent` staying empty;
  - a second worker over the same `FakeStorage` continuing from storage alone.
- Queue draining: install, startup and alarm events have no response, so the tests await a `flush()` helper (`setTimeout(resolve, 0)`). The Fakes and the worker use only promises, so one macrotask turn runs every queued job. A trailing `get-state` message would also work, but it writes, which would break the "no write" checks.
- Counterexamples and bugs: None found by mentally running each test against `worker.ts` and the Fakes. `worker.ts` was not changed. Not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `extension-shell`, task 9.4 (Implement the page environment and the Reading_Source).
- Built: `src/content/shared/page.ts` with the `PageEnv` interface. `browserPage()` is the only content code that touches `document`, `window` and `location`. It replaces `setInterval` and `clearInterval` with `repeat()`, which returns a cancel function, so the DOM and Node timer handle types never clash. Also `src/content/shared/reading-source.ts`: it reads and repairs `state` on start and on local `state` changes, recomputes every 250 ms only while visible, and takes the Classification as a getter. Tests use a reusable `FakePage` and fake timers.
- Counterexamples and bugs: None; not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 11.4 (Implement the release zip script).
- Built: `scripts/zip.mjs`, a dependency-free zip writer behind `npm run zip`. It packs `dist/` into `release/bad-reception-<version>.zip` with sorted root-level entries and a fixed timestamp, so the output is reproducible. Also `scripts/zip.d.mts` and a test that reads the archive back and checks names, contents and CRCs.
- Counterexamples and bugs: None; not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 9.2 (Write property test for content and stored projections agreeing (Property 9)).
- Built: `tests/content/shared/reading.property.test.ts`, which checks that `buildReading`'s signal and stage equal what the service worker stores on a tick (and settle) at the same moment. This holds for any stored state read back through JSON and `repairState`, and after any event sequence.
- Counterexamples and bugs: None; not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 9.5 (Implement the reporter).
- Built: `src/content/shared/report.ts` with `startReporter(platform, page, onContextInvalidated)`, returning a `Reporter` with `classification()` and `stop()`, plus `URL_POLL_MS` (250) and the `ReportMessage` type. It keeps one `TabState` fed through `reduceTab` and sends `{ type: 'report', intent, visible }` at these points:
  - on start;
  - when the 250 ms URL poll (visible only) sees the `TabState` change;
  - on `visibilitychange`, after re-checking the URL;
  - on `pagehide`, with `visible` false and both timers stopped;
  - on `pageshow` with `persisted` true;
  - every `HEARTBEAT_MS` while visible.
- Context invalidation: a missing `runtime.id`, or a sync throw or rejection whose message matches "Extension context invalidated" (any case), stops every timer and listener and calls the callback once. Any other failure drops that one report. Tests are in `tests/content/shared/report.test.ts`.
- Decisions: a synchronous throw from `sendMessage` is classified by its message, the same as a rejection, so only an invalidated-context throw stops the reporter. An error thrown by `onContextInvalidated` is swallowed so it cannot become an uncaught error. Running the Effects_Hook cleanup (Requirement 12.10) is left to the callback that task 9.6 passes in.
- Counterexamples and bugs: None; not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `extension-shell`, task 9.3 (Write property test for stage progress (Property 10)).
- Built: Property 10 tests in `tests/content/shared/reading.property.test.ts`. They check that `stageProgress` is in 0..1, matches the stage-bounds formula (0 at stage 5), and never goes back as the signal falls. The states have no tabs and are read at `settledAtMs`.
- Counterexamples and bugs: None; not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 9.6 (Implement the effects hook and the content-script start function).
- Built: `src/content/shared/mount.ts` with `Mode` (re-exported from `src/intent/`, so there is one definition), the `EffectsHook` interface from the design and `mountEffects`, which touches nothing and returns a no-op cleanup. Also `src/content/shared/start.ts` with `startContentScript(mode, platform, page, hook = mountEffects)`. It starts the reporter, then the Reading_Source with the reporter's `classification` getter, then calls the hook once. It returns a `ContentScript` handle whose `stop()` does the same teardown as invalidation. Tests are in `tests/content/shared/start.test.ts`.
- Decisions:
  - The reporter can report a dead context while `startReporter` is still running (for example, `runtime.id` is already missing). In that case neither the Reading_Source nor the hook is started, so there is nothing to clean up and nothing throws.
  - Teardown runs once, on whichever of invalidation and `stop()` comes first. It stops the reporter and the Reading_Source and runs the hook's cleanup at most once, and an error thrown by the cleanup is swallowed. A cleanup returned after the end came while the hook was running still runs once.
  - The optional `hook` parameter lets tests pass a spy; the entries use the default.
- Counterexamples and bugs: None; not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 10.1 (Create the two content-script entries).
- Built: `src/content/tv/index.ts`, which calls `startContentScript('tv', chromePlatform(), browserPage())`, and `src/content/phone/index.ts`, which makes the same call with `'phone'`. Each entry has a one-line comment, three imports and the single call, with no exports and no other logic. The design does not ask for a double-injection guard, so none was added.
- Counterexamples and bugs: None. Lint, type-check and the build have not yet been run in this session.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 11.3 (Implement the Vite build).
- Built: `scripts/build.mjs`, which calls Vite's `build()` three times with `configFile: false` into `dist/`: the service worker as one ES module (`service-worker.js`, this pass empties `dist/` and copies `public/`), then `content/tv.js` and `content/phone.js` as self-contained IIFE bundles with `inlineDynamicImports`. All passes target `chrome120`, with no minify, no source maps and no modulepreload polyfill, and define `process.env.NODE_ENV` as `"production"`. Without `--watch` the passes run in order, then `checkDist(dist)` runs and any build error or problem sets exit code 1. With `--watch`, `dist/` is deleted once and the three passes run concurrently in Vite watch mode with `emptyOutDir: false`, so one pass's rebuild cannot wipe the others' bundles. Added `build` and `dev` scripts to `package.json`. The `vite` devDependency stays at `^6.3.0`: the installed vite is 6.4.6 (the only copy in the lockfile), and vitest 3.2.7 accepts `^5 || ^6 || ^7`.
- Counterexamples and bugs: None; not yet run.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook asked for this entry), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `extension-shell`, task 12 (Check purity and portability).
- Built:
  - `tests/source-scan.ts`: `stripComments(source, blankStrings)`, which removes `//` and block comments while respecting string and template literals (optionally blanking their contents), and `importSpecifiers(source)`. Doc comments in `src/` name the APIs a module avoids (for example `chrome.runtime.id` in `src/content/shared/report.ts`), so a raw-text scan would give false positives.
  - `tests/background/portability.test.ts`: scans the code of `src/background/events.ts` and `src/background/messages.ts` for `chrome`, `document`, `window`, `setTimeout`, `setInterval`, `performance`, `Date.now`, `export default` and `any` in a type position, and checks every import specifier against `platform/`, `content/` and `popup/`. A self-check confirms the stripper hides comment text but still finds real code.
  - `tests/platform/chrome-boundary.test.ts`: lists every `.ts` file under `src/` recursively and fails if any file outside `src/platform/` uses `chrome.`, `chrome?.` or `chrome[` in code. It also checks that the pattern does find the use in `src/platform/storage.ts`, so the scan is not vacuous.
  - `tests/content/shared/index.test.ts`: asserts `globalThis` has no `chrome`, `document` or `window`, then calls `repairState`, `settle`, `validateMessage`, `reduceEvent` and `buildReading` once each.
  - `tests/engine/index.test.ts` was not changed: its scan uses `readdirSync` on `src/engine/`, so `state.ts` and `settle.ts` are already covered, and a search found none of its forbidden patterns in either file.
- Counterexamples and bugs: none found by reading. No `src/` file violates the new scans; the only `chrome.` text outside `src/platform/` is a comment in `report.ts`. The tests were written without running them (file tools only), so they still need `npm test` and `npm run lint`.
- Kiro features used: specs (`extension-shell` tasks, requirements 15.8 and 19), steering (tech, structure, product, accessibility), hooks (PostTaskExec build-log hook), sub-agents (task run by a spec-task sub-agent).

## 2026-12-03

- Spec and tasks: `extension-shell`, tasks 1 to 12 (summary entry for task 13).
- Built:
  - `src/platform/`: `storage.ts`, `alarms.ts`, `runtime.ts` and `index.ts`, with the real adapters, the Fakes (`FakeStorage`, `FakeAlarms`, `FakeRuntime`, `FakeClock`), `chromePlatform()` and `fakePlatform()`.
  - `src/engine/state.ts`: the Stored_State types, `freshState`, `repairState` and `activeConfig`.
  - `src/engine/settle.ts`: the Settler.
  - `src/background/`: `events.ts` (Event_Reducer), `messages.ts` (Message_Validator), `worker.ts` (`startWorker`) and `service-worker.ts` (build entry).
  - `src/content/shared/`: `page.ts`, `reading.ts`, `reading-source.ts`, `report.ts`, `mount.ts` and `start.ts`. Entries `src/content/tv/index.ts` and `src/content/phone/index.ts`.
  - `public/manifest.json`.
  - `scripts/`: `icons.mjs`, `dist-check.mjs`, `build.mjs` and `zip.mjs`, with `.d.mts` declarations for the scripts the tests import.
  - Tests: example and integration tests under `tests/platform/`, `tests/engine/`, `tests/background/`, `tests/content/shared/`, `tests/public/` and for the scripts, purity and portability scans, and property tests for all 14 design properties.
- Decisions:
  - Effective_Time is the later of the clock reading and `settledAtMs`. A non-finite clock reading means no time passes.
  - The Stale_Limit is 25 s of real time and is not scaled by demo mode.
  - Focus completion is applied at the Session_End when it falls inside the settled interval, at `settledAtMs` when the session ended earlier, and at the settle time when it ends exactly then.
- Deviations from the design and spec:
  - Content code takes a `PageEnv` argument (`src/content/shared/page.ts`). Its `repeat()` returns a cancel function in place of `setInterval` and `clearInterval`.
  - `src/background/service-worker.ts` and `src/content/shared/start.ts` are separate entry modules; the design put the wiring in the entries.
  - The structural `Sender` type is declared in `src/background/messages.ts` and kept out of `src/platform/`, so the validator imports nothing from the platform.
  - `tsconfig.json` gained the `DOM` lib and the `chrome` types.
  - `settle` extends a step past `advanceSignal`'s 365-day cap linearly from the capped step, a departure from "`advanceSignal` once per part" (Requirement 3.2).
  - The Reading_Source takes the Classification as a getter.
  - When the extension context is already dead at start, `startContentScript` does not call the Effects_Hook. This is an edge case of Requirement 14.2, which says the hook is called once on start.
  - The task 9.1 example "80 gives stage 1 progress 0" was wrong: 80 is stage 0 with progress 1. The test follows the real thresholds.
  - Property 2 and several other property tests that compare split and unsplit settling restrict clock times to [2^40, 2^41) ms. Requirement 3.7's 1e-9 Tolerance cannot hold for arbitrary float clock values of very different sizes. Spec follow-up: Requirement 3.7 should bound the clock range or use a tolerance relative to the magnitudes.
  - The task 7 static review fixed one bug: `-0` in override values in `src/background/messages.ts`.
- Counterexamples and bugs: no fast-check runs happened in this session, because the agents could not run commands, so fast-check found no counterexamples. Two bugs were found by reasoning: the 365-day cap making split settling differ from whole settling, and the `-0` override values.
- Verification status: `npm install`, `npm run icons`, `npm test`, `npm run lint`, `npm run build` and `npm run zip` have not been run yet. Operator tasks 14 to 18 remain open.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostTaskExec build-log hook), sub-agents (orchestrated spec task execution), property-based testing from the spec's correctness properties.

## 2026-12-03

- Spec and task: `extension-shell`, task 11.2 (fix after operator test run).
- Built: corrected the expected message in the dist-check module-construct test.
- Counterexamples and bugs: the test expected "contains import or export statement" while the script reports "contains an import or export statement"; the test's wording was wrong and was fixed, the script is unchanged.
- Kiro features used: specs, steering, hooks (PostTaskExec build-log hook), sub-agents.

## 2026-12-03

- Spec and task: `extension-shell` task 6.2 (fix after operator test run).
- Built: hostile senders are now generated as plain recipes and built inside each property. In `tests/background/messages.property.test.ts`, `hostileSenderArb` and `anySenderArb` were replaced by `senderSpecArb` (a tagged union of a plain `Sender` or a `HostileRecipe`, weights 3:1 as before) and `buildSender`, which each predicate calls. A comment above the recipe types states the rule: hostile objects are built inside the predicate, never returned from an arbitrary.
- Counterexamples and bugs: three Property 8 tests threw during generation because `hostileSenderArb` returned revoked and throwing proxies from a `.map()`, and fast-check's `cloneMethod` `in` check on every generated value hit their traps ("Cannot perform 'has' on a proxy that has been revoked" and "hostile trap"). Fixed in the test generator. `validateMessage` is unchanged, all seven hostile sender modes are kept at the top level and in the nested `tab`, and no assertion was weakened. Counterexamples are now plain recipes, so fast-check can also stringify them safely in failure reports.
- Kiro features used: specs, steering, hooks (PostTaskExec build-log hook), sub-agents.

## 2026-12-03

- Spec and task: `extension-shell`, task 6.1 (fix after loading the real extension).
- Built:
  - `src/background/messages.ts`: `Sender` gains `documentLifecycle?: string`. A report sender now needs a `tab.id` and a `frameId` that are safe integers of 0 or more. Its Document_Lifecycle is read as an own data field without running a getter: absent or undefined counts as `active`, and an accessor, a non-string or an unknown string is rejected. The report is accepted when `frameId` is 0 and the lifecycle is `active`, or when the lifecycle is `pending_deletion` or `cached` (a Departing_Document, any `frameId`). A Departing_Document's report always gets `visible: false`, so it can only remove its tab's entry. `prerender` and an `active` sender in a non-zero frame are rejected. Message shape checks and Control_Message checks are unchanged. The doc comment invariants are updated.
  - `src/platform/runtime.ts`: `Sender` gains `documentLifecycle?: string`. It still fits `chrome.runtime.MessageSender`, and `worker.ts` passes the sender to the validator unchanged.
  - `tests/background/messages.test.ts`: examples for each accepted and rejected lifecycle and frame combination, the forced `visible: false`, the getter that must not run, and a negative or fractional `frameId`.
  - `tests/background/worker.test.ts`: an integration test that replays the real senders and checks the tab entry is removed and the signal refills afterwards, and a test that a viewing report from a departing document never adds an entry.
- Counterexamples and bugs:
  - The test suite did not find this bug. The operator found it by loading `dist/` in Chromium 159 through Playwright and logging the real message senders. The fakes had no `documentLifecycle`, and the generators never produced a non-zero `frameId` for a departing document.
  - Sender values: the YouTube page reported passive viewing from `{ tab: { id: 1869914194 }, frameId: 0, documentLifecycle: 'active' }`. After the tab navigated to example.org, the old document's hidden report arrived from the same tab id with `frameId: 3` and `documentLifecycle: 'pending_deletion'`, because Chrome had already swapped the tab's top frame.
  - Effect: the top-frame-only check rejected that report, so the tab entry stayed until the 25 s Stale_Limit and the signal kept draining after the user had left.
  - Fix: accept reports from Departing_Documents with any `frameId` and force them to count as not viewing (Requirements 9.1, 9.9, 9.10, 10.5).
- Kiro features used: specs, steering, hooks (PostTaskExec build-log hook), sub-agents, Playwright (operator-run browser check).

## 2026-12-03

- Spec and task: `extension-shell`, task 6.2 (Property 8 extended for departing documents) and task 5.4 (Property 11 tolerance).
- Built:
  - `tests/background/arbitraries.ts`: sender generators now carry `documentLifecycle`. `tabSenderArb` gives frame 0 senders with the field missing, `undefined` or `active`. The new `departingSenderArb` gives `pending_deletion` and `cached` senders with any safe frame id of 0 or more. `wrongSenderArb` gains `active` or unmarked senders in a non-zero frame, `prerender` in any frame, unknown lifecycle strings, non-string lifecycles, and departing senders with a bad tab or frame id. `senderArb` includes departing senders. In `acceptedMessageArb`, departing senders now send some of the reports. Every generated value is plain data.
  - `tests/background/messages.property.test.ts` (Property 8): new properties check that a departing sender's report becomes a report Event for its tab with `visible: false` and the message's intent. A Viewing report from an active top-frame sender keeps `visible: true`. Any report Event with `visible: true` came from a frame 0 sender whose lifecycle is missing, `undefined` or `active`. A `documentLifecycle` accessor, built inside the predicate from the existing recipe machinery, is rejected without its getter running. Hostile sender recipes and the wrong-sender cases also draw from departing senders. The Validates lines now read 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5.
  - `tests/background/events.property.test.ts`: Property 11 compares against a new `TOLERANCE = 1e-9`, as design.md requires. Every time in the test lies in the Exact_Clock_Range, so the subtractions are exact and only the multiplications round, by about 1e-13. Property 6 keeps `SIGNAL_TOLERANCE`. Requirement 10.5 at the reducer level is already covered by Property 12: a hidden report leaves no entry for its tab and every other tab is unchanged. A comment there says so.
- Counterexamples and bugs: none new from the suite. The departing-document bug was found by the real-extension check (see the task 6.1 fix entry above). The generators had no `documentLifecycle` before this change.
- Kiro features used: specs, steering, hooks (PostTaskExec build-log hook), sub-agents.

- Operator re-check for `extension-shell`: 503 tests pass, lint and build are clean, and in Chromium 159 navigating the tab away from a tracked page now removes its entry at once. Leaving by closing the tab and moving between tracked sites also behave correctly.

## 2026-12-03

- Spec and task: `reception-effects`, task 1 (Add lint rules for the effects modules).
- Built: two flat-config blocks at the end of `eslint.config.js`. The renderer block covers `src/content/tv/**/*.ts` and `src/content/phone/**/*.ts`, leaves out the two entries `tv/index.ts` and `phone/index.ts`, forbids imports of `platform`, `intent` and `shared/selectors`, and forbids the `chrome` global. The pure-module block covers the 21 pure files from the design's "Lint changes". It repeats those restrictions (allowing type imports from `intent`), forbids the DOM-using content modules, including sibling imports such as `./renderer` through two regex patterns, and forbids the globals `chrome`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance` and `crypto` and the properties `Date.now`, `performance.now` and `Math.random`. No existing block changed.
- Counterexamples and bugs: None.
- Kiro features used: specs, steering, hooks (PostTaskExec build-log hook), custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 2 (Implement knot curves, `readingForSignal` and the shared test arbitraries).
- Built:
  - `src/content/shared/curve.ts`: `Knot`, `Curve`, `CONTINUITY_STEP` (0.1), `curveAt` and `checkCurve`. `curveAt` clamps the signal to 0..100 with NaN as 100, is flat outside the knots, returns a knot's fraction exactly at that knot, interpolates linearly between knots (kept within the two fractions, so rounding cannot break monotonicity), clamps its result to 0..1 and never throws. `checkCurve` returns a list of `{ kind, index, message }` problems: empty curve, signals not strictly falling, fraction outside 0..1, falling fraction, slope above `CONTINUITY_STEP` (1e-12 slack for rounding), first fraction not 0, first knot above `STAGE_THRESHOLDS[0]`.
  - `src/content/shared/reading.ts`: `readingForSignal(signal)`; `buildReading` now returns `readingForSignal(settle(state, nowMs).signal)`. An in-range signal is passed through unchanged (`-0` included), so `buildReading`'s results are the same as before.
  - `tests/content/arbitraries.ts`: `signalArb`, `anySignalArb` (NaN, ±Infinity, out of range), `readingArb` (consistent and mismatched-stage), `anyReadingArb`, `seedArb`, `finiteTimeArb`, `timeArb`, `boxArb`, `anyBoxArb`, `boxListArb`, `anyBoxListArb`, `wantedSequenceArb`, `useSequenceArb`, `stringArb` and a re-export of `PROPERTY_RUNS`. Every generated value is plain data. `BoxValue` mirrors the design's `Box`, since `layout.ts` does not exist yet.
  - Example tests in `tests/content/shared/curve.test.ts` and `readingForSignal` examples in `tests/content/shared/reading.test.ts`.
- Counterexamples and bugs: None. Tests and lint have not been run.
- Kiro features used: specs, steering, hooks (PostTaskExec build-log hook), sub-agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 3.1 (Implement the TV_Look).
- Built: `src/content/tv/look.ts` with `TvLook`, `TV_MAX`, the normal and calm `TV_KNOTS` tables and `tvLook`, plus example tests in `tests/content/tv/look.test.ts`. It follows the design table with no deviations. Two extra exports, `TV_QUANTITIES` and `TV_ANIMATED_QUANTITIES`, list the quantities for the property tests.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents (spec-task-execution subagents run in parallel).

## 2026-12-03

- Spec and task: `reception-effects`, task 3.2 (Implement the Phone_Look).
- Built: `src/content/phone/look.ts` with `PhoneLook`, `PHONE_MAX`, `PHONE_KNOTS` and `phoneLook`, plus example tests in `tests/content/phone/look.test.ts`. `blockSizePx` is `2 + round(10 × pixelation)`, and 0 when pixelation is 0. `postDelayMs` is always 0, because the delayed posts are left out.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents (spec-task-execution subagents run in parallel).

## 2026-12-03

- Spec and task: `reception-effects`, task 4.1 (Implement the Schedules).
- Built: `src/content/shared/schedule.ts` with `hash32`, `unit`, `dutySchedule`, `rollSchedule`, `figureSchedule`, `noiseTick` and the run helpers `dutyRuns`, `rollRuns` and `figureRuns`, plus example tests in `tests/content/shared/schedule.test.ts`.
- Deviations from the design:
  - Slot lengths and on-parts are rounded to whole milliseconds, so every on and off run is exactly 500 ms or longer.
  - The slot length is capped at 2^40 ms, so shares very close to 0 or 1 snap to 0 or 1.
  - The roll rate is clamped to 6 per minute and the figure rate to 2 per minute.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents (spec-task-execution subagents run in parallel).

## 2026-12-03

- Spec and task: `reception-effects`, task 5.1 (Implement the Flash_Guard).
- Built: `src/content/shared/flash-guard.ts` with `startGuard`, `guardStep` and `fadeOpacity`, plus example tests in `tests/content/shared/flash-guard.test.ts`. A time that goes backwards or is not finite holds a requested change.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents (spec-task-execution subagents run in parallel).

## 2026-12-03

- Spec and task: `reception-effects`, task 7.1 (Implement the Bitmap_Font glyph table and the Messages).
- Built: `src/content/shared/messages.ts` and `src/content/shared/bitmap-font.ts`, plus example tests in `tests/content/shared/bitmap-font.test.ts`. The font has 96 glyphs of 9 rows, with the baseline on row 6 and descenders on rows 7 and 8, and a hollow box as the replacement glyph. `textBitmap` looks glyphs up by code point. The glyph table is excluded from Prettier with a `prettier-ignore` comment.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents (spec-task-execution subagents run in parallel).

## 2026-12-03

- Spec and task: `reception-effects`, task 9.1 (Implement the slew function).
- Built: `src/content/shared/displayed.ts` with `SLEW_RATE` (50), `BURST_ONSET_RATE` (400), `EASE_MS` (2000) and `slewSignal`, which clamps both signals through the engine's `sanitiseSignal`, counts a non-finite or negative elapsed time as 0, moves by at most `rate × elapsed / 1000` and never overshoots the target. Example tests in `tests/content/shared/displayed.test.ts`.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 9.2 (Implement the Antenna_Controller).
- Built: `src/content/shared/antenna-controller.ts` over the engine's `newVisit` and `useAntenna`. A use during a running Burst is ignored, as the design says. Two additions to the design: a use with a non-finite time, or one before the latest Burst start, is also ignored. Example tests in `tests/content/shared/antenna-controller.test.ts`.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 10.1 (Implement the Hiss gain and the Calm_Flag).
- Built: `src/content/shared/hiss-gain.ts` with `HISS_MAX` (0.3) and `hissGain`, and `src/content/shared/calm.ts` with `calmFlag`, with example tests for each.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 11.1 (Implement the layout functions).
- Built: `src/content/shared/layout.ts` with `Box`, `intersects`, `containRect`, `placeAntenna`, `placeIndicator`, `cutAround` and `viewportScreenBox`. Empty, negative-sized and non-finite boxes never make them throw. Example tests in `tests/content/shared/layout.test.ts`. `tests/content/arbitraries.ts` now imports `Box` from `layout.ts` as a type, so `BoxValue` is the real `Box`.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 12.1 (Implement the image-reveal timing).
- Built: `src/content/phone/reveal.ts` with `revealCoverPx`, `RevealTracker`, `noteVisible` and `pruneDone`. Each image key is revealed at most once per Visit, and at most 24 reveals are active at a time. Example tests in `tests/content/phone/reveal.test.ts`.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 3.3 (Write property test for total, in-range looks (Property 2)).
- Built: `tests/content/looks.property.test.ts`, which checks both `tvLook` and `phoneLook` over any reading, including NaN and ±Infinity signals. Frozen copies of the readings are built in the test body, not returned from a generator.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 4.2 (Write property test for deterministic, slow schedules (Property 7)).
- Built: `tests/content/shared/schedule.property.test.ts` with four checks: the same arguments give the same answer and runs; a parameter of 0 is quiet at every time; no more than 3 changes in any 1 s window; inner duty runs last at least `MIN_RUN_MS` and rolls last exactly `ROLL_MS`.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 6.1 (Implement noise generation).
- Built: `src/content/shared/noise.ts`, which draws grey values from 56 to 150, mixes each pixel 70/30 with its left neighbour plus a per-line level, and adds a procedural figure that only biases values inside the grey range. Example tests in `tests/content/shared/noise.test.ts`.
- Deviation: `noiseFrame` returns `{ width, height, data }` rather than a bare `Uint8ClampedArray`.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 8.1 (Implement colours, palettes, the test card layout and the sign-off timeline).
- Built:
  - `src/content/shared/colour.ts` and `src/content/shared/palette.ts`.
  - `src/content/tv/test-card.ts`: an original 4 × 3 tile card with gratings, five muted colour blocks, an 8-step grey wedge, a framed line drawing of a small TV with rabbit ears, and a caption on a dark plate.
  - `src/content/tv/sign-off.ts`: static from 0 to 1000 ms, the slate until 3500 ms, then the card. The slate carries a mast-and-arcs emblem.
  - Example tests for each.
- Deviations:
  - The card uses card white #EEF0DC instead of phosphor white, because phosphor white's saturation is about 0.56, above the card palette's 0.5 limit.
  - The red and cyan chroma-split masks are not listed in `ALL_COLOURS`, because they only carry video colour.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 9.4 (Implement the Effects_Model).
- Built: `src/content/shared/effects-model.ts` with `startModel`, `modelFrame` and `modelUse`, and example tests in `tests/content/shared/effects-model.test.ts`.
- Addition to the design: once a Burst is 250 ms old, the displayed signal snaps to exactly 100, so float rounding cannot leave it just under.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 5.2 (Write property test for the Flash_Guard (Property 8)).
- Built: `tests/content/shared/flash-guard.property.test.ts`. It checks that guarded changes are at least 500 ms apart and at most 3 fall in any 1 s window, that a wish held steady takes effect, that a time that goes backwards or is not finite holds a requested change, that fade opacities stay in 0..1 and change at a bounded rate, and that nothing reaches the new value within 250 ms.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 6.3 (Implement the roll geometry).
- Built: `src/content/tv/roll.ts` and example tests in `tests/content/tv/roll.test.ts`. The picture offset follows a smoothstep from 0 to H plus the bar height. The blanking bar is 8 % of the height, and 12 tearing bands shift by up to 4 % of the width, strongest near the bar.
- Additions to the design: progress is rounded to steps of 1/4096, so float rounding cannot make the offset dip. There is no per-roll seed, because the design's signature has none.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 7.2 (Write property test for the Bitmap_Font (Property 18)).
- Built: `tests/content/shared/bitmap-font.property.test.ts`. It checks that every code point of every Message has a glyph, that the glyph shapes are well formed, and that `textBitmap` matches a bitmap rebuilt independently in the test for any string.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 9.3 (Write property test for shrinking Bursts (Property 15)).
- Built: `tests/content/shared/antenna-controller.property.test.ts`. It checks that uses during a running Burst are ignored, that counted Bursts strictly shrink and then stay at 0, and that a deep-frozen stored state and the live reading are left unchanged.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 10.2 (Write property test for the Hiss gain (Property 17)).
- Built: `tests/content/shared/hiss-gain.property.test.ts`. It checks that the gain never exceeds `HISS_MAX` times the level or the page volume, that it is 0 when the video is muted or paused, the mute setting is on or the tab is hidden, and that non-finite inputs give 0.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 11.2 (Write property test for placement (Property 20)).
- Built: `tests/content/shared/layout.property.test.ts`. It checks that the antenna, the Reception_Indicator, the feed cut and the viewport Screen never overlap the site's own controls or navigation and stay inside their area, that the indicator is at most 64 × 24 px, and that the indicator falls back to 56 px from the top.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 12.2 (Write property test for the image reveal (Property 22)).
- Built: `tests/content/phone/reveal.property.test.ts`. It checks that the cover is the image height minus whole revealed rows, that it never grows and is 0 from `revealMs` on, and that the tracker reveals a key at most once per Visit with at most 24 reveals active.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 3.4 (Write property test for monotonic looks (Property 3)).
- Built: Property 3 added to `tests/content/looks.property.test.ts`. For any two signals where the worse is below the better, in both normal and calm modes, every TV and phone quantity is at least as large at the worse signal, the bars are no higher, and `testCard` and `noService` are never off at the worse signal when they are on at the better one.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 4.3 (Write property test for the static share (Property 9)).
- Built: Property 9 added to `tests/content/shared/schedule.property.test.ts`. Over 60 s windows with a 2000 ms base period, the share of time the static is showing is within 0.05 of the requested share. By analysis the worst case is about 0.017.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 6.2 (Write property test for noise limits (Property 11)).
- Built: `tests/content/shared/noise.property.test.ts`. It checks that a noise frame is at most 320 × 180, every pixel is grey (R = G = B) with alpha 255, the greys lie from 56 to 150, and the luminance range is at most 0.3. It also checks that `noiseTick` gives at most 12 new frames in any second.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 6.4 (Write property test for the roll (Property 12)).
- Built: `tests/content/tv/roll.property.test.ts`. It checks that the picture offset never falls and stays in 0..H plus the bar height, with exact end points; that the bar is at most 0.1 H; that the mean luminance changes by at most 0.2; and that `ROLL_MS` is at least 1000.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 8.2 (Write property test for colours (Property 19)).
- Built: `tests/content/shared/colour.property.test.ts`. It checks that no colour in `ALL_COLOURS`, the test card or the sign-off slate is saturated red; that the card palette's saturation is at most 0.5; that every shape colour is in `ALL_COLOURS`; and that `isSaturatedRed` agrees with an HSL calculation written independently in the test.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 9.5 (Write property test for the slew (Property 13)).
- Built: `tests/content/shared/displayed.property.test.ts`. It checks that `slewSignal` stays in 0..100, between the previous signal and the target, and moves at most the rate times the elapsed time. It also checks that `modelFrame` with no antenna use moves at most 50 points per second and that its reading matches `readingForSignal`.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 9.6 (Write property test for the Burst and Ease_Back (Property 14)).
- Built: the first part of `tests/content/shared/effects-model.property.test.ts`. It checks that a counted use starts the Burst, that the displayed signal is exactly 100 and the stage 0 from 250 ms into the Burst, that the Ease_Back follows the straight-line target, that the displayed signal reaches the live signal after the ease, and that deep-frozen live readings are left unchanged.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 3.5 (Write property test for gradual looks (Property 4)).
- Built: Property 4 added to `tests/content/looks.property.test.ts`. For any two signals, each TV and phone quantity's fraction of its maximum differs by at most 0.1 per signal point. Half the generated pairs straddle a stage bound.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 4.4 (Write property test for the figure schedule (Property 10)).
- Built: Property 10 added to `tests/content/shared/schedule.property.test.ts`. It checks that figures last at most 250 ms (inner runs last exactly 250 ms), start at least 15000 ms apart, and that at most one falls in any 15 s window.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 9.7 (Write property test for control visibility (Property 16)).
- Built: Property 16 added to `tests/content/shared/effects-model.property.test.ts`. Over mixed frames and antenna uses, including odd times, `showControl` and `idle` match their definitions computed independently in the test.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 3.6 (Write property test for stage signatures (Property 5)).
- Built: Property 5 added to `tests/content/looks.property.test.ts`. Each TV and phone signature turns on where the style guide's stage table puts it: onsets at 80, 60, 40 and 20; a static share of at least 0.5 at 15 and below and at least 0.8 at 5 and below; monochrome of at least 0.8 at 25 and below; bars equal to 5 − stage; and the test card and No Service only at signal 0. A further check requires adjacent Stage_Midpoints to differ by at least 0.15 of maximum, or in a discrete quantity.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 3.7 (Write property test for calm looks (Property 6)).
- Built: Property 6 added to `tests/content/looks.property.test.ts`. In calm mode every animated TV and phone quantity is 0 and the figure is off; looks in different stages differ in at least one static quantity; and stages 1 to 4 keep at least one calm treatment above 0.
- Counterexamples and bugs: None from a run (tests not yet run). By reading the generator, a possible false failure was found: two adjacent doubles either side of a stage bound could give identical calm looks. It is avoided by requiring the two signals in a pair to be at least 1e-9 apart.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 9.8 (Write property test for an untouched stage 0 (Property 1)).
- Built: Property 1 added to `tests/content/looks.property.test.ts`. At any stage-0 signal, in both normal and calm modes, every TV and phone number is 0 or off and the bars are 5. An Effects_Model fed stage-0 readings with no antenna use is idle with the control hidden. Property 6 pairs are now also required to be at least 1e-9 apart.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 13 (Check purity and portability of the pure modules).
- Built: `tests/content/purity.test.ts`. It imports the 21 pure modules listed in the pure-module block of `eslint.config.js` and calls one function from each (it reads a constant from `messages.ts` and `palette.ts`), after checking that `window`, `document` and `chrome` are absent from the Node globals. It scans each module's code, with comments removed and string contents blanked, for `chrome.`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance`, `crypto`, `Date.now`, `Math.random`, `export default` and `any` as a type, using word-boundary patterns. It also fails on any import of a DOM-using content module. A self-check shows the scan catches planted uses and ignores names such as `windowMs`, `documentation` and `performanceBudget`.
- Counterexamples and bugs: None (tests not yet run). Reading every pure module found no violations.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 14 (Checkpoint - Ensure all tests pass).
- Built: nothing new. This checkpoint was a static review, because no shell was available: `npm test` and `npm run lint` were not run. The review covered the 21 pure modules, the two new ESLint blocks, `tests/content/arbitraries.ts`, `looks.property.test.ts`, `purity.test.ts` and every example and property test under `tests/content/shared/`, `tests/content/tv/` and `tests/content/phone/`. It checked that every import names an existing export, looked for strict TypeScript and ESLint errors, and re-checked the numbers in the example tests against the code. No mismatched names, type errors or lint errors were found. The ESLint blocks do not block the imports the pure modules need, such as `./schedule` from `noise.ts`.
- Counterexamples and bugs: one test bug, found by reading the code. In Property 14 (`tests/content/shared/effects-model.property.test.ts`), the first frame can land 250 ms or more into an earlier Burst that is still running. `modelFrame` then shows 100, but the test expected the live signal. The test now expects 100 in that case. The code did not change. Risks remain: none of the property tests have run yet, and the Vitest `it.each` overloads were not checked against the installed type declarations.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 15 (Implement the shared rendering infrastructure).
- Built:
  - `src/content/shared/renderer-types.ts`: `FrameInput`, `RenderEnv`, `TvRendererOptions`, `PhoneRendererOptions` and `RendererHandle`, as in the design. Types only.
  - `src/content/shared/dom.ts`:
    - Element helpers `createEl`, `createSvgEl`, `setText` and `setStyle`, which use only `createElement`, `createElementNS`, `setAttribute` and `textContent`. `setText` and `setStyle` write only when the value changes.
    - `createShadowHost`, which builds a `bad-reception-*` host with an inline `all: initial`, `position`, `inset: 0`, `pointer-events: none` and `contain: layout style`, plus an optional `z-index`. It has an open shadow root with one adopted `CSSStyleSheet` filled by `replaceSync` (`BASE_CSS` plus the renderer's rules), and the `aria-hidden="true"` wrapper `layers`. It also has `attach`, `detach`, `setAttached` and `place`.
    - `createErrorGuard`, `createDisposer` and `listen` (guarded and passive by default).
    - `startFrameLoop`, which keeps at most one frame pending, stops at idle and while hidden, and restarts on `wake()` or on becoming visible.
    - `browserRenderEnv`.
  - `src/content/shared/noise-layer.ts`:
    - Pure `noiseCanvasSize`, `noisePick` and `figureMaskFor`.
    - `createNoiseLayer`, with a lazy pool of 6 frames (at most one generated per animation frame, figure and grain frames included). Frames are drawn with `putImageData` at a seeded wrap-around offset, a fresh figure frame replaces the pool frame while the figure shows, and the calm grain is drawn once. The canvas is shown with `image-rendering: auto`, and nothing is generated or drawn while hidden.
  - Example tests in `tests/content/shared/dom.test.ts` (frame loop, error guard, disposer and `listen`, against a fake `RenderEnv` and Node's `EventTarget`) and `tests/content/shared/noise-layer.test.ts` (size, pick, figure mask, and the layer against a fake canvas).
- Additions to the design:
  - `TvRendererOptions.zIndex`, because task 16.2 has the caller pass the stacking constant.
  - An optional `onError` on both option types.
  - A snow draw also needs at least `NOISE_TICK_MS` since the previous draw.
- Counterexamples and bugs: one, found by reading the code before any run. A tick change alone is seen up to one animation frame late, so at 120 Hz two draws 12 ticks apart can be about 999.7 ms apart, which allows 13 draws in a closed 1000 ms window. The 84 ms spacing rule fixes this. Tests, lint and Prettier have not been run.
- Kiro features used: specs, steering, hooks (PostTaskExec build-log hook), sub-agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 16.1 (Implement the Picture_Canvas pipeline).
- Built: `src/content/tv/picture.ts`. The source is drawn at most 640 px wide and softened horizontally. The roll draws a #101210 blanking bar and 12 tearing bands. A colour-wash filter, a red/cyan chroma split, a ghost echo with a fainter second echo, a warm-green multiply and lifted blacks follow. The pipeline never reads pixels back, and it reports `no-frame`, `protected` or `draw-failed` instead of throwing. Example tests for the size helper are in `tests/content/tv/picture.test.ts`.
- Additions to the design: the ghost is composited in two parts (normal and screen), with a second, fainter echo. The pipeline also lifts the blacks and softens the picture horizontally.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 17.1 (Implement the SVG pixelate and LCD filters).
- Built: `src/content/phone/filters.ts`. The `br-pixelate` and `br-lcd` filters are built with `createElementNS`. The LCD filter maps four luminance steps onto the LCD palette. `PIXEL_FILTER_ENABLED` is `false`, and `pixelFilterUsable(override?)` lets the fixture force the filter on. Tests are in `tests/content/phone/filters.test.ts`.
- Deviation: the dilate radius is ⌊(b − 1)/2⌋, with a 1 px gap fill for even block sizes, so neighbouring blocks do not overlap into a bright seam.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 16.2 (Implement the TV_Renderer on the Player_Screen).
- Built:
  - `src/content/tv/renderer.ts` with `mountTvRenderer`. It inserts a `bad-reception-tv` Shadow_Host after `insertAfter` (or appends it to the mount), with the caller's z-index. The host is attached on the first frame that is not idle and detached at idle.
  - The layer stack sits inside a Screen clipped to `containRect` of the video's box. It holds the Picture_Canvas, the #676767 static backing, the screen-blended snow at `max(0.55 × snow, staticOpacity)`, device-pixel-snapped scanlines with a phosphor tint, the curved glass (vignette and diagonal sheen) and rounded tube corners.
  - Each frame reads boxes first, then decides, then writes. Styles are written only when their value changes.
  - The time line is pure. The static passes through its Flash_Guard and fades over 300 ms. A started roll runs on its own clock. The picture tears for 300 ms after the static clears. The figure shows only while the static is fully up.
  - Pure helpers (`snapBox`, `scanlinePattern`, `scanlineImage`, `cornerRadiusPx`, `layerOpacities`, `stepTimeline`, `pictureNeeded`) have example tests in `tests/content/tv/renderer.test.ts`.
  - The later tasks have slots that compile: the Frame_Fallback hides the canvas and retries after `wake`, and the Viewport_Screen measures nothing yet.
- Additions to the design:
  - The picture is not drawn while the static is fully up.
  - The Picture_Canvas is hidden while the look leaves the picture unchanged.
  - Once a roll starts it runs its full 1400 ms even if the roll rate drops.
  - The corner mask is not faded with the vignette; its radius grows instead.
- Counterexamples and bugs: None (tests not yet run).
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 16.3 (Add the Frame_Fallback).
- Built: in `src/content/tv/renderer.ts`, a fallback part with a `backdrop-filter` wash (`fallbackWashFilter`: saturate, contrast, sepia, brightness, and in calm mode grayscale and blur) and two edge-bleed strips (`edgeBleedWidthPx`, `blur(2px) saturate(1.6)`). These replace the hidden Picture_Canvas whenever frames fail. The static, snow, scanlines and glass stay; the ghost, roll and tearing drop out. A retry happens after each `wake`, and the switch between canvas and fallback goes through its own Flash_Guard. Example tests were added in `tests/content/tv/renderer.test.ts` and `tests/content/shared/noise-layer.test.ts`. The tests have not been run yet.
- Deviations from the design: the snow no longer uses `mix-blend-mode: screen`. The Noise_Canvas now has a `light` form, white with each grey as its alpha, which composites exactly like screen blending over the canvas, the live video or the page, with no blend group. With the static fully up the snow is at 0.9 opacity rather than 1, which keeps the on-screen noise luminance range at about 0.25 or less. The arithmetic is recorded in a comment on `STATIC_SNOW_OPACITY`. The wash is not faded in, because a fade would briefly show the video unwashed.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 16.4 (Add the Viewport_Screen treatment).
- Built: in `src/content/tv/renderer.ts`, with no Picture_Source the `position: fixed` Shadow_Host is appended to the mount at the caller's z-index. Before each attach and on every frame it is fitted to `screen()` through the new `fitViewportScreen`, which snaps each edge inwards to a whole device pixel so no layer reaches the masthead or side guide. The Screen fills the host and draws the Frame_Fallback stack over the live page (wash, edge bleed, static, snow, scanlines, glass, tube corners) with no Picture_Canvas and no Hiss. All layers keep `pointer-events: none`. Styles are still written only on change, and the only layout read is `screen()`. Example tests for `fitViewportScreen` were added to `tests/content/tv/renderer.test.ts`. The tests and lint have not been run yet.
- Additions to the design: when `screen` is not given, the renderer falls back to `viewportScreenBox(env.viewport(), null, null)`, which leaves the top 56 px uncovered. The per-frame `TvFrame` gains a `viewport` flag so the Hiss part (task 16.6) can stay silent on the Viewport_Screen.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 16.5 (Draw the Sign_Off and the Test_Card).
- Built: in `src/content/tv/renderer.ts`, two full-Screen canvas parts for the slate (`signOffSlateLayout`) and the Test_Card (`testCardLayout`). Each is sized in device pixels by the new `cardCanvasSize` (capped at 3840 px on the longer side, at a whole scale), painted only when that size changes, shown with `image-rendering: pixelated`, and faded by its own Flash_Guard. Square rectangles, rules and grating bars are whole-pixel `fillRect`s. Rounded and outlined shapes are even-odd fills inside their edges. Bitmap_Font text is painted as integer-scaled pixel blocks. The new pure `stepSignOff` plays the Sign_Off each time the reading enters stage 5: it forces the static up, then down at 1000 ms through the static guard (`stepTimeline` gains a `staticWish` override), shows the slate from 1000 ms and the card from 3500 ms, and fades the card out when stage 5 ends. A renderer whose first frame is already stage 5 goes straight to the card. The cards sit above the picture and fallback layers but below the static, snow, scanlines, glass and corners. Over a fully shown card the snow is capped at 0.1 (`layerOpacities` gains a `cardCover` argument). The picture and the fallback backdrops skip work while a card fully covers them. Example tests were added to `tests/content/tv/renderer.test.ts`. The tests and lint have not been run yet.
- Deviations from the design: the design lists the cards above the glass. They now sit under the static, scanlines and glass so the card looks displayed on the tube, and so the slate can come up unseen under full static from 700 ms (once the static is fully up), letting the static's fade-out reveal it with no cross-fade through the picture. For the same reason the slate stays up under the Test_Card until the card has fully faded in (about 3800 ms). In Calm_Mode there is no Sign_Off and the card fades over 1000 ms (`testCardFadeMs`). That is the small hook for task 18.1, which still owns the rest of the calm treatment.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 16.6 (Implement the Hiss audio).
- Built: `src/content/tv/hiss.ts` with `createHiss` and the pure helpers `noiseSamples` and `hissBufferFrames`. The graph is a 2-second looping buffer of white noise from `mulberry32(seed)`, a band-pass filter at 3 kHz with Q 0.7, a GainNode and the destination; the video's audio is never routed and the video is only read. No AudioContext is created until a trusted `pointerdown` or `keydown` has been seen on the window (passive capture listeners) and the gain target is above 0. The target is `hissGain` of the look's `hissLevel`, the video's volume, muted and paused-or-ended state, `FrameInput.muteSound` and visibility, applied with `setTargetAtTime` at a 20 ms time constant on every frame and on `volumechange`, `play`, `pause` and `ended`. At a target of 0 (hidden, idle, muted, paused) the context is suspended 150 ms later, once the gain has settled; it is resumed only after a trusted gesture and only while visible. Destroy removes every listener and timer and closes the context. In `src/content/tv/renderer.ts` the Hiss is a `TvPart` built only for an `HTMLVideoElement` Picture_Source and silent when the frame's `viewport` flag is set. Example tests for the helpers are in `tests/content/tv/hiss.test.ts`. The tests and lint have not been run yet.
- Decisions and fixes: the Hiss has its own error guard, so a Web Audio failure ends only the sound and never the picture. A rise in the target smaller than 0.0005 is not rescheduled, while every fall is, so the scheduled target is never above the current `hissGain`. When the target falls, the gain ramps down to it over about 60 ms, so for that time it is still above the new value. No amplitude flutter and no extra shelf filter were added. `signOff` in `buildTvRenderer` was declared `const` but reassigned; it is now `let`.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 16.7 (Implement the Antenna_Control).
- Built: `src/content/tv/antenna-control.ts` with `createAntennaControl`, `ANTENNA_CSS` and the pure helpers `startDrag`, `stepDrag`, `rodTiltDeg`, `springBackDeg` and `antennaPlacement`. The control is a native 40 × 40 `button` with `aria-label="Adjust antenna"`, appended to the shadow root beside the `aria-hidden` wrapper, with `pointer-events: auto` and `touch-action: none`. Its SVG, built with `createElementNS` and `setAttribute` only, is a low dark dome base (#22241F at 0.7) with a faint highlight and a metal pivot, and two telescopic rods (#A7AA9C) in three narrowing sections with joint collars and ball tips, spread at ±25°. A drag counts one use when the pointer's path since `pointerdown` reaches 12 CSS px (the pointer is captured), and a `click` with `detail === 0` (Enter or Space) counts one use; each calls `onUse(event.timeStamp)`. Outside Calm_Mode the rods lean with the drag by up to 15° and spring back over 600 ms with a damped wobble. The focus ring is 2 px #F2F5DC with a 2 px #101210 ring outside it. In `src/content/tv/renderer.ts` the control is a `TvPart`: the read phase calls `avoid()` only while `showControl` is set, and `antennaPlacement` moves those viewport boxes into host coordinates, calls `placeAntenna` and snaps the result to device pixels when it stays clear. The control is `hidden` on any frame with no placement, with `showControl` false, with no Screen, and at idle. Example tests are in `tests/content/tv/antenna-control.test.ts`. The tests, lint and Prettier have not been run yet.
- Decisions: no `preventDefault` is called anywhere. Preventing Space on `keydown` would risk cancelling the button's own activation, and a focused button does not scroll the page anyway. Propagation stops at the button for `pointerdown`, `pointermove`, `pointerup`, `pointercancel`, `click`, `keydown` and `keyup`, and also for `mousedown`, `mouseup`, `dblclick` and `auxclick`, so a fast fiddle cannot double-click YouTube into fullscreen. Frame times come from the `requestAnimationFrame` timestamp in `browserRenderEnv`, which is on the same performance time line as `event.timeStamp`, so no conversion is needed. A plain mouse click with no drag counts nothing, as Requirement 9.10 asks.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 17.2 (Implement the Phone_Renderer overlay and the Pixel_Fallback).
- Built: `src/content/phone/renderer.ts` with `mountPhoneRenderer` and the pure helpers `phoneFeedArea`, `phoneLayerPlan`, `phoneCalmFilter`, `feedLayerKinds` and `sanitisePhoneDpr`. A `bad-reception-phone` Shadow_Host (`position: fixed; inset: 0`) is appended to the mount, attached on the first frame that is not idle and detached at idle. Each frame reads the Feed_Region's box, clips it to the viewport, cuts the `avoid()` boxes away with `cutAround` and snaps the edges inwards to device pixels, and positions one feed-area element there. Inside it, from the bottom up: the pixel layer (`backdrop-filter: url(#br-pixelate)`, with the block size from `blockSizePx`), the LCD layer (`url(#br-lcd)` at opacity `monochrome`), the calm layer (blur up to 3 px, grayscale, brightness) and the fixed grain at 0.35 × `grain`. The filter `<svg>` is in the same shadow root. When `pixelFilterUsable(options.pixelFilter)` is false at mount, the pixel and LCD layers and the SVG are never built, and the calm layer is filled from `phoneLook(reading, true)` in normal mode too. With no feed, or an empty feed area, no feed layer shows. Parts follow the TV renderer's part and slot pattern, with `insertFeedLayer` and `addControl` slots for tasks 17.5 to 17.7 and 18.2. Example tests are in `tests/content/phone/renderer.test.ts`. The tests, lint and Prettier have not been run yet.
- Additions to the design: `PhoneRendererOptions` gains `pixelFilter?: boolean`, which the browser-check fixture can set to force the filters on or off; the content scripts leave it undefined. It also gains `zIndex?: number`, as on the TV renderer, because the design gives the phone host no stacking order. No ancestor of a backdrop layer carries opacity, filter, mask, blend mode, `will-change` or a transform, and no gradient or shadow is used.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 17.3 (Build the browser-check fixture page).
- Built: `tests/browser/fixture/` with `index.html`, `fixture.css`, `fixture.ts`, `params.ts`, `pattern.ts` and `content.ts`, plus `scripts/fixture.mjs` and the `fixture` and `fixture:serve` npm scripts. `.fixture/` was added to `.gitignore`, `.prettierignore` and the ESLint ignores. `fixture.mjs` builds into `.fixture/` with Vite's JavaScript API (`configFile: false`, `base: './'`), and `--serve` previews the build at `http://127.0.0.1:4173/`. The page mounts `mountTvRenderer` or `mountPhoneRenderer` directly. It drives them through `frame` with `startModel`, `modelFrame`, `modelUse` and `calmFlag`, as the Effects_Hook will. The TV views are a player-style box with a `<video>` (`captureStream()` of an original moving landscape pattern) or a `<canvas>` source, the Frame_Fallback and a Viewport_Screen home grid. Phone mode shows an original feed with canvas-drawn avatars and images, a top bar and a tab bar, and passes both bars to `avoid()`. Markup is built with `createElement` and `textContent` only, and a Content-Security-Policy meta tag forbids connections. Example tests for the URL parameters are in `tests/browser/params.test.ts`. No build, test, lint or Prettier run has been done yet.
- URL parameters: `mode=tv|phone` (shorthands `tv-player`, `tv-canvas`, `tv-fallback`, `tv-viewport`), `view=player|canvas|fallback|viewport`, `signal=0..100` (default 50, held exactly), `calm=1`, `mute=1`, `pixelfilter=1|0` (left unset gives the production default), `seed=N` (default 1) and `signoff=1`. Every control writes the state back with `history.replaceState`. Controls that change the mount (mode, view, pixel filter, seed) reload the page. The Frame_Fallback is forced by giving that one video an own `mediaKeys` getter, which makes the draw fail as `'protected'`. No renderer code was changed. A renderer whose first frame is at stage 5 opens on the Test_Card. With `signoff=1`, the first frame is fed signal 1, so the Sign_Off plays first. In the player views the renderer is mounted after the video's first frame, so the first draw does not fail and leave the Frame_Fallback in place until the next `wake`.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 17.4 (Run the Chrome filter check and set PIXEL_FILTER_ENABLED).
- Built: nothing new, and no code changed. The Chrome filter check was NOT run in this session, because no shell or browser was available (file read and write tools only, no Playwright). No Chrome version was checked, Chrome 120 included. `PIXEL_FILTER_ENABLED` in `src/content/phone/filters.ts` stays `false`, so phone mode ships with the Pixel_Fallback (calm blur, greyscale, dimming and grain) until the check passes. The fixture's wiring was checked by reading instead: `pixelfilter=1` is parsed to `pixelFilter: true` in `tests/browser/fixture/params.ts`, `fixture.ts` passes it to `mountPhoneRenderer` as `PhoneRendererOptions.pixelFilter`, and `renderer.ts` calls `pixelFilterUsable(options.pixelFilter)` once at mount. With `true`, `pixelFilterUsable` skips `PIXEL_FILTER_ENABLED` and returns the `CSS.supports('backdrop-filter', 'url(#br-pixelate)')` result, so in Chrome the renderer builds the filter `<svg>` in its shadow root and the pixel and LCD layers (`backdrop-filter: url(#br-pixelate)` and `url(#br-lcd)`). The operator does the check in task 26: run `npm run fixture:serve`, open `http://127.0.0.1:4173/?mode=phone&signal=50&pixelfilter=1`, then the same URL with `signal=30` and `signal=10`. If hard-edged blocks and the four-tone LCD palette render on Chrome 120, `PIXEL_FILTER_ENABLED` is set to `true` in a follow-up.
- Counterexamples and bugs: None. Reading the code found no wiring bug between the fixture parameter and the filter layers.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 17.5 (Implement the Reception_Indicator and Raise_Phone_Control).
- Built: `src/content/phone/indicator.ts` with `createReceptionIndicator` and the pure helpers `indicatorBars`, `filledBars`, `indicatorPlacement`, `indicatorRaised` and `ANTENNA_GLYPH`. The control is a native 40 × 20 `button` with `aria-label="Raise phone"`. It has a flat LCD-pale plate, a 1 px LCD-dark border, and no radius, gradient or shadow. An `aria-hidden` SVG of whole-px `rect`s with `crispEdges` draws a pixel 'Y' antenna mast and five bottom-aligned bars (4 px wide, 2 px gaps, 4 to 16 px tall). Filled bars are solid dark and empty bars are 1 px outlines. Every `click` (mouse, tap, Enter or Space) calls `onUse(event.timeStamp)`. Pointer, mouse, click and key events stop propagating at the button only, and no default is prevented. In normal mode the plate steps up 2 px for 300 ms, and only when the raised box stays in the viewport and clear of navigation. In Calm_Mode it does not move. `:focus-visible` draws a 2 px dark outline offset 2 px, and a pale hard-edged frame fills the gap. `src/content/phone/renderer.ts` adds it through `addControl` as a part. Each frame it is placed with `placeIndicator` at the top right of the feed area (or of the viewport with no feed area), clear of `avoid()`, and snapped to device pixels. It is hidden while `showControl` is false. To support this, the error guard is now created before the parts, and `avoid()` and the host origin are read on every frame, not only when a feed exists. Example tests are in `tests/content/phone/indicator.test.ts`. The tests, lint and Prettier have not been run yet.
- Counterexamples and bugs: None found. Nothing was run in this session (file read and write tools only), so the tests and the look are unchecked.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 17.6 (Implement the image reveal covers).
- Built: `src/content/phone/renderer.ts` gains a reveal part and the pure helper `revealCoverBox`. Each image element gets a numeric key through a `WeakMap`. Images come from `options.images(feed)`, read once when a feed is watched and again on each MutationObserver batch (childList and subtree) that has added nodes. An IntersectionObserver on the viewport (threshold 0.01) watches the images that have not been seen yet. A first sighting is kept until the next frame and passed to `noteVisible` with the frame's time, and `bigEnough` comes from the entry's box against `REVEAL_MIN_IMAGE_PX`. A sighting while the renderer is idle is noted as seen with no reveal, so images shown at stage 0 never reveal later. Parts can now have an optional `read` step, which runs in the frame's read phase. The reveal part's `read` reads `getBoundingClientRect` only for active reveals. Its write phase places one pooled flat #C4CCAE cover per reveal over the bottom `revealCoverPx` of the image. The cover is snapped outwards to device pixels, clipped to the feed area, and has a 1 px #2B3326 top border as the drawing front, which is dropped when the area clips the cover's top. `pruneDone` removes every cover at once when `revealMs` is 0, which includes Calm_Mode. If the Feed_Region is replaced or disconnected, both observers disconnect and the new feed is watched. Both disconnect on destroy. No host node is written to. Example tests for `revealCoverBox` are in `tests/content/phone/renderer.test.ts`.
- Counterexamples and bugs: None found. Nothing was run in this session (file read and write tools only), so the tests, lint, Prettier and the look are unchecked.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 17.7 (Implement the Searching and No Service panels).
- Built: `src/content/phone/panels.ts` with `createPhonePanel` and the pure helpers `signalGlyph`, `stackPanelBitmap`, `panelLayout`, `panelScale`, `panelTextBox`, `startPanels` and `stepPanels`. Each panel is an opaque flat #C4CCAE fill of the feed area. Its Message (`SEARCHING` or `NO_SERVICE`) comes from `textBitmap`, sits under a pixel signal glyph row (an antenna and five 3 px bars: one filled for Searching, none for No Service), and is painted once with `fillRect` into a canvas at 1×. The canvas is shown at a whole CSS scale (3×, 2× below 360 px, then down to 2× or 1× if it does not fit with an 8 px margin), with `image-rendering: pixelated`, centred and snapped to device pixels. No DOM text is set. `src/content/phone/renderer.ts` adds a panel part above the reveal covers. Each frame `stepPanels` wants No Service while `noService` is true, and Searching while there is a feed area, calm is off, `noService` is false and `dutySchedule(seed, searchingShare, t, 6000)` says showing. Each panel has its own Flash_Guard and a 300 ms fade, in calm mode too. Idle hides both and resets the guards. The indicator stays on the shadow root after the wrapper, so it paints above the panels. Example tests are in `tests/content/phone/panels.test.ts`.
- Counterexamples and bugs: None found. Nothing was run in this session (file read and write tools only), so the tests, lint, Prettier and the look are unchecked.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 18.2 (Complete the phone calm treatments).
- Built: `src/content/phone/panels.ts` gains the calm searching label: the pure `calmLabelLayout` (a 24 px flat #C4CCAE plate with a 1 px #2B3326 border, holding `SEARCHING` from `textBitmap` at 2×), `calmLabelBox` (6 px left of the Reception_Indicator and centred on it, or 6 px below it and right-aligned when the left spot would leave the viewport or cover an `avoid()` box; corner snapped to device pixels; null when neither spot is clear), `stepCalmLabel` (its own Flash_Guard with a 300 ms fade; wanted only in Calm_Mode at stage 4; hidden at once when it has no spot) and `createCalmLabel` (a canvas painted once and shown with `image-rendering: pixelated`, no DOM text). `src/content/phone/renderer.ts` adds a label part inside the `aria-hidden` wrapper above the feed area. It places the label from the indicator's unraised box every frame, so it can fade out after the Calm_Flag turns off. Reveal covers are hidden while the frame's Calm_Flag is on. The phone grain canvas now scales with `image-rendering: pixelated` (phone CSS only), so it reads as LCD dither. Calm stages stay distinct through the bars, blur, greyscale, dimming and grain, the label at stage 4 and No Service at stage 5. Example tests were added to `tests/content/phone/panels.test.ts`.
- Deviations from the design: the design puts the calm label outside the `aria-hidden` wrapper. It is inside the wrapper here, as the task brief asked, because it repeats the bars and carries no text for assistive technology. The gap to the indicator is 6 px, wider than the indicator's 4 px focus ring.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 18.1 (Complete the TV calm treatments).
- Built: `src/content/tv/renderer.ts` and `src/content/tv/picture.ts`. In Calm_Mode the Noise_Canvas holds a fixed grain texture instead of snow: `noiseFrame(seed, 0, …)`, put once through `drawGrain` at 0.35 × `grain`, and put once more only after the Screen's Noise_Canvas size has stayed the same for 500 ms (`settleGrainSize`, `GRAIN_RESIZE_SETTLE_MS`), so a resize drag or fullscreen change redraws nothing until it settles. When the Calm_Flag turns on, the static's wish drops to 0 but still goes through its Flash_Guard, so the static is held for the rest of its 500 ms and then fades out over 300 ms with no tearing. The Test_Card's fade is now a `FadeTrack` stepped by `stepFade`: when the fade length changes (300 ms normally, 1000 ms in Calm_Mode) or the fade reverses, a new segment starts from the current opacity. The calm blur in `drawWashed` draws the washed picture unblurred first and the blurred copy over it, so the canvas edges no longer darken. Example tests for `layerOpacities` in calm, `stepTimeline` when calm turns on, `stepFade`, `stepSignOff` with calm toggled mid-fade and `settleGrainSize` are in `tests/content/tv/renderer.test.ts`. Nothing was run in this session.
- Counterexamples and bugs: found by reading, not by a test run. Before `FadeTrack`, the Test_Card's opacity jumped when the Calm_Flag was toggled mid-fade, because the elapsed time was measured against the new fade length. It also jumped when the card's guard reversed mid-fade, because the fade restarted from the far end. Both are fixed by `stepFade`.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 19 (Checkpoint - Ensure all tests pass).
- Built: nothing; no code was changed. This checkpoint was a static review only. No shell, test runner, linter, type checker or language server was available, so `npm test`, `npm run lint` and `npm run build` have not been run. I read the renderer layer written since checkpoint 14: `src/content/shared/{renderer-types,dom,noise-layer}.ts`, `src/content/tv/{picture,renderer,hiss,antenna-control}.ts`, `src/content/phone/{filters,renderer,indicator,panels}.ts`, their tests, `tests/browser/fixture/*`, `tests/browser/params.test.ts`, `scripts/fixture.mjs`, `package.json`, `eslint.config.js`, `tsconfig.json` and `vitest.config.ts`. Checked: every import name exists with a matching signature; no duplicate declarations; no `const` is reassigned and no unused import or variable was found; `noUncheckedIndexedAccess` reads are guarded; no module touches `document`, `window`, `CSS`, `AudioContext` or the observers at load time, so the renderer tests load in Node; the pure-module ESLint block names no DOM module; `scripts/fixture.mjs` uses only the `process`, `console` and `URL` globals that the scripts block declares; `tsc` covers `tests/browser/fixture` with the DOM lib, and leaves out `scripts/*.mjs` because `allowJs` is off; Vitest collects `tests/browser/params.test.ts`, which imports only the pure `params.ts`. I also worked through the numeric expectations in the example tests by hand against the implementations, and grepped `src/content` and the fixture for the product rules: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `.focus(`, network APIs, `console.*` or video writes, and `stopPropagation` appears only in the antenna and indicator controls.
- Counterexamples and bugs: no compile, lint or test failure was found by reading. One small visual risk is left as it is: when the calm searching label loses its spot and gets it back within 300 ms, it can show briefly at its fade-out opacity before fading to 0. The reason is that `stepCalmLabel` marks the guard hidden at that moment. Not verified: the real `npm test`, `npm run lint` and `npm run build` runs, and the look in Chrome.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 20.1 (Implement the Selector_Module).
- Built: `src/content/shared/selectors.ts` with `Candidate`, the pure `pickLargestVisible` (connected candidates with a finite, positive box are eligible; the largest area inside the viewport wins, the earliest on a tie; `null` only when none is eligible), `findYouTubePlayer(doc, surface)` returning `YouTubeElements` (`player`, `video`, `videoContainer`, `controls`), `findYouTubeChrome`, `findFeed`, `findNavigation` and `findFeedImages`, using the design's selector table in order, plus `YOUTUBE_PLAYER_Z_INDEX` (11), `VIEWPORT_SCREEN_Z_INDEX` (2000) and `FEED_IMAGE_MIN_PX` (64). The lookups only call `querySelector(All)`, `getBoundingClientRect` and `isConnected`, check element types against the element's own window, catch every error and return `null` or an empty list, and touch nothing at import. Example tests for `pickLargestVisible` are in `tests/content/shared/selectors.test.ts`. Nothing was run in this session.
- Deviations from the design: added fallbacks, each marked in the file: `[data-testid="AppTabBar"]` for X navigation, the active Short's `#actions` as Player_Controls on Shorts, a `[role="tablist"]` on Instagram counted only when it touches the viewport's top or bottom edge, a preference for a `.html5-video-container` that is a direct child of the player, and a player that holds no visible video is skipped for the next match. `findNavigation` drops any match covering more than half the viewport, so a wrong match cannot cut the whole feed away. No selector was checked against the live sites.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 20.3 (Implement the `mountEffects` hook).
- Built: the body of `mountEffects` in `src/content/shared/mount.ts`, with the same `EffectsHook` signature. Each call picks one Seed from `crypto.getRandomValues` and starts one Effects_Model with `startModel()`, so one Visit lasts the whole content script. The hook subscribes to the Reading_Source once. Each notification stores the Live_Reading and `muteEffectsSound`, and recomputes the Calm_Flag with `calmFlag` from a `prefers-reduced-motion: reduce` media query (which also has a `change` listener) and `calmEffects`. It then picks the Screen from the Classification: no renderer while the intent is `untracked`, the Player_Screen on `watch` and `shorts` (the player as mount, the video as Picture_Source, inserted after the video container at z-index 11, the Player_Controls as `avoid`), the Viewport_Screen elsewhere on YouTube (fixed on `document.documentElement` at z-index 2000, `screen()` from `viewportScreenBox` with the masthead and guide boxes), and the Feed_Region in phone mode (`findFeedImages`, with the navigation boxes as `avoid`). Elements are looked up through the Selector_Module when the Screen changes or a found element leaves the document. The player and the Feed_Region are also looked up again at most once a second, and the renderer is rebuilt only when that lookup finds a different element. With no player nothing is shown; with no Feed_Region the Phone_Renderer gets `feed: null`. Each renderer's `frame(t)` runs `modelFrame`, and its `onUse(t)` runs `modelUse` and wakes it. The first error in the hook or a renderer destroys every renderer, and none is mounted again until the page reloads, with nothing logged. The cleanup unsubscribes, removes the media-query listener and destroys every renderer; a second call does nothing. Without a DOM (Node tests) the hook still subscribes but mounts nothing. In `tests/content/shared/start.test.ts`, the test that asserted the hook touches no source method now checks, in both modes, that the hook subscribes once, adds no page timer or listener, reads the settings and the Classification on notifications, and stops being notified after its cleanup. The content-script entries are unchanged. Nothing was run in this session.
- Decisions: a notification wakes the renderer only when the Live_Reading is above stage 0 or the last frame was not idle, so a clear page requests no animation frame (Requirement 25.5). The once-a-second check also covers a scrolled Short or a replaced feed whose old element stays connected. The masthead, guide, navigation and controls are refreshed without a rebuild. No timer is used, because notifications arrive every 250 ms while the page is visible. The phone host gets no z-index, as the design gives it none.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 20.2 (Write property test for picking the video (Property 21)).
- Built: `tests/content/shared/selectors.property.test.ts`. It checks that `pickLargestVisible` returns `null` only when no candidate is both connected and non-empty. Otherwise it returns the earliest candidate with the largest visible area, matched against an area calculation written independently in the test. The generated cases include boxes that overflow the viewport and broken viewports.
- Counterexamples and bugs: None. Nothing was run in this session.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 20.4 (Add the source scans for the effects).
- Built: `tests/content/effects-scan.test.ts`, using `stripComments` and `importSpecifiers` from `tests/source-scan.ts`. It scans the 34 files this spec adds to or changes in `src/content/`, including `reading.ts` and `mount.ts`. A listing test fails if a new `.ts` file in `shared/`, `tv/` or `phone/` is neither scanned nor one of the seven unchanged shell files. With comments removed and strings blanked, the scan rejects `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `.write(`, `eval`, `new Function`, `.focus(`, `.pause(`, `.play(`, assignments to `.currentTime`, `.volume`, `.muted` and `.playbackRate`, `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, `FontFace`, `localStorage`, `chrome.storage`, `export default` and `any` as a type. With comments removed and strings kept, it rejects `@font-face` and `url(http` (also `url(//`), which only appear inside CSS strings. `preventDefault`, `stopPropagation` and `stopImmediatePropagation` are allowed only in `tv/antenna-control.ts` and `phone/indicator.ts`. `getImageData` is rejected in `tv/picture.ts`. The 11 renderer-side files must not import from `platform/`, `intent/` or `shared/selectors`. A `textContent` assignment is allowed only in `shared/dom.ts`, and `innerText`, `outerText`, `nodeValue` and `createTextNode` are rejected everywhere. Every `setText` text argument and every `createEl` `text` field must be an identifier imported from `messages.ts`; no such call exists today. For values from `selectors.ts`, the scan uses an approximation that is documented in the file: `selectors.ts` and `mount.ts` contain no `classList`, `setAttribute`, `.style`, `.remove(` or `replaceWith`. A further test checks that `package.json` has no `dependencies`, or an empty object. A self-check plants every violation next to decoys in comments, strings and similar names (`evaluate`, `prefetched`, `playlist`, `removeEventListener`, `video.muted ===`) and expects exactly the planted labels.
- Counterexamples and bugs: None. A grep of every scanned source found no violation. The only matches were inside comments or were `url(#…)` filter references in CSS strings. Nothing was run in this session.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 21 (Checkpoint - Ensure all tests pass).
- Built: nothing; no code was changed. This checkpoint was a static review only. No shell, test runner, linter, type checker or language server was available, so `npm test`, `npm run lint`, `npm run build` and `npm run fixture` have not been run. I read what changed since checkpoint 19: `src/content/shared/{selectors,mount}.ts`, `tests/content/shared/{start,selectors}.test.ts`, `tests/content/shared/selectors.property.test.ts` and `tests/content/effects-scan.test.ts`. I checked them against `renderer-types.ts`, `mountTvRenderer`, `mountPhoneRenderer`, `effects-model.ts`, `calm.ts`, `layout.ts`, `dom.ts` (`browserRenderEnv`), the intent types and `tests/content/arbitraries.ts`. Every import exists with a matching signature, the exhaustive `switch` statements type-check, and the `noUncheckedIndexedAccess` read in `chooseSeed` is guarded. No ESLint block covers `shared/mount.ts` except the `chrome` global rule, and the renderer block still keeps `tv/` and `phone/` away from `shared/selectors`. Nothing in the renderers runs DOM, `CSS` or Web Audio code at import, so `start.test.ts` loads `mount.ts` in Node, where the hook subscribes once, reads the settings and Classification, mounts nothing and cleans up once. Build: `scripts/dist-check.mjs` has no URL rule and no size limit; it rejects only `eval(`, `new Function`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, module statements and `import(`. So the SVG namespace string in `dom.ts` does not trip it, and none of those tokens appears anywhere in `src/`, comments included. No comment line or string literal begins like an `import` or `export` statement. The manifest needs no new permission and no `web_accessible_resources`, because all CSS is in adopted sheets and no asset URL is used. Effects scan: the 34 scanned files plus the 7 shell files match the 25, 9 and 7 `.ts` files in `shared/`, `tv/` and `phone/`. I traced each self-check expectation against its planted lines in rule order and found they match. A grep of the real sources found no violation in code. Accessibility, read end to end: noise steps every 84 ms (under 12 per second). The static, the roll, the Sign_Off slate, the Test_Card, the Searching and No Service panels, the calm label and the Frame_Fallback switch each go through their own Flash_Guard. Our colours come from the palettes (Property 19); the red and cyan chroma masks only split the video's own channels. Hiss is `0.3 × level × volume`, and 0 when muted, paused, mute-setting on or hidden. Calm sets snow, ghost, roll, static and figure to 0 on TV, and reveal and Searching to 0 on the phone.
- Counterexamples and bugs: none found by reading, so nothing was fixed. Remaining risks: both content bundles now hold both renderers, because `mount.ts` imports each one (larger bundles, not wrong); the selector table is unchecked against the live sites; and the real test, lint and build runs and the look in Chrome are still left for tasks 23 to 26.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and tasks: `reception-effects`, tasks 1 to 21 (summary entry for task 22).
- Built:
  - Pure modules (no DOM, Chrome or clock), named in the pure-module ESLint block:
    - `src/content/shared/`: `curve.ts` (knot curves), `reading.ts` (`readingForSignal`), `schedule.ts`, `flash-guard.ts`, `noise.ts`, `colour.ts`, `palette.ts`, `bitmap-font.ts`, `messages.ts`, `displayed.ts` (slew), `antenna-controller.ts`, `effects-model.ts`, `hiss-gain.ts`, `calm.ts` and `layout.ts`.
    - `src/content/tv/`: `look.ts`, `roll.ts`, `test-card.ts` and `sign-off.ts`.
    - `src/content/phone/`: `look.ts` and `reveal.ts`.
  - Shared rendering infrastructure: `renderer-types.ts`, `dom.ts` (element helpers, the `bad-reception-*` Shadow_Host with an adopted stylesheet and an `aria-hidden` layer wrapper, error guard, disposer, `listen`, the frame loop and `browserRenderEnv`) and `noise-layer.ts` (a lazy six-frame noise pool, figure frames and the calm grain).
  - TV_Renderer (`src/content/tv/renderer.ts`, `picture.ts`, `hiss.ts`, `antenna-control.ts`):
    - The Picture_Canvas pipeline: softening, roll and tearing, colour wash, chroma split, ghost, tint and lifted blacks.
    - The Frame_Fallback: a `backdrop-filter` wash and edge bleed, used when frames cannot be drawn.
    - The Viewport_Screen for YouTube pages with no player.
    - The Sign_Off slate and the Test_Card, painted on device-pixel canvases.
    - The Hiss, which is band-passed white noise that starts only after a user gesture.
    - The Antenna_Control, a native button named "Adjust antenna".
  - Phone_Renderer (`src/content/phone/renderer.ts`, `filters.ts`, `indicator.ts`, `panels.ts`):
    - The `br-pixelate` and `br-lcd` SVG filters, and the Pixel_Fallback (blur, greyscale, dimming and grain).
    - The Reception_Indicator, a native button named "Raise phone".
    - The image reveal covers.
    - The Searching and No Service panels, drawn in the Bitmap_Font.
  - Calm treatments in both modes:
    - TV: a fixed grain in place of snow, the static guarded out, and a 1000 ms Test_Card fade.
    - Phone: the calm searching label, no reveal covers, and a pixelated grain.
  - Wiring:
    - `src/content/shared/selectors.ts` (the Selector_Module and `pickLargestVisible`).
    - The body of `mountEffects` in `src/content/shared/mount.ts`. It holds one Seed and one Effects_Model per content script and picks the Player_Screen, the Viewport_Screen or the Feed_Region from the Classification.
  - Tests:
    - Example tests for every module.
    - `tests/content/purity.test.ts`, which imports the 21 pure modules in Node and scans them for forbidden globals.
    - `tests/content/effects-scan.test.ts`, which scans the 34 added or changed `src/content/` files for HTML writes, network, focus, video writes, event cancelling, storage, `export default` and `any`, and checks that `package.json` has no `dependencies`.
    - All 22 correctness properties as fast-check tests in `*.property.test.ts` files under `tests/content/`, with shared arbitraries in `tests/content/arbitraries.ts`.
- Helpers and lint:
  - `checkCurve` in `curve.ts` returns a list of problems for a knot table: empty, signals not strictly falling, a fraction outside 0..1 or falling, a slope above `CONTINUITY_STEP`, a first fraction other than 0, or a first knot above 80. The look tests run every knot table through it.
  - `schedule.ts` exports the run-boundary helpers `dutyRuns`, `rollRuns` and `figureRuns`, so the property tests can check run lengths and spacing directly.
  - `eslint.config.js` gains two blocks after the existing ones: the renderer block, then the pure-module block. Flat config lets a later block's rule replace an earlier one for files matching both, so the pure block repeats the renderer block's import and `chrome` restrictions. No existing block changed.
- Chrome filter check (task 17.4): NOT run, because there was no shell or browser in this session. `PIXEL_FILTER_ENABLED` in `src/content/phone/filters.ts` stays `false`, so phone mode ships with the Pixel_Fallback. The operator confirms the filters in task 26 with `npm run fixture:serve` and `?mode=phone&pixelfilter=1` at signals 50, 30 and 10.
- Delayed posts: left out, as the design states. `phoneLook` always returns `postDelayMs` 0.
- Additions beyond the design's file list:
  - The browser-check fixture page in `tests/browser/fixture/` (`index.html`, `fixture.css`, `fixture.ts`, `params.ts`, `pattern.ts`, `content.ts`), with `tests/browser/params.test.ts`.
    - URL parameters: `mode`, `view`, `signal`, `calm`, `mute`, `pixelfilter`, `seed` and `signoff`.
    - The signal is held exactly where the URL puts it, and the effect shows without any interaction.
    - The screens have the ids `#tv-screen` and `#phone-screen`.
  - `scripts/fixture.mjs` builds the fixture into `.fixture/` with Vite, run with `npm run fixture` or served at `http://127.0.0.1:4173/` with `npm run fixture:serve`.
  - `PhoneRendererOptions` gains `pixelFilter?: boolean`, so the fixture can force the filters on or off. `pixelFilterUsable(override)` takes it as a parameter. The content scripts leave it undefined.
- Change to an existing test: `tests/content/shared/start.test.ts` asserted that the hook touches no Reading_Source method. It now checks, in both modes, that the hook subscribes once, adds no page timer or listener, reads the settings and the Classification on notifications, and is no longer notified after its cleanup.
- Counterexamples and bugs: fast-check has not run any of the 22 properties yet, because no session had a shell, so there are no counterexamples. These bugs were found by reading the code during the work and fixed:
  - Noise draw spacing at 120 Hz: a tick change can be seen one animation frame late, which allowed 13 draws in a 1000 ms window. A snow draw now also needs at least `NOISE_TICK_MS` (84 ms) since the previous draw.
  - The snow's `mix-blend-mode: screen` did not reach the page's video. The Noise_Canvas now has a `light` form (white with each grey as alpha), which composites like screen blending with no blend group.
  - Full static came close to the on-screen contrast cap. With the static fully up the snow is drawn at `STATIC_SNOW_OPACITY` 0.9, which keeps the noise luminance range at about 0.25 or less.
  - In `br-pixelate`, even block sizes left a bright seam between blocks. The dilate radius is now ⌊(b − 1)/2⌋ with a 1 px gap fill.
  - Property 6 could fail falsely on two adjacent doubles either side of a stage bound. The pairs must now be at least 1e-9 apart.
  - Property 14 expected the live signal when the first frame lands 250 ms or more into an earlier, still-running Burst. It now expects 100 there. The code did not change.
  - `signOff` in `src/content/tv/renderer.ts` was declared `const` but reassigned. It is now `let`.
  - The Test_Card's opacity jumped when the Calm_Flag was toggled mid-fade, or when its guard reversed mid-fade. `stepFade` now starts a new fade segment from the current opacity.
- Other deviations from the spec, as recorded in the per-task entries:
  - `noiseFrame` returns `{ width, height, data }` instead of a bare `Uint8ClampedArray`.
  - The Test_Card uses card white #EEF0DC instead of phosphor white, whose saturation of about 0.56 is above the card palette's 0.5 limit.
  - Once a Burst is 250 ms old, the displayed signal snaps to exactly 100.
  - Roll progress is rounded to steps of 1/4096, so rounding cannot make the offset dip.
  - The cards sit below the static, snow, scanlines and glass, not above the glass as the design lists.
  - The calm searching label is inside the `aria-hidden` wrapper, not outside it as in the design.
  - Schedule slot lengths and on-parts are rounded to whole milliseconds, slot lengths are capped at 2^40 ms, and the roll and figure rates are clamped to 6 and 2 per minute.
  - The phone host has no z-index, as the design gives it none.
  - Smaller additions are listed in each task's entry above, for example the Antenna_Controller ignoring non-finite and earlier use times, the extra selector fallbacks and the `zIndex` and `onError` renderer options.
- Checkpoints 14, 19 and 21 were static reviews. No `npm test`, `npm run lint`, `npm run build` or `npm run fixture` run has happened for this spec. Tasks 23 to 26 are left for the operator: the real test, lint and build runs and the check in Chrome.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, 25. Operator verification: the build succeeds.
- Built: nothing new. The operator ran `npm run build`. It passes, the dist check reports ok, and each content bundle is 230 kB. `npm run fixture` also builds. Task 25 is ticked.
- Counterexamples and bugs: None.
- Kiro features used: specs (operator verification task), steering.

## 2026-12-03

- Spec and task: `reception-effects`, operator verification feedback (tasks 23, 24, 26).
- Built: no source or test code changed in this session. The spec documents were updated and a new task group 27 was added, as listed under "Spec updates" below.
- Counterexamples and bugs (operator results):
  - `npm test` (task 23): 1066 passed and 3 failed. All three failures are negative zero:
    - `tests/content/phone/renderer.test.ts` > `phoneFeedArea` > "is the feed box when it lies in the viewport and nothing overlaps it": expected top 0, received −0.
    - The same suite > "clips a long feed to the viewport": expected top 0, received −0.
    - `tests/content/tv/renderer.test.ts` > `fitViewportScreen` > "moves every edge inwards to whole device pixels": expected +0, received −0.
  - `npm run lint` (task 24): ESLint is clean. `tsc` reports 2 errors, both TS2339 in `src/content/shared/mount.ts` at (124,16) and (124,44): Property `feed` does not exist on the union of the YouTube found-elements type and the feed found-elements type. This is a narrowing problem.
  - Screenshots (task 26), taken in Chromium 159 with the fixture at 1280 × 800, 2.5 s after load, seed 1:
    - TV player, good: signal 70 (faint snow, softening); 50 (red/cyan double image, scanlines, wash, vignette, rounded corners); 10 (full static); 0 (the test card). Calm 50 and calm 10 are good and distinct. The Viewport_Screen at 30 is good.
    - TV player, problems: signal 30 is hard to tell from 50 in a still frame. The ghost is a little wider, the colours a little flatter and the snow barely heavier. Stage 3 must have clearly more snow than stage 2 even with no roll. At signals 50 and 30 (not 70), a 1 px bright cyan line runs along the very top edge of the Screen, outside the rounded corners, with a short one down the left edge. It looks like ghost or colour fringe drawn outside the picture, and must be removed.
    - Phone, production default (pixel filter off): at 30 it shows only soft blur and grain and does not read as a handset.
    - Phone with `pixelfilter=1`: the SVG filters work in Chromium 159. Signal 50 shows hard-edged colour blocks, 10 shows blocks in the LCD palette, and 0 shows a flat LCD-green screen with bars and "No Service". The operator rated these excellent. The calm label and the indicator are good.
    - Phone, problems: with the filter on, signal 30 is still in full colour. The shift to the green-grey LCD palette must be clearly visible by the middle of stage 3, not only in stage 4. At signal 10 in normal mode the "Searching for network…" panel is broken: a thin pale strip about 16 px tall across the feed, with lettering taller than the strip and overflowing it, and the bars floating above it.
- Decision (operator): turn the pixel filter on in production. Chrome 120 could not be checked, so the filter is guarded by a run-time capability check that falls back to the blur treatment, and the spec says so.
- Spec updates:
  - `requirements.md`:
    - The decision "Pixel filter fallback" is now "Pixel filter on, with a run-time guard".
    - New glossary terms: Picture_Box, Pixel_Filter_Check and Pixel_Fallback. The Searching_Panel definition now describes the bordered inner panel.
    - Changed clauses: 3.3 (snow at 30 at least 2.5 times snow at 50, and at least 0.6 at or below 30), 4.3 (`monochrome` at least 0.8 at or below 30, was 25), 4.7 (the LCD layer is drawn at opacity `monochrome` when the check passes) and 19.3 (the Pixel_Fallback is used when the check fails).
    - New clauses: 3.10 and 3.11 (no ghost, chroma or tearing outside the Picture_Box, no partial-channel edge strip, nothing but mask colour outside the rounded corners); 11.7 (no −0 in box fields); 19.6 and 19.7 (`PIXEL_FILTER_ENABLED` true and the check's conditions); 22.5 to 22.7 (the Searching_Panel layout).
  - `design.md`:
    - Research findings: the `url(#id)` item is marked verified in Chromium 159, with Chrome 120 not checked.
    - TV `snow` knots: T0: 0, T1: 0.15, T2: 0.35, 30: 0.65, T3: 0.8, 0: 0.9 (were T3: 0.6, 0: 0.75). This gives `snow(50)` 0.25 and `snow(30)` 0.65, a ratio of 2.6. The steepest slope is 0.03 per point. The stage-3 note and the distinctness list were updated.
    - Phone `monochrome` knots: T2: 0, 30: 0.8, T3: 0.9, 0: 1 (were 25: 0.8, T3: 0.85). The steepest slope is 0.08 per point.
    - Picture pipeline step 7 (edges stay clean), a renderer check for the LCD layer's opacity, the Pixel_Filter_Check with `pixelFilterDecision` and its limit (it cannot prove that the filter paints), the new Searching_Panel layout (`searchingPanelLayout`), the no-negative-zero rule with `noNegZero` in `layout.ts`, and a note on narrowing the found-elements union in `mount.ts`.
    - Property 5 now uses the new snow and `monochrome` numbers. Property 20 gains the no-negative-zero and Searching_Panel layout clauses (Validates now also 11.7 and 22.5 to 22.7). The error table, the browser check, the performance check and the example-test list were updated.
  - `tasks.md`: new group 27 (27.1 to 27.8), with waves 36 to 40 in the dependency graph. Tasks 23, 24 and 26 stay unticked until the operator re-runs them after group 27. No existing task's state changed.
- Kiro features used: specs (requirements, design, tasks), steering, sub-agents (spec workflow sub-agent).

## 2026-12-03

- Spec and task: `reception-effects`, task 27.1 (Normalise negative zero in the box and geometry helpers).
- Built: `noNegZero(v)` and `noNegZeroBox(box)` in `src/content/shared/layout.ts`, each with a doc comment stating its invariant. Every returned box field now passes through them in `phoneFeedArea`, `revealCoverBox`, `snapBox`, `fitViewportScreen`, `panelTextBox`, `calmLabelBox`, `indicatorPlacement`, `antennaPlacement` and the layout functions in `layout.ts`. The Property 20 test in `tests/content/shared/layout.property.test.ts` gained a clause that no field is −0.
- Counterexamples and bugs: the cause of the three operator test failures was inward snapping such as `Math.ceil(0 · d − 1e-6) / d`, which gives −0 for an edge at 0. With the normalisation the three tests should pass with their expectations unchanged. They have not been run in this session.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 27.2 (Fix the `tsc` narrowing error in `mountEffects`).
- Built: in `src/content/shared/mount.ts` the `Found` union is split into `PlayerFound`, `ViewportFound` and `FeedFound`, with `isPlayerFound` and `isFeedFound` guards on the discriminant `key`. `watchedOf` reads `feed` only after narrowing, which removes the two TS2339 errors at `mount.ts:124`. Behaviour is unchanged.
- Counterexamples and bugs: None. `tsc` has not been run in this session.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 27.4 (Make stage 3 snow heavier).
- Built: the normal `snow` knots in `src/content/tv/look.ts` are now T0: 0, T1: 0.15, T2: 0.35, 30: 0.65, T3: 0.8, 0: 0.9. `tests/content/tv/look.test.ts` checks `snow` at 50, 40, 30, 20 and 0 (0.25, 0.35, 0.65, 0.8 and 0.9). The Property 5 clause in `tests/content/looks.property.test.ts` now says `snow` at 30 is at least 2.5 times `snow` at 50, and at least 0.6 when the signal is 30 or below.
- Counterexamples and bugs: None. The tests have not been run in this session.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 27.3 (Remove the 1 px cyan fringe along the TV picture's top and left edges), plus the snow layer factor.
- Built:
  - Left edge (`src/content/tv/picture.ts`): the chroma bleed drew the red copy shifted right by `colourBleed × 0.006 × W` over the cyan copy, so the left strip of that width had no red. Over the fixture's #8ECBD9 sky this strip showed as (0, 203, 217) cyan down the top part of the left edge, which is why the line was short. At signal 50 the strip is about 2.5 CSS px wide, and at 70 it is under 1 px. The new pure `shiftPlan(shift, w, h, y0, bandHeight)` splits each sideways shift into the shifted copy and an edge strip filled by stretching the copy's first column (or last column, for a shift left). Both draws stay inside `0, 0, W, H` and use no vertical offset. With `lighter` their anti-aliased edges add up to exactly one. The chroma red copy, the ghost and its echo, and the tearing bands all draw through it. The tearing shifts are rounded to whole pixels so the two draws meet with no seam. The ghost's 0.75 px blur is now drawn over an unblurred copy, so its edges no longer fade towards black.
  - Top edge (`src/content/tv/renderer.ts`): the Player_Screen was snapped to the nearest device pixel. In the fixture at 1280 × 800 the player is 912 × 513, centred at a top of 143.5 px, so the Screen's top rounded inwards to 144. That left a half-pixel row of the live video's sky outside the Screen, and so outside the tube-corner mask. At 70 the picture is nearly the source, so the row did not stand out. At 50 and 30 the picture is washed and dimmed, so the raw row showed as a bright line. The new `snapBoxOut` moves every edge outwards, and `measurePlayer` uses it, so the Screen covers the whole Picture_Box. The tube-corner mask is now placed at the new `cornerMaskBox`, which is the whole Screen snapped outwards.
  - Snow: `SNOW_OPACITY_SHARE` is 0.7 (was 0.55). That gives 0.455 at signal 30 and 0.63 at signal 0, still below `STATIC_SNOW_OPACITY` 0.9. By the file's own arithmetic, the noise luminance range at 0.63 peaks at about 0.147 (over B = 0.4), well below the 0.3 cap. The stale 0.4125 comments and the `0.55 × snow` mentions in `design.md` were updated.
  - Tests: `shiftPlan` examples in `tests/content/tv/picture.test.ts` (inside the picture, full width covered, band clamping, empty cases); `snapBoxOut` and `cornerMaskBox` examples in `tests/content/tv/renderer.test.ts`; the `layerOpacities` snow examples now use 0.7.
- Counterexamples and bugs: the two causes above. No tests, lint or browser check have been run in this session. The operator still has to confirm the edges in Chromium at signals 50 and 30.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 27.5 (Make the stage 3 LCD palette visible).
- Built: the `monochrome` knots in `src/content/phone/look.ts`, shared by normal and calm mode, are now 0 at 40, 0.8 at 30, 0.9 at 20 and 1 at 0. The `phoneLook` doc comment now says at least 0.8 at 30 and below. `tests/content/looks.property.test.ts` moves the Property 5 floor to signals of 30 and below, and `tests/content/phone/renderer.test.ts` checks that `phoneLayerPlan` at signal 30 with the pixel filter usable gives the LCD layer opacity 0.8.
- Counterexamples and bugs: the renderer check found the layer order and the opacity correct. The LCD layer paints above the pixel layer, its opacity goes on the layer itself, and the filter `<svg>` is in the shadow root before the layers. Signal 30 looked full colour because the old knots gave the LCD layer an opacity of about 0.53, which left about 47 % of the original colour showing. The tests have not been run in this session.
- Kiro features used: specs, steering, hooks, custom agents.

## 2026-12-03

- Spec and task: `reception-effects`, task 27.6 (Turn the pixel filter on in production).
- Built: `PIXEL_FILTER_ENABLED` in `src/content/phone/filters.ts` is `true`, with a doc comment saying it was verified in Chromium 159 through the fixture and that Chrome 120 was not checked. The new pure `pixelFilterDecision(facts: PixelFilterFacts)` follows the design. `pixelFilterUsable(root, override?)` gathers the facts: `CSS.supports('backdrop-filter', 'blur(1px)')`, `CSS.supports('backdrop-filter', 'url(#br-pixelate)')`, and `br-pixelate` and `br-lcd` each resolving through `root.getElementById` to an SVG `filter` element. A missing `CSS` global or any throw counts as false. In `src/content/phone/renderer.ts` the filter `<svg>` is now built and appended to the shadow root before the check, and removed again when the check fails, so the Pixel_Fallback layers are built instead. With the fixture's `pixelfilter=0` nothing is built. `tests/content/phone/filters.test.ts` covers the default, the decision's truth table, and `pixelFilterUsable` with no `CSS` global, a throwing `CSS.supports`, missing ids, non-SVG or non-filter elements and a throwing lookup. The `pixelfilter` comment in `tests/browser/fixture/params.ts` now says the default is on behind the check.
- Counterexamples and bugs: None. The check proves only that the browser parses the filter reference and that it resolves, not that it paints. Rendering on Chrome 120 is still for the operator to confirm. The tests, lint and build have not been run in this session.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 27.7 (Fix the Searching_Panel layout).
- Built: the pure `searchingPanelLayout(feedArea, dpr)` in `src/content/phone/panels.ts`. It returns the full-feed-area fill and either no inner panel or the inner panel's box, its lettering box and the glyph-row and Message boxes, all in feed-area coordinates. Each corner is snapped to whole device pixels and no field is −0. The scale is 3 from 360 px wide, else 2, lowered to fit with an 8 px margin down to 1, and never fractional. The border is 2 px at 2× and 3× and 1 px at 1×, the padding is 4 × scale on every side, and when nothing fits at 1× only the fill shows. In `createPhonePanel` the Searching_Panel is now fill > bordered plate (`br-panel-plate`) > lettering canvas, with the canvas placed from the plate's padding edge. In `PANELS_CSS` every panel element has `display: block`, `box-sizing: border-box`, zero margin and padding and an explicit `left`, `top`, `width` and `height`, and the fill gets its size inline instead of from `inset: 0`. The Searching bitmap uses a 3-row gap (`SEARCHING_ROW_GAP`), as the design says. The No_Service_Panel keeps its 4-row gap, `panelScale` and `panelTextBox`. `PanelLayout` now also carries the part sizes. Flash_Guard stepping and the calm label are unchanged. The `PhoneRendererOptions.pixelFilter` doc in `src/content/shared/renderer-types.ts` now describes `pixelFilterUsable(root, override)`. Tests: examples in `tests/content/phone/panels.test.ts` at 600 px, 340 px, a short area, a too-small area and broken input, and a new Property 20 clause plus the −0 clause in `tests/content/shared/layout.property.test.ts`.
- Counterexamples and bugs: the cause is the old panel structure. The Searching_Panel had no inner panel at all: its lettering canvas sat straight on a fill whose box came only from `inset: 0` inside the feed layer, with no `display` or size of its own, and nothing kept the lettering inside a bordered plate. Both panels share that one code path, so reading the code found nothing that collapses only the Searching_Panel to a 16 px strip. The strip was not reproduced, because no browser was available in this session. The new structure gives every element an explicit box. The operator should recheck signal 10 and signal 0 in the fixture. The tests, lint and build have not been run in this session.
- Kiro features used: specs, steering, hooks, custom agents.
## 2026-12-03

- Spec and task: `reception-effects`, task 27.8 (Checkpoint - Static review of the fixes). This was a static review with file tools only. No `npm test`, `npm run lint`, build, fixture or browser run happened.
- Built: I re-read every file group 27 changed: `shared/layout.ts`, `shared/mount.ts`, `shared/renderer-types.ts`, `tv/look.ts`, `tv/picture.ts`, `tv/renderer.ts`, `tv/antenna-control.ts` and `phone/{look,filters,renderer,indicator,panels}.ts`, plus their tests. I checked imports, strict-mode narrowing, `noUncheckedIndexedAccess`, the callers of changed signatures, the purity list in `eslint.config.js` and `purity.test.ts`, and the effects scan. I re-checked the numbers in the changed example and property tests by hand against the new knots and layouts (`shiftPlan`, `snapBoxOut`, `cornerMaskBox`, `fitViewportScreen`, snow and `monochrome` values, `layerOpacities`, `searchingPanelLayout` at 600, 340 and 70 px). Two small edits:
  - the `tvLook` doc comment in `src/content/tv/look.ts` still said the snow is drawn at 0.55 × `snow`; it now says 0.7 × `snow`;
  - `tests/content/tv/look.test.ts` now also checks `snow` at 40 (0.35) and 20 (0.8), so all five values task 27.4 names are covered.
- Counterexamples and bugs: no compile, lint or test failure was found by reading. Checks that came out clean:
  - `mount.ts` narrows through `isPlayerFound` and `isFeedFound` before it reads `player` or `feed`.
  - `filters.ts` is not in the pure-module block, so it may import `SVG_NS` from `shared/dom.ts`. `CSS` is reached only inside `pixelFilterUsable`.
  - `vi.stubGlobal` and `vi.unstubAllGlobals` exist in Vitest 3, and the test environment is `node`, so there is no `CSS` global by default.
  - The `.remove()` call on our own `<svg>` is in `phone/renderer.ts`. The effects scan forbids `.remove(` only in `selectors.ts` and `mount.ts`.
  - The only caller of `pixelFilterUsable` is the Phone_Renderer, which passes `shadow.root`. Neither the fixture nor the tests use the old one-argument form.
  - `snapBox` is still exported and tested. `snapBoxOut` is used by `measurePlayer`, and `cornerMaskBox` is used by the corner part.
  - The panels' `display: block` does not defeat `hidden`, because `BASE_CSS` has `[hidden] { display: none !important; }`.
  - Searching_Panel strip: the fixture bundle in `.fixture/` still holds the pre-27.7 code. In that build the fill was `position: absolute; inset: 0` in the explicitly sized feed element, so it already covered the whole feed area for both panels. That code cannot make a 16 px fill. The likeliest source is a reveal cover. The cover uses the same #C4CCAE as the panel and has a 1 px dark front. The fixture's post images are 338 px tall, which gives 9 px reveal rows. At signal 10 `revealMs` is 2700 ms, so about 2.5 s after load a full-width cover is one or two rows (about 9 to 23 px) tall. It shows through the Searching_Panel while the panel is part-way through its 300 ms fade. No Service is opaque and steady by then, which explains why it looked right. If this is the cause, it is the required fade working as designed, and 27.7 does not change it. The operator should check whether the strip lines up with the bottom of a post image, and take more shots at signal 10 with later delays.
- Kiro features used: specs, steering, hooks, custom agents.

- Operator re-check for `reception-effects`: 1102 tests pass in 93 files, lint and build are clean. Re-shot screenshots show the cyan edge line gone, visibly heavier snow at stage 3, and phone mode stepping from sharp (stage 1) through colour blocks (stage 2) to the green-grey LCD (stages 3 and 4) with the pixel filter on by default.
- Live check in Chromium 159 with the built extension: on a YouTube watch page the overlay mounts inside the player under the controls (ghosting at signal 45, test card at 0), on the home feed the viewport treatment leaves the masthead and guide clear, and on Shorts it mounts inside the Shorts player. Instagram mounted the phone overlay but the page was behind its login wall, and X did not load in the headless browser, so phone mode on the live sites still needs a logged-in check.
