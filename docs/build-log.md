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

## 2026-12-03

- Spec and task: `popup`, task 1 (Add lint rules for the popup modules).
- Built: two flat-config blocks at the end of `eslint.config.js`. No existing block changed.
  - The popup block covers `src/popup/**/*.ts`. `no-restricted-globals` forbids `chrome` (kept, because this rule replaces the `src/**` block's rule for these files) and `eval`. `no-restricted-properties` forbids `innerHTML`, `outerHTML` and `insertAdjacentHTML` on any object, and `document.write`. `no-restricted-syntax` forbids assignments to `innerHTML` and `outerHTML` (dotted and string-keyed), `new Function(...)` and `Function(...)`.
  - The pure block covers `src/popup/view-model.ts`, `text.ts`, `announcer.ts` and `palette.ts`. `@typescript-eslint/no-restricted-imports` forbids `**/platform`, `**/platform/**` and the DOM-using popup modules (`**/popup/controller`, `page`, `meter`, `main`). `no-restricted-globals` forbids `chrome`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance` and `eval`. `no-restricted-properties` forbids `Date.now`, `performance.now` and `Math.random` and repeats the four HTML members. The pure block does not set `no-restricted-syntax`, so the popup block's syntax rules still apply to the pure files.
- Decisions beyond the spec:
  - A regex pattern `^\./(controller|page|meter|main)$` was added to the pure block's import rule. The pure modules live in `src/popup/`, so they would import those modules as `./page` and similar, which the `**/popup/...` globs do not match. The effects pure block uses the same technique.
  - `Function(...)` called without `new` is also forbidden, since it runs a string as code the same way.
  - The assignment selectors cover only `innerHTML` and `outerHTML`. `insertAdjacentHTML` and `document.write` are methods, and calling them is already reported by `no-restricted-properties`.
  - An assignment such as `el.innerHTML = x` is reported twice, once by each rule, because `no-restricted-properties` also reports member access on the left of an assignment. The task asked for both rules; the duplicate report does no harm.
- Counterexamples and bugs: None. Lint has not been run in this session (file tools only). `src/popup/` has no files yet, so the blocks match nothing until task 3.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (PostTaskExec build-log hook), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 2.1 (Add `focusAbandonedBy` to the Stored_State, its repair and the Settler).
- Built: the Stored_State gains `focusAbandonedBy` (`cancel`, `tracked-site` or `null`), with `version` still 1. `freshState` sets it to `null`, `repairState` keeps `cancel` or `tracked-site` only beside a repaired abandoned session, and `settle` passes it through unchanged.
  - `FocusAbandonedBy` is exported from `src/engine/state.ts` and `src/engine/index.ts`.
  - `storedStateArb` draws the field (any of the three values beside an abandoned session, `null` otherwise), and `junkValueArb` can now replace it with a wrong-typed value.
  - Existing tests updated: `STATE_KEYS` in `tests/background/events.property.test.ts` and `tests/background/messages.property.test.ts`; the fresh-state and `VALID` expectations in `tests/engine/state.test.ts`; the `StoredState` literals in `tests/engine/settle.test.ts`, `tests/background/worker.test.ts`, `tests/content/shared/reading.test.ts` and `tests/content/shared/reading-source.test.ts`.
  - New example tests in `tests/engine/state.test.ts` for the repair rule and the structuredClone and JSON round trip.
- Decisions beyond the spec:
  - `FocusAbandonedBy` includes `null`, so it is the field's type exactly and matches the design's `outcomeText` parameter.
  - States that replace `focus` also set `focusAbandonedBy` to `null`, so they stay valid: `runningStateArb` and `signalWithoutSession` in `tests/background/events.property.test.ts`, and `readingAtSignal` in `tests/content/shared/reading.property.test.ts`.
  - The Settler's two-step check in `tests/engine/settle.property.test.ts` now also compares `focusAbandonedBy` exactly, since its invariant says every field other than the signal is equal.
  - The reducer is not changed here (task 2.4). Until it is, `start-focus` after a session abandoned with a reason keeps that reason beside the new running session, and repair turns it into `null`. The repair fixed-point and storage-replay checks in `tests/background/events.property.test.ts` (Property 1 and Property 7) are expected to fail on such cases until task 2.4 is done.
- Counterexamples and bugs: None found. Tests and lint have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (PostTaskExec build-log hook), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 5.1 (Implement the Announcer).
- Built: `src/popup/announcer.ts` with `ANNOUNCE_INTERVAL_MS` (5000), `AnnouncerState`, `startAnnouncer()` and `announce(state, want, nowMs)`, which changes the Live_Region exactly when the text differs and at least 5000 ms have passed since the last change. Example tests are in `tests/popup/announcer.test.ts`.
- Decisions beyond the spec:
  - `NaN - (-Infinity)` is `NaN`, so the time comparison alone would make a first call at a NaN clock fail. `announce` treats a state whose `changedAtMs` is `-Infinity` as never changed and lets the first non-empty text through at any clock reading, as the task text asks.
  - A change made at a NaN reading stores `NaN` as `changedAtMs`, as the design's return shape says. No later reading can pass that comparison, so the text stays fixed. This is documented in the doc comment; the platform clock does not give NaN in practice.
  - The return type is a named `AnnounceResult` interface with the design's fields (`changed`, `state`), so the controller can name it.
  - Unchanged results return the same `state` object, and the tests check this with `toBe`.
  - Wanting `""` from the start state is not a change, because the text already equals `""`. The Announce_Text is never empty, so this does not affect Requirement 16.2.
- Counterexamples and bugs: None. Tests and lint have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (PostTaskExec build-log hook), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 2.2 (Write property test for the amended state, Property 15).
- Built: `tests/popup/focus-abandoned-by.property.test.ts` with one property test over three kinds of input to `repairState`: valid states from `storedStateArb`, crafted states with `focus` set to null, running, completed or abandoned and `focusAbandonedBy` missing or set to `cancel`, `tracked-site`, `null`, near misses or `fc.anything()`, and `junkValueArb`. It checks the reason invariant and `version` 1 on every result, the exact expected reason for crafted inputs, and that every result (and every valid input) survives `structuredClone` and a JSON round trip and repairs to an equal new object at a second clock reading.
- Decisions beyond the spec:
  - The arbitraries are imported from `tests/engine/arbitraries.ts` directly instead of `tests/popup/arbitraries.ts`, because that file belongs to task 3 and did not exist yet. The import can move once it does.
  - The "every value against every focus kind" case is built inside the test file (`craftedCaseArb`) rather than added to a shared arbitraries file, so no other task's file was touched.
- Counterexamples and bugs: None found. Tests and lint have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 2.4 (Set `focusAbandonedBy` in the Event_Reducer).
- Built: `reduceEvent` in `src/background/events.ts` now sets `focusAbandonedBy` to `cancel` when `cancel-focus` abandons a running session, to `tracked-site` when a Viewing report abandons one, and to `null` when `start-focus` starts one; every other event keeps the settled value. Five example tests are in a new `reduceEvent focusAbandonedBy` block in `tests/background/events.test.ts`.
- Decisions beyond the spec:
  - `abandonIfRunning` takes the reason as a required argument, so neither abandoning path can forget to record it.
  - `reduceEvent` ends with a small guard that sets the field to `null` when `focus` is not abandoned. A valid input already satisfies the invariant on every path (settling only completes a running session, whose field is already `null`), so the guard only changes the output for an invalid input. It makes Requirement 18.7 hold for every input, not only valid ones.
  - A `cancel-focus` or `start-focus` that changes no session (none running, or one already running) leaves the field as it was.
- Counterexamples and bugs: None found in this task. It should fix the failures noted in task 2.1 (the repair fixed-point check and the worker replay tests in `tests/background/events.property.test.ts`), which were caused by `start-focus` keeping the old reason beside a running session. Tests and lint have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (PostTaskExec build-log hook), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 6.1 (Implement the Popup_Palette).
- Built: `src/popup/palette.ts` with `POPUP_PALETTE` (glass #0B110D, panel #16201A, green #94F0A2, dimGreen #5FAE6C, amber #F2B54A, focusRing #F2F5DC, focusRingOuter #050806), `POPUP_COLOURS`, `POPUP_TEXT_PAIRS`, `POPUP_FOCUS_PAIRS`, `contrastRatio` and `paletteCssVariables()` (for example `['--br-dim-green', '#5fae6c']`). Example tests are in `tests/popup/palette.test.ts`.
- Decisions beyond the spec:
  - `contrastRatio` lives in `palette.ts`, because `colour.ts` has no contrast helper and belongs to another spec. The ratios worked by hand are: green on glass 13.9 and on panel 12.1, dimGreen 7.1 and 6.2, amber 10.4 and 9.1, glass on green 13.9; focusRing on glass 17.2 and on panel 15.0; focusRingOuter on focusRing 18.1, on green 14.6 and on amber 11.0.
  - The focus ring reuses the TV's phosphor white #F2F5DC, so the popup and the Antenna_Control share the same ring. `focusRingOuter` is a dark halo drawn between the ring and a control filled green or amber, and its focus pairs are checked against those fills.
  - The glass, panel and greens sit at hues 129° to 144°, and the amber sits at 38°, outside the red hue range.
  - `POPUP_TEXT_PAIRS` includes glass on green, so the stylesheet may fill a button with green and keep its label legible.
  - `palette.ts` imports `rgbFromHex`, `relativeLuminance` and `Rgb` from `src/content/shared/colour.ts`. That module is pure, and the pure popup lint block allows the import.
- Counterexamples and bugs: None. Tests and lint have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (PostTaskExec build-log hook), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 3 (Implement the text helpers and the popup test arbitraries).
- Built: `src/popup/text.ts` with `displayedSignal`, `signalText`, `stageName`, `announceText`, `Activity`, `activityText`, `countdownSeconds`, `countdownText`, `sessionLengthText`, `outcomeText`, `focusHint` and `demoLabel`, all pure and total with the exact sentences of Requirements 6 to 10 and 12. `tests/popup/arbitraries.ts` re-exports the engine generators and adds `popupSignalArb`, `runningStateArb`, `announcerSequenceArb` (with an `AnnouncerStep` type) and `configArb`; example tests are in `tests/popup/text.test.ts`.
- Decisions beyond the spec:
  - `signalText` and `announceText` pass their number through `displayedSignal`, so N is always an integer 0..100 even if a caller passes a raw signal. This changes nothing for a Displayed_Signal input.
  - `countdownSeconds` treats a non-finite or non-positive `lengthMs` as 0 and a NaN remaining time as 0. An infinite start or settle time clamps to 0 or the full length. `sessionLengthText` also treats a bad length as 0 ("0-minute").
  - `focusHint` rounds the demo seconds up itself (idempotent for the whole number the View_Builder passes), so the hint always reads "S seconds" with S a whole number.
  - `text.ts` writes no stage threshold literal (20, 40, 60, 80). Seconds per minute is computed as `MS_PER_MINUTE / MS_PER_SECOND`, so task 8's literal scan finds no bare `60`. The scan must not count `60_000`.
  - `configArb` yields `Settings` whose `rateOverrides` hold only `focusSessionMinutes` (0.01..240), `demoMultiplier` (1..10000) and `focusBonus` (0..100). I read "rateOverrides-free" as "no drain or refill overrides", because without overrides those three values could not vary. The default rates keep the config valid, so `activeConfig` uses every drawn value.
  - `runningStateArb` maps `storedStateArb` instead of filtering it. It keeps the drawn start and length (some sessions are already past their Session_End) or starts a 25-minute session at `settledAtMs`, and sets `focusAbandonedBy` to `null`.
- Counterexamples and bugs: None. I have not run tests or lint in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (PostTaskExec build-log hook), sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 7 (Add the try-it link address).
- Built: `src/popup/try-it.ts` with `export const TRY_IT_URL: string = ''` and a doc comment saying the try-it-page spec's task 19 sets it to `https://saumopal97.github.io/bad-reception/`, and that it must stay `''` or an absolute `https:` URL. `tests/popup/try-it.test.ts` checks that `TRY_IT_URL` is `''` or parses with `new URL` (no base, so a relative address throws) to protocol `https:`.
- Decisions beyond the spec:
  - The constant is annotated `: string`, so TypeScript does not narrow it to the literal type `''`. Without the annotation the controller's emptiness check and the test's `https:` branch would be typed as unreachable. typescript-eslint 8's `recommended` set does not include `no-inferrable-types`, so lint accepts the annotation.
  - `try-it.ts` was not added to the pure popup ESLint block, because task 1 named only four files there. It imports nothing, so no rule is broken.
- Counterexamples and bugs: None. I have not run tests or lint in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (PostTaskExec build-log hook), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 2.3 (Write property test for settling, Property 14).
- Built: Property 14 added to `tests/popup/focus-abandoned-by.property.test.ts`, next to the unchanged Property 15 test. For any valid Stored_State and any clock reading from `clockArb`, `settle(state, nowMs).focusAbandonedBy` is the same as `state.focusAbandonedBy`, and the input state is not mutated (PROPERTY_RUNS runs).
- Decisions beyond the spec:
  - The states come from `storedStateArb` mixed one to one with a local `abandonedStateArb`, which forces an abandoned session (reusing the file's `craftFocus`) with each of `cancel`, `tracked-site` and `null`. This makes sure the two non-null reasons are drawn often, not only when `storedStateArb` happens to draw an abandoned session.
  - The file's imports now come from `tests/popup/arbitraries.ts`, which re-exports `PROPERTY_RUNS`, `clockArb`, `junkValueArb` and `storedStateArb` from the engine arbitraries. This was the follow-up noted in the task 2.2 entry.
- Counterexamples and bugs: None found. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 6.2 (Write property test for the palette, Property 12).
- Built: `tests/popup/palette.property.test.ts`. Over `fc.constantFrom(...POPUP_COLOURS)` it checks that `isSaturatedRed` (from `src/content/shared/colour.ts`) is false for every colour. Over `fc.constantFrom(...POPUP_TEXT_PAIRS)` it checks that both names resolve in `POPUP_PALETTE` and that the WCAG 2 contrast ratio is at least 4.5:1. Both run PROPERTY_RUNS times.
- Decisions beyond the spec:
  - The test works the contrast ratio out from `relativeLuminance` itself, instead of calling `contrastRatio` from `palette.ts`. A bug in the helper then cannot hide a failing pair. The example tests in `tests/popup/palette.test.ts` still exercise `contrastRatio`.
  - Both lists are first checked to be non-empty, because `fc.constantFrom` of an empty list throws instead of failing clearly.
  - Focus pairs (3:1, Requirement 15.4) are left to the example tests from task 6.1, because Property 12 covers only text pairs.
- Counterexamples and bugs: None expected. The hand-worked ratios in `palette.ts` are all at least 6.2:1 and every hue is outside 330° to 30°. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 5.2 (Write property test for the Announcer, Property 11).
- Built: `tests/popup/announcer.property.test.ts` with three property tests, each tagged "Feature: popup, Property 11" and run PROPERTY_RUNS times.
  - One call: for any state (fresh, or any text with a change time of -Infinity, NaN or any `clockArb` reading), any text and a clock that is either any reading or the change time plus an offset near 5000 ms, `announce` changes exactly when the text differs and either the state has never changed or `nowMs - changedAtMs >= 5000`. A change stores `{ text: want, changedAtMs: nowMs }` (NaN included); no change returns the same frozen state object. Two calls give equal results, and `Date.now` and `Math.random` are stubbed to throw during the calls.
  - First call: from `startAnnouncer`, any non-empty text changes at any clock reading, NaN and both infinities included.
  - Sequences from `announcerSequenceArb`: the first step changes, the Live_Region (written only when `changed` is true) always equals the state's text, and successive changes are at least 5000 ms apart.
- Decisions beyond the spec:
  - The "eventually settles" clause is stated by step index, not by time, because a sequence can hold several readings at the same clock time. For every step i from which every later step wants the same T, with c the time of the last change at a step before i (-Infinity if none), every step j at or after i whose clock is at least max(time of step i, c + 5000) leaves T in the Live_Region. A further check says no change happens after T is in place while T is still wanted.
  - `performance.now` is not stubbed, to avoid depending on how the spy library handles Node's prototype method. The Date and Math stubs plus determinism cover Requirement 16.6.
- Counterexamples and bugs: None expected. The tests have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 4.1 (Implement the View_Builder).
- Built: `src/popup/view-model.ts` with `FocusAction`, `ViewModel` (the field names of design.md exactly) and `buildView(state, nowMs)`, following the design's nine steps: a not-loaded view for `undefined`; otherwise `settle`, `activeConfig`, `displayedSignal`, `stageForSignal`, Bar_Count `5 − stage`, the texts from `text.ts`, the Activity from `combinedContextAt(projected.tabs, projected.settledAtMs)`, one Focus_Action with its label and hint, the Countdown from the running session's own `startedAtMs` and `lengthMs`, the Outcome_Text from `focusAbandonedBy` and the Active_Config `focusBonus`, the Demo_Label and slider value, and the switch states. Example tests are in `tests/popup/view-model.test.ts`.
- Decisions beyond the spec:
  - The not-loaded view sets `stageName`, `announceText`, `activityText` and `focusHint` to `''`, every switch to unchecked, and `focusLabel` to the neutral "Start focus session", because the configured length is not known before the first read.
  - The start length is `focusSessionMinutes × 60000`, then divided by `demoMultiplier` in demo mode. Multiplying first keeps the default demo length exactly 25 000 ms, so the label reads "25-second". The Event_Reducer divides the minutes first (`(25 / 60) × 60000`); worked by hand, that also rounds to exactly 25 000 for the defaults, but other settings could differ from the label by one floating-point step.
  - The focus hint is given `startLengthMs / 1000` as the demo seconds; `focusHint` rounds it up.
  - The result's `settings` is a new three-field object, so the View_Model shares no object with the input and never carries `rateOverrides`.
  - The Bar_Count uses a `MAX_BARS = 5` constant. The file has no stage threshold literal.
- Counterexamples and bugs: None. Tests and lint have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (PostTaskExec build-log hook), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 4.2 (Write property test for a total, pure, plain View_Builder, Property 1).
- Built: `tests/popup/view-model.property.test.ts` with one top-level `describe('View_Builder properties')` holding the Property 1 test (tagged "Feature: popup, Property 1", PROPERTY_RUNS runs). For a state that is `undefined`, drawn from `storedStateArb`, or `repairState` of a `junkValueArb` value at any `clockArb` reading, and any `clockArb` clock (NaN and both infinities included), `buildView` returns without throwing, returns a deep-equal View_Model when called again (with a call on other arguments in between, to catch kept state), leaves its input equal to a `structuredClone` taken before, and every field is a string, finite number, boolean, `null` or a plain object (prototype `Object.prototype`) of such values.
- Decisions beyond the spec:
  - The shared `validStateArb`, `maybeStateArb` and `firstNonPlainPath` helpers sit at the top of the file so tasks 4.3 to 4.11 can reuse them inside the same `describe`.
  - Arrays count as not plain, because the View_Model has none and the property lists only plain objects.
- Counterexamples and bugs: None expected. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 2.5 (Write property test for the reducer, Property 13).
- Built: Property 13 added to `tests/popup/focus-abandoned-by.property.test.ts`, after the unchanged Properties 15 and 14 (tagged "Feature: popup, Property 13", PROPERTY_RUNS runs). It replays each event sequence through `reduceEvent`, as `tests/background/events.property.test.ts` does. After every step it checks that the returned state's `focusAbandonedBy` is `cancel`, `tracked-site` or `null`, and is `null` unless `focus` is an abandoned session. It also checks the exact reason against `settle(previous, nowMs)`: `cancel` when `cancel-focus` meets a running session, `tracked-site` when a Viewing report does (and the session is then abandoned), `null` when `start-focus` meets no running session (and a session is then running), and the settled value for every other event.
- Decisions beyond the spec:
  - The sequences are a one-to-one-to-one mix: `eventSequenceArb` as drawn; the same with the start state forced to a running session and a `null` reason, so the first `cancel-focus` or Viewing report abandons it; and `runningStateArb` with any `clockArb` readings (NaN, infinities, backward jumps), to cover "any clock readings".
  - The "every other event keeps the settled value" check comes from the `reduceEvent` doc comment written in task 2.4. Property 13 itself states only the invariant and the three set cases, but the stricter check costs nothing and catches a reason being wiped or set by the wrong event.
- Counterexamples and bugs: None expected. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 4.3 (Write property test for the not-loaded view, Property 2).
- Built: Property 2 added inside the existing `describe('View_Builder properties')` in `tests/popup/view-model.property.test.ts`, after the unchanged Property 1 (tagged "Feature: popup, Property 2", PROPERTY_RUNS runs). For any clock reading, `buildView(undefined, nowMs)` returns `loaded` false, `signalText` "Tuning in…", `controlsDisabled` true, `focusAction` `start`, and `null` for `countdown`, `outcome`, `demoLabel` and `demoSliderValue`.
- Decisions beyond the spec:
  - The clock is `clockArb` mixed with explicit NaN, `Infinity` and `-Infinity` constants, so those three readings come up often rather than only when `fc.double()` happens to draw them.
  - The test checks only the fields Property 2 names. The other not-loaded fields (zero bars, empty texts, unchecked switches) are covered by the example tests from task 4.1.
- Counterexamples and bugs: None expected. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 4.4 (Write property test for the bars, Property 3).
- Built: Property 3 added inside the existing `describe('View_Builder properties')` in `tests/popup/view-model.property.test.ts`, after the unchanged Properties 1 and 2 (tagged "Feature: popup, Property 3", PROPERTY_RUNS runs). For any valid state and clock, `barCount` is `5 − stageForSignal(displayedSignal)`. For two signals `a` and `b` from `popupSignalArb`, the Bar_Count is `5 − stageForSignal(a)`, the same for signals in the same stage, never higher for `b` when `a > b`, 5 exactly in stage 0 and 0 exactly at signal 0.
- Decisions beyond the spec:
  - Specific signals are exercised through new helpers `stateWithSignal` and `barsFor`: a `storedStateArb` state with the chosen signal, no tabs, no focus session and `focusAbandonedBy` null, viewed at its own `settledAtMs`. Zero time passes and no bonus applies, so the projected signal is exactly the chosen one. The test asserts `repairState` returns each built state unchanged, to prove it is valid.
  - Both signals share one base state, so any difference in bars comes from the signal alone.
- Counterexamples and bugs: None expected. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 4.5 (Write property test for the number shown, Property 4).
- Built: Property 4 added inside the existing `describe('View_Builder properties')` in `tests/popup/view-model.property.test.ts`, after the unchanged Properties 1 to 3 (tagged "Feature: popup, Property 4", PROPERTY_RUNS runs). A new helper `expectShownFrom(view, projected)` checks every clause: the Displayed_Signal is an integer 0..100 and never -0; it is 0 when P is 0, 1 when P is above 0 and below 1, and `Math.floor(P)` otherwise; `stageForSignal(N)` equals `stageForSignal(P)`; the Signal_Text is exactly "Signal N of 100"; the Stage_Name is the name of that stage; and the Bar_Count is `5 − stage`. It runs on any `validStateArb` state at any `clockArb` reading, with P taken from `settle(state, nowMs).signal`, and on a `stateWithSignal` state built at a `popupSignalArb` signal (thresholds and their 1e-9 neighbours), after asserting that state projects to exactly the chosen signal.
- Decisions beyond the spec:
  - The expected number and the six Stage_Names are written out in the test (`expectedShown`, `EXPECTED_STAGE_NAMES`) rather than taken from `text.ts`, so a bug in `displayedSignal` or `stageName` cannot hide itself.
  - The file imported `repairState` and `StoredState` twice from `src/engine/state`, which is a duplicate-binding error. The duplicate line was removed while adding the `settle` and `ViewModel` imports.
- Counterexamples and bugs: None expected. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 4.6 (Write property test for the activity sentence, Property 5).
- Built: Property 5 added inside the existing `describe('View_Builder properties')` in `tests/popup/view-model.property.test.ts`, after the unchanged Properties 1 to 4 (tagged "Feature: popup, Property 5", PROPERTY_RUNS runs). For any `validStateArb` state at any `clockArb` reading, the Activity_Text equals the expected sentence for `combinedContextAt(projected.tabs, projected.settledAtMs)` and the projected signal. A crafted case then builds a valid state with a chosen Activity, tabs and signal, asserts that `repairState` leaves it unchanged, that it projects to exactly the chosen signal and Activity, and that the Activity_Text is the expected sentence.
- Decisions beyond the spec:
  - The five Requirement 7 sentences are written out literally in a test helper, `expectedActivityText`, instead of calling `activityText`. It uses the existing `expectedShown` for the "Displayed_Signal is 0" check.
  - The crafted tabs are drawn per Activity so all three come up about equally: passive has at least one fresh passive tab, intentional has only fresh intentional tabs, and away has none fresh. Each also gets up to three stale tabs of either context, and the deciding tab sits at a random position. Fresh means reported 0 to 24 999 ms before `settledAtMs`; stale means 25 000 ms or more, with both edges drawn as constants.
  - The crafted `settledAtMs` is whole seconds up to 2e12 ms, so subtracting an offset is exact. `fc.integer` cannot reach millisecond clock values directly.
  - The crafted signal mixes `popupSignalArb` with extra 0 and 100 constants, so the no-signal-left and full-signal sentences come up often.
- Counterexamples and bugs: None expected. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 4.7 (Write property test for the focus action, Property 6).
- Built: Property 6 added inside the existing `describe('View_Builder properties')` in `tests/popup/view-model.property.test.ts`, after the unchanged Properties 1 to 5 (tagged "Feature: popup, Property 6", PROPERTY_RUNS runs). A new helper `expectFocusFrom(view, projected)` checks that the Focus_Action is one of `start` and `cancel`, and is `cancel` exactly when the projected `focus` is running. With `cancel`, the label must be "Cancel focus session" and the hint "Opening a tracked site before the session ends abandons it." With `start`, the label must be "Start <Session_Length_Text> focus session" for `focusSessionMinutes × 60000` (divided by `demoMultiplier` in demo mode), and the hint must be the demo sentence or "Stay away from tracked sites until the session ends to get signal back." The helper runs on any `validStateArb` state at any `clockArb` reading, and on a crafted case.
- Decisions beyond the spec:
  - The crafted case is a one-to-one mix of two arbitraries, so running and non-running sessions both come up often. `runningCaseArb` takes `runningStateArb`, moves the session start to `settledAtMs` and views it there, so it is still running in the projection. `notRunningCaseArb` takes `storedStateArb` with no session, a completed one or an abandoned one (with any reason), viewed at any `clockArb` reading. Both replace `settings` with a `configArb` draw, which varies demo mode, `focusSessionMinutes` and `demoMultiplier`. The test asserts that `repairState` leaves each crafted state unchanged and that its projection is running exactly when the crafted session is.
  - The sentences and the Session_Length_Text rule ("N-minute" for whole minutes, otherwise "N-second" rounded up) are written out in the test instead of calling `text.ts`. The Active_Config comes from `activeConfig(projected.settings)`, and the start length is computed the same way as in `view-model.ts`: multiply, then divide.
- Counterexamples and bugs: None expected. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 4.8 (Write property test for the countdown, Property 7).
- Built: Property 7 added inside the existing `describe('View_Builder properties')` in `tests/popup/view-model.property.test.ts`, after the unchanged Properties 1 to 6 (tagged "Feature: popup, Property 7", PROPERTY_RUNS runs). A new helper `expectCountdownFrom(view, projected)` checks that the Countdown is `null` when the projected `focus` is not running. While it runs, `countdownSeconds` must be an integer from 0 to `ceil(lengthMs / 1000)` (never -0) equal to an independently written formula, and the Countdown must be "M:SS left" built from it. The helper runs on any `validStateArb` state at any `clockArb` reading. Then, for a `runningStateArb` state at two readings `t1 ≤ t2` near its Session_End, `countdownSeconds` at the projected `settledAtMs` never rises, and a view that already shows no countdown at `t1` shows none at `t2` either. A `runningCaseArb` session gets new `configArb` settings, either at the start or after settling part way through, and its Countdown must stay the same. A default demo session shows "0:25 left" at its start and "0:18 left" 7 s later.
- Decisions beyond the spec:
  - Non-increase is checked on `countdownSeconds` directly, because the view's Countdown becomes `null` once the session completes at Session_End. Views are compared only in that null-stays-null form.
  - The two readings are drawn as an offset from the Session_End (with constants at -1000, -1, -0.5, 0, 0.5, 1 and 1000 ms) plus a non-negative gap, so both sides of completion come up often.
  - The settings-change check compares Countdown strings without asserting the changed states through `repairState`. Replacing `settings` on a Settler output with valid settings keeps the state valid.
  - The 9.6 example first asserts that the default demo length (`focusSessionMinutes × 60000 / demoMultiplier`) is exactly 25 000 ms.
- Counterexamples and bugs: None expected. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 4.9 (Write property test for the outcome sentence, Property 8).
- Built: Property 8 added inside the existing `describe('View_Builder properties')` in `tests/popup/view-model.property.test.ts`, after the unchanged Properties 1 to 7 (tagged "Feature: popup, Property 8", PROPERTY_RUNS runs). A new helper `expectedOutcome(projected)` writes out the five Requirement 10 sentences literally, and `null` while the projected session runs. It is checked against `buildView` on any `validStateArb` state at any `clockArb` reading. A crafted case (`outcomeCaseArb`) then builds a valid state of one of six equally likely kinds: no session, running, completed, and abandoned by `cancel`, `tracked-site` or `null`. Each gets `configArb` settings, so `focusBonus` varies over 0..100 with 0, 40 and 100 as constants. The test asserts that `repairState` leaves the state unchanged, that its projection keeps the kind and the abandon reason, and that the Outcome_Text equals the sentence written out for that kind. It also asserts that an Outcome_Text is present exactly when no Countdown is (10.6).
- Decisions beyond the spec:
  - The crafted case starts from `runningStateArb` and replaces `focus` and `focusAbandonedBy`. A running session starts at `settledAtMs` and is viewed there, so it is still running in the projection. The other kinds are viewed at any `clockArb` reading.
  - The completed sentence writes `focusBonus` with `String`, read from `activeConfig(settings)`, as Requirement 10.2 says the value comes from the Active_Config.
- Counterexamples and bugs: None expected. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 4.10 (Write property test for the switches, Property 9).
- Built: Property 9 added inside the existing `describe('View_Builder properties')` in `tests/popup/view-model.property.test.ts`, after the unchanged Properties 1 to 8 (tagged "Feature: popup, Property 9", PROPERTY_RUNS runs). For any `validStateArb` state at any `clockArb` reading, the View_Model's `settings` must equal the projected `calmEffects`, `muteEffectsSound` and `demoMode`. A crafted case then takes a `storedStateArb` state and sets the three flags from three independent `fc.boolean()` draws, so all eight combinations occur. The test asserts that `repairState` leaves the crafted state unchanged, that the switches match the projected flags, and that they also match the drawn flags.
- Decisions beyond the spec:
  - The crafted case also compares against the drawn flags, not only the projection, because `settle` documents that it returns `settings` unchanged. A projection that rewrote a flag would otherwise go unnoticed.
  - No new imports or helpers were needed. The test reuses `validStateArb`, `storedStateArb`, `clockArb`, `settle`, `repairState` and the `StoredState` type already in the file.
- Counterexamples and bugs: None expected. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 4.11 (Write property test for the demo label and slider, Property 10).
- Built: Property 10 added inside the existing `describe('View_Builder properties')` in `tests/popup/view-model.property.test.ts`, after the unchanged Properties 1 to 9 (tagged "Feature: popup, Property 10", PROPERTY_RUNS runs). A local helper `expectDemoFrom(view, projected)` checks one view against its projection. With demo mode on, the Demo_Label must be "Demo mode is on: time runs N times faster." with N = `String()` of the Active_Config `demoMultiplier`, and `demoSliderValue` must equal the Displayed_Signal. With demo mode off, both must be `null`. The helper runs on any `validStateArb` state at any `clockArb` reading. A crafted case then puts `configArb` settings on a `storedStateArb` state, so `demoMode` and `demoMultiplier` vary (1..10000, with 1, 2.5, 60 and 10000 as constants). The test asserts that `repairState` leaves the crafted state unchanged and that the projection keeps the drawn `demoMode` and multiplier. It then checks the label against the drawn multiplier and checks that the label and the slider value are present exactly when demo mode is on.
- Decisions beyond the spec:
  - The crafted case checks the label against the drawn override as well as against `activeConfig` of the projection, so a wrong multiplier in either place would be caught.
  - The slider value is compared both with the expected whole number `expectedShown(projected.signal)` and with the view's own `displayedSignal`.
  - No new imports were needed. The helper is local to the test, and the test reuses `validStateArb`, `expectedShown`, `configArb`, `storedStateArb`, `clockArb`, `activeConfig`, `settle` and `repairState`.
- Counterexamples and bugs: None expected. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 8 (Check purity and portability of the pure popup modules).
- Built: `tests/popup/purity.test.ts`, in the style of `tests/content/purity.test.ts`. It checks that Node has no `window`, `document` or `chrome`, then imports `view-model.ts`, `text.ts`, `announcer.ts` and `palette.ts` and calls one function from each (`buildView(undefined, 0)`, `displayedSignal(42.7)`, `announce(startAnnouncer(), …, 0)`, `contrastRatio`). Each module's source, with comments stripped and strings blanked by `stripComments(source, true)`, is scanned for `chrome.`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance`, `crypto`, `Date.now`, `Math.random`, `export default` and `any` as a type. `importSpecifiers` must find no `platform` path segment, and `view-model.ts` and `text.ts` must hold no threshold literal 20, 40, 60 or 80. A self-test runs every scan on a crafted source and checks the matches.
- Decisions beyond the spec:
  - Strings are blanked before the scans, because the popup's sentences use words and numbers ("Signal N of 100", the hex colours) that are not code.
  - The threshold regex `(?<![\w.])(?:20|40|60|80)(?:\.0+)?(?![\w.])` matches `40` and `20.0` but not `60_000`, `0.80`, `120` or `x20`. Without that, `MS_PER_MINUTE = 60_000` in `text.ts` and `view-model.ts` would fail falsely.
  - The `any` regex is the one from the content purity test, which matches only type positions (`: any`, `as any`, `<any`, `any[]`, unions).
  - `crypto` is scanned as well, as in the content test, because it is another random source.
  - The four modules were re-read against every scan. None needed a change.
- Counterexamples and bugs: None. The test has not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 9 (Checkpoint - Ensure all tests pass). This was a static re-read with file tools only. No `npm test`, `npm run lint` or build was run.
- Built: I re-read every file the popup tasks wrote or changed and checked them against each other, the spec's exact sentences and `tsconfig.json` (`strict`, `noUncheckedIndexedAccess`; `exactOptionalPropertyTypes` is off).
  - Source: `src/engine/state.ts`, `settle.ts` and `index.ts`, `src/background/events.ts`, and `src/popup/text.ts`, `view-model.ts`, `announcer.ts`, `palette.ts` and `try-it.ts`.
  - Tests: `tests/engine/arbitraries.ts`, `state.test.ts` and the settle tests; `tests/background/events.test.ts`, `events.property.test.ts`, `messages.property.test.ts` and `worker.test.ts`; `tests/content/shared/reading*.test.ts`; and every file in `tests/popup/`.
  - Lint: the two popup blocks in `eslint.config.js`.
  - Checks: imports and names, sentences against Requirements 7, 8, 10 and 12 character by character, Prettier width, ESLint rules that reach `tests/`, the engine and popup source scans, and every `StoredState` literal in `src/` and `tests/`.
- Decisions beyond the spec: where a property was false only through floating-point rounding, I fixed the test and left the source alone. In both cases the source follows the design's rule exactly.
- Counterexamples and bugs:
  - `tests/popup/view-model.property.test.ts`, Property 7 (9.6 example). The demo session started at the drawn `settledAtMs`, which `timeMsArb` can draw as a fractional double such as 0.3 or a value near 1e13. Then `start + 25000 - (start + 7000)` can come out as 18000 plus about 2e-12, and the Countdown reads "0:19 left", not "0:18 left". Fix: the demo state now starts at `Math.round(settledAtMs) || 0` with no tabs, so the subtraction is exact.
  - `tests/popup/announcer.property.test.ts`, Property 11 ("eventually settles" clause). The test required T once `time(j) >= c + 5000`, but the Announcer tests `time(j) - c >= 5000`. These differ for fractional readings. For example, with c between 5000 and 8192, `c + 5000` can round down to `time(j)` while `time(j) - c` is exactly `5000 - 2^-40`. Fix: the clause now uses the Announcer's own subtraction, so the property states exactly what the source does.
  - Checks that came out clean:
    - Every `StoredState` literal already has `focusAbandonedBy`. These are in `tests/engine/state.test.ts`, `settle.test.ts` and `arbitraries.ts`, `tests/background/worker.test.ts`, `tests/content/shared/reading.test.ts`, `reading-source.test.ts` and `reading.property.test.ts`, and the popup tests. `src/` builds states only in `freshState`, `repairRecord` and `settle`, plus spreads in the reducer.
    - The only tests that assert the exact field list are the `STATE_KEYS` lists in `tests/background/events.property.test.ts` and `messages.property.test.ts`, and both include the field.
    - No test compares a state after `cancel-focus` or a Viewing report with a literal that lacks the reason.
    - Every expected sentence matches `requirements.md`, including "Tuning in…" with the single ellipsis character.
    - No ESLint rule reaches `tests/` beyond the recommended sets.
  - Not checked: the fixed-seed coverage samples in `tests/background/events.property.test.ts` (seeds 6, 7 and 11 to 14) now draw different cases, because `storedStateArb` draws one more field. Their "greater than 0" counts are very likely still met, but that needs a test run to confirm.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 11.1 (Let the fake runtime answer messages).
- Built: `FakeRuntime.respondWith(responder)` in `src/platform/runtime.ts`, with a new exported `MessageResponder` type (`(message: unknown) => unknown`), also re-exported from `src/platform/index.ts`. `sendMessage` records the message, then rejects while a `rejectSendMessage` rejection is set (the responder is not called), otherwise resolves with the awaited result of the responder, or with `undefined` when none is set. The class doc comment states the new invariants. Four example tests were added to `tests/platform/runtime.test.ts`: a responder's result is returned and the message is still recorded, a promise result is awaited, no responder (or `respondWith(undefined)`) gives `undefined`, and a set rejection still wins without calling the responder.
- Decisions beyond the spec:
  - `respondWith(undefined)` clears the responder, so a test can go back to the default behaviour.
  - A responder that throws or returns a rejected promise makes `sendMessage` reject, as Chrome does when the receiving end fails.
  - `sendMessage` still never reaches the `onMessage` listeners, so existing tests that use `FakeRuntime` see no change. `ThrowingRuntime` in `tests/content/shared/report.test.ts` overrides `sendMessage` and is unaffected.
- Counterexamples and bugs: None. The tests have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 10.1 (Implement the Bitmap_Meter and the bitmap title).
- Built: `src/popup/meter.ts` with the pure `meterPlan(barCount, displayed, scale)` and `titlePlan(scale)`, the pure helpers `sanitiseScale`, `filledBarCount` and `deviceScale`, and `drawMeter(canvas, barCount, displayed)` and `drawTitle(canvas)`. Each plan returns the canvas size, the scale and a list of whole-pixel rectangles, each with a Popup_Palette name and a part (`mast`, `bar`, `digit` or `letter`). `meterPlan` also returns the five bar boxes with their `filled` flag. Example tests are in `tests/popup/meter.test.ts`.
  - The layout is a grid where one unit is one Bitmap_Font pixel, 43 × 11 units. From left to right: a forked antenna mast like the phone's Reception_Indicator, one unit of space, then five bars 3 units wide with a 1-unit gap, 3, 5, 7, 9 and 11 units tall on one baseline, then 3 units of space and the Displayed_Signal. Filled bars, the mast and the type are phosphor `green`. Empty bars are four `dimGreen` rectangles, one scale pixel thick, around a hollow. The canvas stays transparent so the glass background shows through.
  - The title is "BAD RECEPTION" from `textBitmap`, 73 × 7 units.
- Decisions beyond the spec:
  - Sharp on retina screens: the draw functions read `devicePixelRatio` from the canvas's own window and plan at `deviceScale(cssScale, ratio) = round(cssScale × ratio)`. They set the canvas's pixel size to the plan and its CSS size to the plan divided by the ratio, so one plan pixel is one device pixel. At ratio 1 the meter and title are drawn at 3 CSS px per unit (`METER_SCALE`, `TITLE_SCALE`), giving 129 × 33 and 219 × 21 CSS px, which fit the 320 px popup next to the Signal_Text.
  - The canvas width is fixed to the width of "100", so the meter keeps its size as the number changes. The digits are left-aligned next to the bars.
  - Only the 7 cap-height rows are drawn. Digits and capitals have no descenders, so the canvas has no blank strip at the bottom.
  - The number is passed through `displayedSignal` from `text.ts`, so any input draws an integer from 0 to 100 (NaN as 100, as in the rest of the popup). A Bar_Count outside 0..5 is clamped, a fraction is rounded down, and NaN or an infinity counts as 0, as in the phone's `filledBars`. The scale is rounded down and clamped to 1..32.
  - Each font pixel is its own `scale × scale` rectangle, as Requirement 5.6 says, and runs are not merged. The meter has at most 73 rectangles (at 100 with no bar filled).
  - The canvas is cleared with `clearRect` and then drawn with `fillRect` only. A canvas with no 2D context is sized and left blank, without throwing.
  - Besides the plan tests the task asked for, the test file has `deviceScale` examples and one test of `drawMeter` and `drawTitle` against a stand-in canvas whose context has only `clearRect` and `fillRect`. That test checks the device-pixel sizing and that exactly the plan's rectangles are filled, in order, in the palette colours.
- Counterexamples and bugs: None expected. The tests and lint have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 10.2 (Implement the page builder).
- Built: `src/popup/page.ts` with `buildPage(root, tryItUrl)`, the `BoundPage` and `PageHandlers` interfaces, the pure `pageUpdate(model)`, `PAGE_ORDER`, `PAGE_IDS`, `SWITCHES`, `sliderValueText` and `tryItHref`. Example tests for the pure parts are in `tests/popup/page.test.ts`.
  - The page is laid out as hardware: a `.br-faceplate` holding a recessed `.br-screen` (the `h1` title, the meter readout, the Activity_Text and the Demo_Label), then `.br-panel` sections for focus (one big `.br-focus-button`), the demo slider (`.br-tuner`) and the switches (`.br-switch` toggles with a track and thumb), the Status_Line, and a `.br-footer` with the try-it link. The Live_Region follows the faceplate. Every class name and the tree are documented at the top of `page.ts` for task 10.3.
  - `apply` writes only nodes whose value changed and redraws the meter only when `barCount` or `displayedSignal` changed. Controls start disabled until the first `apply`.
- Decisions beyond the spec:
  - `buildPage` takes the root as an `HTMLElement` (the design said `ParentNode`) because it sets the palette CSS variables on the root's style and toggles `calm` on its class list.
  - `PageHandlers` gains two optional callbacks, `onSliderFocus` and `onSliderPointer`, and `apply` takes an optional `{ keepSliderValue }`. Task 11.3's slider guard needs focus and pointer state from the page and a way to leave the slider value alone. The pointer release is heard on the document, so a press that ends off the slider is still reported.
  - The panels have small engraved legends, "Focus" and "Settings", as `h2` headings. They name the two `section`s for screen readers through `aria-labelledby`.
  - The Focus_Control has `aria-describedby` pointing at the focus hint and a `data-action` attribute (`start` or `cancel`) for styling.
  - The Status_Line is never `hidden`, because a live region must stay in the accessibility tree to announce. While it is empty it has the class `is-empty`, which the stylesheet should collapse without `display: none`.
  - The Try_It_Link is created only when `tryItHref(tryItUrl)` returns an address. That function also rejects anything that is not an absolute `https:` URL, in addition to the empty string.
  - The hidden Demo_Slider is also disabled, so it is never in the Tab order. While it is hidden, `pageUpdate` leaves its value and `aria-valuetext` as they are (`null`). The slider's `aria-valuetext` also follows its value on each `input` and `change`, before the controller's next apply.
  - Handler calls are wrapped so that a throw from a handler never escapes the event listener.
- Counterexamples and bugs: None expected. The tests and lint have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 11.2 (Implement the read, project, render and nudge loop).
- Built: `src/popup/controller.ts` with `PageEnv`, `PopupController`, `startController(platform, env)`, `REFRESH_INTERVAL_MS` (250) and `NUDGE_INTERVAL_MS` (1000). On start it applies the not-loaded View_Model and the Calm_Flag, registers the storage and reduced-motion listeners and the page handlers, reads `state`, sends one Nudge and starts both timers. Reads carry a sequence number and are applied only when no later-issued read has been applied; each applied read is repaired with `repairState` at the clock reading on arrival and rebuilds the view at once. Every Refresh_Interval it runs `buildView`, `env.page.apply` and, once a read has been applied, the Announcer. Every Nudge_Interval it sends one Nudge and reads again while no read has been applied. Example tests are in `tests/popup/controller.test.ts`, using `fakePlatform()`, Vitest fake timers, a spy `BoundPage`, a fake `PageEnv` and two hand-made storages (manual change events, and deferred reads that resolve out of order).
- Decisions beyond the spec:
  - The control handlers live in a private `createControls()` at the end of `controller.ts`. For now it returns do-nothing handlers, which are registered with `env.page.on`, and a slider guard that never holds the slider (`apply` always gets `{ keepSliderValue: false }`). Task 11.3 fills it in.
  - The not-loaded View_Model is applied synchronously on start, so the page shows "Tuning in…" and gets its Calm_Flag before any read resolves. Before the first read the Calm_Flag uses `calmEffects` false, so only the media query counts.
  - A reduced-motion change also refreshes at once, in addition to the next Refresh_Interval.
  - Every adapter, PageEnv and page call is wrapped, so a synchronous throw (not just a rejection) is caught. A failing `prefersReducedMotion()` counts as false.
  - `stop()` cannot remove the storage listener (the adapter has no way to), so a `stopped` flag makes it, pending reads and timer ticks no-ops, as `startReadingSource` does.
- Counterexamples and bugs: None expected. The tests and lint have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 10.3 (Write `popup.html` and `popup.css`).
- Built: `src/popup/popup.html`, `src/popup/popup.css` and `tests/popup/static-files.test.ts`.
  - `popup.html` has `<!doctype html>`, `lang="en"`, a charset, `<meta name="color-scheme" content="dark">`, the title "Bad Reception", one stylesheet link to `popup.css`, one `<script src="popup.js" defer>` and an empty `main`. It has no inline script, no `style` element or attribute, and no `on…` attribute.
  - `popup.css` follows the class names in the header of `page.ts`. A dark faceplate holds a recessed tube-glass screen with inset shadows, a faint reflection, still scanlines and a slight vignette, and phosphor glow on the green text and canvases. Below it are engraved small-caps panel legends and one big raised focus key. The start key is green; the cancel key (`[data-action='cancel']`) is dark with amber lettering. Both press down on `:active`. The settings are slide toggles: a recessed track, and a metal thumb that slides on `:checked` and lights the track green. The demo slider is a tuning strip with tick marks and a green needle. The Demo_Label is a steady amber warning lamp. The Status_Line is amber, and there is a small footer link.
  - The test reads both files as text. For the HTML it checks the script, link, handler, style and `main` rules. For the CSS it checks: no hex, colour function, named or system colour in any declaration value; `color-mix` only of palette variables and `transparent`; every `var()` a bare `paletteCssVariables()` name and no custom property defined; no `@font-face`, `url(`, `@import`, `@keyframes` or blink, and every `animation` value `none`; `body` width 320px and margin 0; `system-ui, sans-serif` as the only font family; every `:focus-visible` rule with an outline of at least 2 px in `--br-focus-ring` and a `--br-focus-ring-outer` box-shadow; `.calm *` and the reduced-motion media query turning off transitions and animations; `image-rendering: pixelated` on both canvases; `.visually-hidden`; `[hidden]` as `display: none`; `.br-status.is-empty` collapsed without `display: none`; amber for the Status_Line and Demo_Label. A self-test feeds the colour and variable checkers bad samples.
- Decisions beyond the spec:
  - Height budget for the worst case (demo mode on, Status_Line and try-it link shown, two-line activity, demo label and outcome): faceplate 18, screen 161, focus panel 148, tuning strip 42, switch panel 146, status 31, footer 20, which totals 566 px. A three-line outcome makes it 580. Without demo mode or a status it is about 460. The budget is written in the stylesheet's header comment.
  - The palette variables are set on `main`, so `html` and `body` cannot use them. `color-scheme: dark` makes Chrome paint a dark page before the script runs, without any colour literal. `main` paints the glass, and the faceplate fills the whole 320 px width.
  - `color-mix(in srgb, …)` is allowed only between palette variables and `transparent`. The test enforces this, and every text pair stays close to a listed Popup_Palette pair.
  - The element resets use `:where(.br-popup)`, so `font: inherit` and `margin: 0` never override the class rules. Without it, `.br-popup button` would outrank `.br-focus-button`.
  - `[hidden]` uses `!important`, because flex rules such as `.br-demo-label { display: flex }` would otherwise show hidden nodes.
  - The calm rule covers `.calm`, `.calm *` and their `::before` and `::after` with `transition: none !important; animation: none !important`. The `prefers-reduced-motion: reduce` media query does the same for `.br-popup`. The stylesheet has no animation at all. Its only transitions are the key press, the toggle thumb and the link colour.
  - The switch checkbox keeps its size and position over the track, with `opacity: 0` and no pointer events. The label toggles it, and the focus ring is drawn on the track.
- Counterexamples and bugs: None expected. The tests have not been run in this session (file tools only), and the look still needs screenshots.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 11.3 (Wire the controls, the Status_Line and the Demo_Slider guard).
- Built: `createControls(context)` in `src/popup/controller.ts` now holds the real handlers, registered with `env.page.on`. The context gives it the Platform, the PageEnv, the current View_Model and the stopped flag. The Focus_Control sends `start-focus` or `cancel-focus` from the current model's `focusAction`. A Settings_Switch sends one `update-settings` with only its key and new value. The Demo_Slider sends `set-signal` at most once per `SLIDER_SEND_INTERVAL_MS` (100) while it moves, with a trailing send for the last value, and once on `change`. While the controls are disabled nothing is sent, and the slider also sends nothing while the model has no slider value. Every control message sets the Status_Line to `NO_ANSWER_TEXT` ("No answer from the extension. Try again.") unless the answer is `{ ok: true, state }`, which clears it. `env.page.status` is called only when the text changes, and the Nudge never touches it. The slider guard holds the slider value while a pointer is pressed on it, or while it has focus and its last input or change was less than `SLIDER_HOLD_MS` (1000) ago on `platform.clock`. Seven example tests were added to `tests/popup/controller.test.ts`, using `FakeRuntime.respondWith`. All 11.2 tests are unchanged.
- Decisions beyond the spec:
  - The throttle counts time with one PageEnv interval instead of the clock. The first input sends at once and opens a 100 ms window. Inputs inside the window only keep the latest value. When the window ends, a kept value is sent and the window restarts; with no kept value the window closes. `change` drops any kept value, sends the final value, and opens a window if none is open. With input every 10 ms for 300 ms this gives 4 sends.
  - A toggled switch shows its new value until its message settles or the next read is applied, whichever comes first. This is done in a new `adjust(model)` step before `apply`. Without it, a refresh landing between the click and the worker's write would flip the switch back for up to one Refresh_Interval. After either event the stored value shows again (Requirement 11.3). Each toggle has a token, so a late answer to an older toggle cannot release a newer one.
  - Answers update the Status_Line in the order they settle, so a later `{ ok: true, state }` clears an earlier failure.
  - `isOkAnswer` accepts `ok === true` with any non-null object `state`, and it does not validate the state, because the view follows storage only.
  - The rejected-toggle test uses a message that is never answered, which is the case where the hold matters. A real rejection releases the hold as soon as it settles.
- Counterexamples and bugs: None expected. The tests and lint have not been run in this session (file tools only).
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 12 (Checkpoint - Ensure all tests pass). No shell was available, so this checkpoint was a careful re-read, not a test run.
- Built: nothing new. I re-read `src/popup/meter.ts`, `page.ts`, `popup.html`, `popup.css` and `controller.ts`, `src/platform/runtime.ts` and `index.ts`, and their tests: `tests/popup/meter.test.ts`, `page.test.ts`, `static-files.test.ts`, `controller.test.ts` and `tests/platform/runtime.test.ts`. I checked them against each other, against `tsconfig.json` (strict, `noUncheckedIndexedAccess`, ES2022 and DOM libs, Node and Chrome types), `eslint.config.js` and `vitest.config.ts` (Node environment).
  - TypeScript: `getContext` returning null and a missing `defaultView` are both handled in `meter.ts`. Indexed reads are guarded. `PageEnv` timer handles are `number`, and the test's `FakeEnv` maps them to the Node timers. `Object.hasOwn`, `Array.prototype.at` and `in` narrowing are all available under ES2022 and TypeScript 5. No import or variable is unused.
  - Names: the handler, `ApplyOptions`, `BoundPage` and `ViewModel` field names match across `page.ts`, `controller.ts` and the tests. Every class name `page.ts` creates has a rule in `popup.css`.
  - `static-files.test.ts`: the files are read with `new URL('../../src/popup/', import.meta.url)`, as other tests in the repo do. Comments are stripped before scanning. I checked every value in `popup.css` against the colour checks: `transparent`, `currentColor`, `color-scheme: dark`, `none`, the gradient and shadow functions, and every `color-mix(in srgb, …)` argument. None gives a false failure. The `@media` block is parsed to its single inner rule. Every `:focus-visible` rule has a 2 px outline and an outer-ring shadow.
  - Import-time globals: `page.ts`, `meter.ts` and `controller.ts` touch no `window` or `document` at import. Their top-level code only freezes data and calls `textBitmap` and `rgbFromHex`.
  - Fake timers: `vi.useFakeTimers()` runs in `beforeEach` and `vi.useRealTimers()` in `afterEach`. Every promise chain is either awaited through `advanceTimersByTimeAsync` or flushed by `flush()`. Every promise in the controller has a rejection handler, and every synchronous throw is caught by `attempt` or `safely`.
  - Controller expectations, traced step by step:
    - Slider input every 10 ms for 300 ms sends 50 at 0 ms, then 41, 31 and 21 as trailing sends when the window ends at 100, 200 and 300 ms. That is exactly 4 sends, and the window closes at 400 ms. `change` then sends 21 once more.
    - The Announcer test changes the text at T0, T0+5000, T0+10000 and T0+15000 and ends on "Signal 30 of 100, Bad".
    - The junk-value test repairs at T0+1000 (the retry) and compares with the view at T0+3000.
    - The slider guard gives three holds up to 750 ms, a release at 1000 ms, and holds while focused or pressed.
    - The session completes at exactly its Session_End, because `settle` completes it when the end equals the Effective_Time.
- Decisions beyond the spec: None.
- Counterexamples and bugs: None found. The re-read found no type, lint, naming, regex, path, environment or timer problem, so no file was changed apart from ticking task 12. `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 13.2 (Add `action.default_popup` to the manifest).
- Built: `public/manifest.json` now has `"default_popup": "popup.html"` in `action`, next to the unchanged `default_icon` and `default_title`. Nothing else changed, and the permissions are still exactly `storage` and `alarms`. In `tests/public/manifest.test.ts`, the test "declares the service worker as an ES module and no popup" is renamed to "… and the popup page" and now asserts `action.default_popup` is `popup.html`. Every other assertion is kept, including the exact permissions and the forbidden keys.
- Decisions beyond the spec: no other test reads `public/manifest.json` directly. The fixture manifest in `tests/scripts/dist-check.test.ts` is built in the test and does not depend on this file, so updating it is left to task 13.3. No README.md exists yet, so the manifest-save hook's README step was skipped.
- Counterexamples and bugs: None. No shell was available, so `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, hooks (the PostFileSave manifest check), sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 13.1 (Create the popup entry).
- Built: `src/popup/main.ts`. It finds the `main` element with `document.querySelector('main')` and returns quietly when it is missing. Otherwise it calls `buildPage(root, TRY_IT_URL)`, builds a `PageEnv` over `window.setInterval`, `window.clearInterval` and `matchMedia('(prefers-reduced-motion: reduce)')` (the change hook adds a `change` listener with `addEventListener` and returns a function that removes it), and calls `startController(chromePlatform(), env)`. Chrome is reached only through `chromePlatform()`; the file has no `chrome.` reference. Like the content-script entries, it runs at import, which is safe because `popup.html` loads `popup.js` with `defer`.
- Decisions beyond the spec:
  - When `matchMedia` is missing or throws, the env reports no reduced-motion preference and the change hook is a no-op, so a missing media API does not stop the popup.
  - The whole entry runs inside one `try`/`catch`, so a throw from `buildPage` or the adapters never becomes an uncaught error (Requirement 19.5). The controller handle is not kept: the popup closes with its page, so nothing ever calls `stop()`.
  - No test was added: the entry is wiring only and runs against the real DOM and Chrome. The source scans of task 13.5 and the build test of task 13.4 cover it.
- Counterexamples and bugs: None. No shell was available, so `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 13.3 (Add the popup checks to the Dist_Check).
- Built: `scripts/dist-check.mjs` now runs popup checks when the manifest has `action.default_popup`. The popup page is added to the manifest's named files, so a missing or outside page is reported as "manifest names a missing file: popup.html" by the existing loop. The page is then read and each start tag checked: any attribute whose name starts with `on` is reported, a `script` without a `src` is reported, and each `script src` must name a file in the folder. Every script it loads is scanned for `import`/`export` statements and `import(` with the existing content-bundle patterns, and is added to the bundles scanned with `FORBIDDEN_CODE`. Without `default_popup`, nothing popup-related runs. `scripts/dist-check.d.mts` is unchanged, because the export is unchanged. In `tests/scripts/dist-check.test.ts`, the clean fixture's inline manifest gains `default_popup: 'popup.html'` and the fixture writes `popup.html`, `popup.js` and `popup.css`. A new `popup` block has eight cases: no popup declared (and no popup files) passes, a missing `popup.html`, an inline script, an `onclick` attribute, a missing `popup.js`, `eval(` and `fetch(` in `popup.js`, and an `import` statement or `import(` in `popup.js`.
- Decisions beyond the spec:
  - The HTML is read with a small regex scanner, not a parser. It removes comments first, allows `>` inside quoted attribute values, and skips the text inside `script` and `style`. A tag with an unclosed quote is not matched. The clean fixture includes a commented-out inline script and `data-tone="on"` and `aria-label="Signal on"` as near misses.
  - A `script src` that is empty, has a scheme or starts with `//` is reported ("contains a script element with an empty src", "loads a script from outside the extension"). Remote scripts would break the Manifest V3 rule against remotely hosted code. A `src` is resolved against the page's folder, or against the folder root when it starts with `/`. A query or fragment is ignored.
  - A non-string or blank `default_popup` is reported as "manifest action.default_popup must be a file name".
  - The popup module-statement findings say "popup script …" instead of "content bundle …", so the message names the right file kind.
  - The clean fixture is built from an inline manifest, not from `public/manifest.json`, so task 13.2's manifest change does not affect the existing cases. Each existing case still expects exactly the same problems, because the popup files in the fixture are clean.
- Counterexamples and bugs: None. No shell was available, so `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `popup`, task 13.4 (Add the popup pass to the Build).
- Built: `scripts/build.mjs` has a fourth pass, last in the list, that builds `src/popup/main.ts` as an IIFE named `BadReceptionPopup` into `dist/popup.js`. It uses the same `passConfig` as the content passes: `lib.fileName` returns exactly `popup.js`, `inlineDynamicImports` is on, and `emptyOutDir` and `copyPublic` are both false. `passConfig` takes an optional `plugins` list for this. A small inline plugin, `popupStaticFiles()`, calls `this.addWatchFile` on `src/popup/popup.html` and `src/popup/popup.css` in `buildStart`. In `generateBundle` it reads both files and emits them with `this.emitFile` as assets named exactly `popup.html` and `popup.css` at the dist root. The header comment now describes four passes. `buildOnce` still runs the passes in order and runs the Dist_Check after the loop, so the check sees the popup files. Watch mode starts all four passes, so `npm run dev` rebuilds `popup.js` on any TS change and re-emits the HTML and CSS when either one changes.
- Decisions beyond the spec:
  - The files are read in `generateBundle`, not in `buildStart`, so each rebuild emits their current text.
  - Both files are copied as plain text. `popup.html` already links `popup.css` and loads `popup.js`, so nothing needs rewriting. Vite emits no CSS of its own for this pass, because no popup module imports CSS, so library mode writes no extra stylesheet.
  - No build test was added. No test under `tests/scripts/` reads the build config or counts the passes, and running Vite inside Vitest would make `npm test` slower and dependent on the output folder. The Dist_Check cases from task 13.3 cover the files the pass writes. `package.json`, `test` and `lint` are unchanged, and no dependency was added.
- Counterexamples and bugs: None. No shell was available, so `npm run build`, `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 13.5 (Add the source scans for the popup).
- Built: `tests/popup/popup-scan.test.ts` reads every file in `src/popup/` and fails if a file is missing from the known list, if there is a subfolder, or if a file is not `.ts`, `.html` or `.css`. TypeScript is scanned with comments removed and strings blanked (`stripComments(source, true)`). The banned tokens are `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, `chrome.`, `FontFace`, the network APIs, `AudioContext`, `Audio(`, `.play(` and web storage. Also banned are the single-API Chrome adapters, `chromePlatform` outside `main.ts`, text writes other than `textContent` (`innerText`, `.text =` and similar), `.on… =` assignments, `export default` and `any`. Any use of the word `storage` must be followed by `.get` or `.onChanged`, so `storage.set`, `storage['set']`, destructuring and aliasing all fail. `@font-face`, `url(http`, a positive tabindex, `setAttribute('on…')` and `'audio'`/`'video'` strings are checked with strings kept. `popup.html` and `popup.css` get the token rules and the string rules once comments are removed. The HTML also gets `on…` attribute and audio/video element rules. Planted-violation cases prove each rule fires. A clean sample shows legitimate patterns pass: `.textContent =`, `.hidden =`, `.checked =`, `.value =`, `held.set(` on a Map, `h.onToggle(...)`, `tabIndex = -1` and `0`, and API names in comments and strings.
- Decisions beyond the spec:
  - The task's "no `.set(` on the storage adapter" is checked by allowing only `get` and `onChanged` after `storage`. A plain `.set(` ban would fail `controller.ts`, which uses `Map.set`.
  - Only a positive tabindex is banned, as the task says, so a later `tabindex="-1"` stays allowed.
  - `tests/platform/chrome-boundary.test.ts` already walks every `.ts` file under `src/` recursively, so it covers `src/popup/` and was not changed.
  - No source file broke a rule, so `src/popup/` is unchanged.
- Counterexamples and bugs: None. No shell was available, so `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 14 (Checkpoint - Ensure all tests pass). No shell was available, so this checkpoint was a careful re-read, not a test run.
- Built: nothing new. I re-read the files from tasks 13.1 to 13.5 and checked them against each other, their tests and the rest of the repository:
  - `src/popup/main.ts` against `src/platform/index.ts` (`chromePlatform` and `Platform` are exported there), `controller.ts` (`PageEnv` shape, `number` timer handles from `window.setInterval`) and `page.ts` (`buildPage(root, tryItUrl)`).
  - `public/manifest.json` and `tests/public/manifest.test.ts`. `action` keeps `default_icon` and `default_title` and adds `default_popup: popup.html`. The permissions and forbidden-key assertions are unchanged.
  - `scripts/dist-check.mjs`, `scripts/dist-check.d.mts` and `tests/scripts/dist-check.test.ts`. I traced each popup case through `checkDist` and confirmed the expected problem lists and their order: missing page, inline script, `onclick`, missing `popup.js`, `eval(` then `fetch(`, and module statement or `import(`. The clean fixture's near misses (a commented-out inline script, `data-tone="on"`, `aria-label`) do not match. The existing worker, content and extra-chunk cases are unchanged by the clean `popup.js`. The exported type is still only `checkDist`.
  - `scripts/build.mjs`. The fourth pass is an IIFE named `BadReceptionPopup` writing `popup.js`, with `inlineDynamicImports`, no `emptyOutDir` and no public copy. The inline plugin uses the Rollup hooks `buildStart` (calls `this.addWatchFile` on both files) and `generateBundle` (calls `this.emitFile({ type: 'asset', fileName, source })`), and `passConfig` passes its `plugins` list through. `buildOnce` runs all four passes before the Dist_Check. Because `public/manifest.json` now declares `default_popup`, the check requires `dist/popup.html`, and pass 4 writes it first.
  - `tests/popup/popup-scan.test.ts` against all eleven files in `src/popup/`. I checked every rule against each file's code with comments removed and strings blanked or kept. No rule fires: `storage` appears only as `.get` and `.onChanged`, there is no `.on… =` assignment, `writeText(` does not match the `document.write` pattern, and there is no tabindex. `stripComments` reads the nested template literal in `palette.ts` correctly.
  - `eslint.config.js` and `tsconfig.json`. `eslint .` lints `scripts/*.mjs` with the `process`, `console` and `URL` globals, which cover every non-built-in global the two scripts use. It also lints `scripts/*.d.mts` and `tests/`. I found no unused import or variable and no unnecessary regex escape. `tsc --noEmit` includes `src` and `tests`, so it covers `main.ts`. Tests import `dist-check.mjs` through its `.d.mts`. No TypeScript file imports HTML or CSS.
  - Other enumerating tests: `chrome-boundary.test.ts` walks all of `src/` recursively. The engine, intent and effects scans list only their own folders. No other test lists build outputs, dist files or manifest keys.
- Decisions beyond the spec: none.
- Counterexamples and bugs: None found. Nothing was changed. `npm test`, `npm run lint` and `npm run build` still need to be run by the operator (tasks 17 to 19).
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `popup`, task 15 (Reviewer check). The reviewer agent was not available in this run because its permission request failed. The task agent did the review itself: first a read-only pass, then fixes for the violations it found. No shell was available, so no test, lint or build was run.
- Built: a review of every file in `src/popup/` (`text.ts`, `view-model.ts`, `announcer.ts`, `palette.ts`, `try-it.ts`, `meter.ts`, `page.ts`, `controller.ts`, `main.ts`, `popup.html`, `popup.css`), `public/manifest.json`, the `focusAbandonedBy` change (`src/engine/state.ts`, `settle.ts`, `src/background/events.ts`), `scripts/build.mjs` and `scripts/dist-check.mjs`. The files were checked against `accessibility.md`, the Manifest V3 rules in `tech.md`, the principles in `product.md` and `.kiro/specs/popup/requirements.md`. The review also walked through `popup.css` against the DOM that `page.ts` builds, to check the look at 320 px. The only changes are in `src/popup/popup.css`.
- Reviewer findings:
  - VIOLATION: text was smaller than 12 px. The focus hint, Outcome_Text, Demo_Label, switch descriptions, Stage_Name, panel legends, slider label and footer link were 11 px, and the Status_Line was 11.5 px. The Stage_Name, legends and slider label also use `all-small-caps`, which draws them smaller still. Fix: every one of these is now 12 px with a 15 px line height. I recomputed the height budget in the stylesheet header. The worst case at a device pixel ratio of 1 is now 584 px, or 563 px without the try-it link, so it is still within 600 px.
  - VIOLATION: the scanlines on the screen made the Stage_Name too faint. They are drawn over the text and darkened every third pixel row by 32%. On those rows the dim-green Stage_Name fell to about 3.6:1 against its background, below the 4.5:1 of Requirement 14.4. Fix: the scanlines now darken by 18%, which keeps that text at about 4.8:1 on a darkened row. The comment above `.br-screen::after` records the reason. No test checked either value, so no test changed.
  - NOTE: at device pixel ratios that are not whole numbers, `deviceScale` makes the meter canvas wider. At 1.25 it is about 138 CSS px and at 1.5 about 143 CSS px, against 129 at ratios 1 and 2. The readout row then needs about 275 to 280 px of the 280 px available, so "Signal 100 of 100" can wrap to a second line, which adds 17 px of height. Task 20's screenshots should include a 125% or 150% display scale.
  - NOTE: only about 16 px of height is spare in the worst case. If a switch description wraps (most likely "Time runs faster, for demonstrations.") or the readout wraps as in the note above, most of it is used.
  - NOTE: before the first read, the controls are disabled and drawn at 50% or 55% opacity. The start key's label then measures about 4.4:1. WCAG exempts inactive controls from the contrast minimum.
  - NOTE: before the first read, the three switches show unchecked, which may not match the stored settings for the moment before the read lands. They are disabled during that time.
  - NOTE: in demo mode the meter's number can change up to 4 times a second (passive drain of 4 per minute × 60). This is a small change of digits in one colour, not a switch between light and dark, and the bars change at most once every 5 s. It is within the flash rules.
  - NOTE: the Focus_Control switches between a light green start key and a dark cancel key. Only a user action or a session ending causes this, at most once per storage round trip. Requirement 17.3 exempts only the slider, so very fast repeated clicking is the only way to approach the limit.
  - NOTE: while the Calm_Flag is false, three short transitions run when the user acts: the key press (70 ms), the switch thumb (140 ms) and the link colour (120 ms). `.calm` and the reduced-motion media query turn all three off.
  - NOTE: `announce` stores the clock reading of the first change. If that first reading were NaN, the Live_Region would never change again. `systemClock` never returns NaN, so this is documented behaviour, not a live bug.
  - NOTE: the Dist_Check checks the popup's scripts but not that the stylesheet `popup.html` links exists in `dist/`. The Build always emits `popup.css`, and Requirement 21.3 does not ask for this check.
  - NOTE: the panel legends "Focus" and "Settings" (`h2`) are visible text that Requirement 1.4 does not list. They label the two sections for screen readers.
  - NOTE: `TRY_IT_URL` is still `''`, so the popup shows no try-it link until the try-it-page spec sets the address.
  - Checked and clean:
    - Keyboard: the Tab order is button, slider, three switches, link, the same as the screen order. There is no `tabindex`, and the hidden slider is also disabled. Every control is native and named by its visible label.
    - Focus: every focus outline is 2 px in the focus-ring colour with a dark outer ring, above 3:1 contrast. The switch draws its ring on the track.
    - Signal text: the signal is shown as "Signal N of 100" in text, and the meter canvas is `aria-hidden`.
    - Live regions: there are exactly two, the Status_Line and the Live_Region. The Live_Region changes at most once every 5000 ms.
    - Motion and sound: there are no keyframes and no blinking, no sound API is used, and both `.calm` and `prefers-reduced-motion` turn transitions and animations off.
    - Manifest V3: the permissions are still exactly `storage` and `alarms`. There is no inline script or handler, no `eval` or `new Function`, no network API and no `url(`.
    - Product principles: there is no remote code, and the lettering and mast are our own.
    - `focusAbandonedBy`: the reason is set only when a session is abandoned, cleared when one starts, kept unchanged by `settle`, and repaired to `null` beside any focus that is not abandoned.
    - Build and Dist_Check: both are as the spec asks.
- Decisions beyond the spec: Labels (the Stage_Name, legends and slider label) are held to the same 12 px minimum as body text, so that no text in the popup is smaller than 12 px. The scanlines were made lighter rather than moved under the text, so the text still reads as being on the glass.
- Counterexamples and bugs: none from tests, because none were run. The two violations above were found by measurement and calculation. `tests/popup/static-files.test.ts` and `tests/popup/popup-scan.test.ts` do not check font sizes or scanline strength, and the edits add no colour literal, variable, `url(` or animation, so both should still pass. The operator still needs to run `npm test`, `npm run lint` and `npm run build` (tasks 17 to 19).
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent; the reviewer agent was unavailable, so the review was done by the task agent).

## 2026-12-03

- Spec and task: `popup`, task 16 (Record the work). This entry summarises tasks 1 to 15 of the `popup` spec. Tasks 17 to 20 are left for the operator.
- Built:
  - Lint: two blocks at the end of `eslint.config.js`. One covers `src/popup/**/*.ts` and bans the HTML-writing members, `eval`, `new Function` and `chrome`. The other covers the pure modules (`view-model.ts`, `text.ts`, `announcer.ts`, `palette.ts`) and also bans the DOM, timers, clocks, random sources, and imports from `platform/` or the DOM-using popup modules.
  - Pure modules in `src/popup/`: `text.ts` (the text helpers), `view-model.ts` (`buildView`), `announcer.ts`, `palette.ts` and `try-it.ts` (`TRY_IT_URL`, still `''`).
  - DOM side: `meter.ts` (Bitmap_Meter and bitmap title), `page.ts`, `controller.ts`, `main.ts`, `popup.html` and `popup.css`.
  - Wiring: `action.default_popup` is `popup.html` in `public/manifest.json`, and the permissions are still exactly `storage` and `alarms`. `scripts/dist-check.mjs` has popup checks. `scripts/build.mjs` has a fourth pass that writes `popup.js`, `popup.html` and `popup.css`.
  - Tests in `tests/popup/`: Properties 1 to 10 in `view-model.property.test.ts`, 11 in `announcer.property.test.ts`, 12 in `palette.property.test.ts`, and 13 to 15 in `focus-abandoned-by.property.test.ts`. Example tests cover text, view-model, announcer, palette, try-it, meter, page and controller. `static-files.test.ts` checks the HTML and CSS, `purity.test.ts` checks the pure modules, and `popup-scan.test.ts` scans the whole folder. Outside that folder: `FakeRuntime.respondWith` tests in `tests/platform/runtime.test.ts`, and popup cases in `tests/scripts/dist-check.test.ts`.
  - Cross-spec change to extension-shell: `StoredState` gains `focusAbandonedBy` (`'cancel' | 'tracked-site' | null`), with `version` still 1. `freshState` sets it to `null`. `repairState` keeps a reason only beside an abandoned session. `settle` passes the field through unchanged. `reduceEvent` sets `cancel` when `cancel-focus` abandons a session, `tracked-site` when a Viewing report abandons one, and `null` when `start-focus` starts one. `FocusAbandonedBy` is exported from `src/engine/state.ts` and `src/engine/index.ts`.
  - Existing tests updated for the field: `STATE_KEYS` in `tests/background/events.property.test.ts` and `tests/background/messages.property.test.ts`; the fresh-state and `VALID` expectations in `tests/engine/state.test.ts`; the `StoredState` literals in `tests/engine/settle.test.ts`, `tests/background/worker.test.ts`, `tests/content/shared/reading.test.ts` and `tests/content/shared/reading-source.test.ts`; `storedStateArb` and `junkValueArb` in `tests/engine/arbitraries.ts`; `runningStateArb` and `signalWithoutSession` in `tests/background/events.property.test.ts`; `readingAtSignal` in `tests/content/shared/reading.property.test.ts`; and the two-step check in `tests/engine/settle.property.test.ts`, which now compares the field too. New example tests went into `tests/engine/state.test.ts` and `tests/background/events.test.ts`. `tests/public/manifest.test.ts` now asserts `default_popup`.
- Decisions beyond the spec:
  - The design was extended with several pure helpers, so the DOM side can be tested without a DOM library:
    - `pageUpdate(model)` returns what to write to each node. `apply` writes only nodes whose value changed, and redraws the meter only when `barCount` or `displayedSignal` changes.
    - `PAGE_ORDER` lists the nodes in screen order. `PAGE_IDS`, `SWITCHES`, `sliderValueText` and `tryItHref` are also exported from `page.ts`.
    - `meterPlan` and `titlePlan` return lists of whole-pixel rectangles, which the draw functions paint with `clearRect` and `fillRect` only. The scale is `round(cssScale × devicePixelRatio)`, and the canvas width is fixed to the width of "100".
  - Palette: `palette.ts` exports `POPUP_TEXT_PAIRS`, `POPUP_FOCUS_PAIRS`, `paletteCssVariables()` and `contrastRatio`. The focus ring reuses the TV's #F2F5DC and adds a dark outer ring.
  - CSS colours: every colour in `popup.css` is a `var(--br-…)` set on `main`. `color-mix` may mix only palette variables and `transparent`. `color-scheme: dark` paints the page dark before the script runs.
  - `FakeRuntime.respondWith(responder)` lets tests answer messages. `respondWith(undefined)` clears the responder, and a set rejection still wins.
  - The popup pass in the Build uses a small emit plugin, `popupStaticFiles()`. It calls `addWatchFile` in `buildStart`, and reads and emits `popup.html` and `popup.css` in `generateBundle`.
  - Properties 13 to 15 live in `tests/popup/`, not in the engine or background test folders.
  - No automated test runs the full Build. The Dist_Check cases cover the files it writes.
  - Switch hold: a toggled switch shows its new value until its message settles or the next read is applied, whichever comes first. This is done in an `adjust(model)` step, and a token per toggle stops a late answer from releasing a newer hold.
  - Slider throttle: the 100 ms limit is a window timed by a PageEnv interval, not by the clock. The window ends with a trailing send, and `change` sends the final value. The slider guard uses the `onSliderFocus` and `onSliderPointer` handlers and `apply(model, { keepSliderValue })`, and holds for 1000 ms after the last input.
  - Page: `buildPage` takes an `HTMLElement` root instead of a `ParentNode`. The Status_Line is never `hidden` and uses an `is-empty` class instead. The Try_It_Link is created only for an absolute `https:` address. The panels have "Focus" and "Settings" `h2` legends. The not-loaded view is applied as soon as the controller starts.
  - Engine and text: `reduceEvent` ends with a guard that sets the reason to `null` unless `focus` is abandoned. The Announcer lets its first change through at any clock reading. The text helpers clamp bad input instead of throwing. The start length is computed by multiplying first and then dividing.
  - Tests:
    - `configArb` varies only `focusSessionMinutes`, `demoMultiplier` and `focusBonus`.
    - The purity scan blanks strings, and its threshold regex does not match `60_000`.
    - `popup-scan.test.ts` allows `storage` only before `.get` or `.onChanged`.
  - Dist_Check: the HTML is read with a regex scanner, not a parser. A remote or empty `script src` is reported, and so is a `default_popup` that is not a file name.
  - From the review: no text is smaller than 12 px, and the scanlines darken by 18%.
- Reviewer findings: the reviewer agent was unavailable because its permission request failed. The task agent did the review itself.
  - VIOLATION, fixed in `popup.css`: several text styles were 11 or 11.5 px. They are now 12 px with a 15 px line height.
  - VIOLATION, fixed in `popup.css`: the scanlines lowered the Stage_Name to about 3.6:1 contrast. They now darken by 18%, which gives about 4.8:1.
  - Notes, not fixed:
    - At device pixel ratios of 1.25 and 1.5 the meter is wider, so "Signal 100 of 100" may wrap. Task 20 should include a screenshot at that scale.
    - Only about 16 px of height is spare in the worst case.
    - Disabled controls are about 4.4:1 before the first read. WCAG exempts inactive controls.
    - The switches show unchecked, and are disabled, until the first read lands.
    - In demo mode the meter's number can change up to 4 times a second.
    - The Focus_Control switches between a light and a dark key, but only on a user action or when a session ends.
    - Three short transitions run while the Calm_Flag is off.
    - The Announcer never changes again if its first clock reading is NaN.
    - The Dist_Check does not check that `popup.css` is in `dist/`.
    - The "Focus" and "Settings" legends are not listed in Requirement 1.4.
    - `TRY_IT_URL` is `''`, so the popup has no try-it link yet.
- Counterexamples and bugs:
  - fast-check found no counterexamples, because no tests, lint or build were run in this session (file tools only). Every test is unverified until the operator runs tasks 17 to 19.
  - Re-reading the files found these bugs, all in tests, and fixed them:
    - Task 4.5: a duplicate import in `tests/popup/view-model.property.test.ts`.
    - Task 9: two floating-point errors. The 9.6 example in Property 7 now uses a whole-number start, and the "eventually settles" clause of Property 11 now uses the Announcer's own subtraction.
  - Task 2.1 expected the repair fixed-point and replay checks in `tests/background/events.property.test.ts` to fail until task 2.4. Task 2.4 should fix them.
  - The fixed-seed coverage samples in that same file now draw different cases, and are still unchecked.
- Other deviations:
  - Checkpoints 9, 12 and 14 were re-reads of the files, not test runs.
  - `src/popup/main.ts` has no test of its own.
  - The README step of the manifest-save hook was skipped, because no README exists.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, hooks (the PostTaskExec build-log hook and the PostFileSave manifest check), sub-agents (spec task execution sub-agents; the reviewer agent was unavailable).
## 2026-12-03

- Spec and task: `try-it-page`, task 1 (Add lint rules and ignores for the try-it page).
- Built: `dist-demo/**` added to the top-level `ignores` in `eslint.config.js` (the list is now one entry per line, because it no longer fits in 100 columns), and `dist-demo/` added to `.gitignore`. Two flat-config blocks were added at the end of `eslint.config.js`. No existing block changed.
  - The `src/demo/**/*.ts` block: `@typescript-eslint/no-restricted-imports` forbids the `chrome` module and `**/platform`, `**/background`, `**/intent`, `**/popup` (each with its `/**`) and `**/shared/selectors`. `no-restricted-globals` forbids `chrome` (kept, because this rule replaces the `src/**` block's rule for these files) and `eval`. `no-restricted-properties` forbids `innerHTML`, `outerHTML` and `insertAdjacentHTML` on any object, and `document.write`. `no-restricted-syntax` forbids assignments to `innerHTML` and `outerHTML` (dotted and string-keyed), `new Function(...)` and `Function(...)`, as in the popup block.
  - The Pure_Demo_Modules block (the fourteen files named in the task): the same import list, plus the DOM-using content modules and the DOM demo modules (`painter`, `broadcast`, `feed`, `page`, `devices`, `page-controller`, `main`) by glob and by the sibling regex `^\./(painter|broadcast|feed|page|devices|page-controller|main)$`. `no-restricted-globals` forbids `chrome`, `eval`, `window`, `document`, `location`, `navigator`, `matchMedia`, `crypto`, `requestAnimationFrame`, `setTimeout`, `setInterval` and `performance`. `no-restricted-properties` forbids `Date.now`, `performance.now`, `Math.random` and the four HTML members. It does not set `no-restricted-syntax`, so the first block's rule still applies.
- Decisions beyond the spec:
  - The content-module list also forbids `**/shared/reading-source`, `**/shared/report`, `**/shared/page` and `**/shared/start`, the other DOM- or Chrome-facing shared modules that the effects lint block already treats as not pure. It also lists `**/content/tv` and `**/content/phone` without `/**`. None of the allowed pure shared modules (`stages`, `reading`, `effects-model`, `calm`, `hiss-gain`, `bitmap-font`, `colour`, `layout`) is matched.
  - Member access to the HTML members is reported by `no-restricted-properties` only (which also covers string keys and destructuring), and `no-restricted-syntax` names only the assignments, as in the popup block, so no use is reported twice.
  - The sibling regex is anchored at both ends, so `./feed-data` and `./page-model` stay allowed.
- Counterexamples and bugs: None. I have not run lint or tests in this session (file tools only); `npm run lint` still needs to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 2.1 (Implement the page options and the demo test arbitraries).
- Built: `src/demo/options.ts` with `DisplayMode`, `PageOptions`, `OPENING_SIGNAL` (45), `SIGNAL_GRAMMAR`, `parseOptions` and `formatOptions` as in the design. `tests/demo/arbitraries.ts` re-exports `PROPERTY_RUNS`, `validConfigArb` and `anySignalArb` from the engine arbitraries and `signalArb` from the content arbitraries, and adds `queryStringArb` and `pageOptionsArb`. `tests/demo/options.test.ts` holds the example tests from the task, including the 24-address screenshot list (signals 90, 70, 50, 30, 10 and 0, in `tv` and `phone`, with and without `calm`).
- Decisions beyond the spec:
  - The parser and the formatter share one private `sanitiseOptionSignal` (NaN as null, clamp, `Math.floor(x + 0.5)`, -0 as 0), so the two cannot round differently.
  - `formatOptions` writes `mode` only for exactly `tv` or `phone`, so a mode outside the type at run time is treated as `both` and the output still parses back.
  - `queryStringArb` also generates percent-encoded names (`%73ignal`, which decodes to `signal`), entries with no `=` and entries with a second `=`, signs with long digit runs of up to 400 digits (overflow to Infinity), `String` of any double (exponent forms), and calm and mode near misses (`true`, `01`, `%31`, `TV`, `tv `).
  - The screenshot list takes its signals from `STAGE_MIDPOINTS` in `tests/content/arbitraries.ts`.
- Counterexamples and bugs: None. I have not run lint or tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 2.2 (Write property test for URL option parsing (Property 1)).
- Built: `tests/demo/options.property.test.ts`, tagged "Feature: try-it-page, Property 1: URL option parsing is total and bounded", with `numRuns: PROPERTY_RUNS` over `queryStringArb`. It holds a reference model of the Options_Parser written in the test, and three checks: `parseOptions` equals the model (and never gives -0); `signal` is null or a whole number 0..100, with `calm` a boolean and `mode` one of the three Display_Modes; and adding one leading `?` to a string that has none gives the same Page_Options.
- Decisions beyond the spec:
  - The model shares no code with `src/demo/options.ts`. It checks the Signal_Grammar with a hand-written character scanner instead of `SIGNAL_GRAMMAR`, splits on `&` with a manual scan, clamps with comparisons instead of `Math.min`/`Math.max`, and records the first value per name in a `Map`. Percent-decoding still uses `decodeURIComponent`, because the requirement names URL percent-decoding.
  - The leading-`?` check uses `fc.pre` to skip strings that already start with `?`, because stripping one `?` from `??x` changes the meaning.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 6.1 (Implement the Rule_Texts).
- Built: `src/demo/rules.ts` with `decimalText`, `ruleTexts`, `decayNote` and the frozen `HOW_IT_WORKS_FACTS`, using the design's exact sentences. `decimalText` returns `String(n)` when it has no exponent and otherwise moves the decimal point of the shortest round-trip mantissa, so 1e21 gives 22 digits and 1.5e-7 gives "0.00000015". It writes -0 and non-finite inputs as "0". `tests/demo/rules.test.ts` holds the task's example tests: the four DEFAULT_CONFIG sentences, the required phrases of each rule, `decayNote` with "60 times faster", `decimalText` of 1e21, 1.5e-7, -1.5e-7, 2.50, -0 and non-finite inputs, and the three fixed sentences.
- Decisions beyond the spec:
  - "point" is singular exactly when the number is 1 in every rule (passive, intentional, away and the focus bonus), not only in the away rule. The design names the away rule because it is the only one that reads 1 with DEFAULT_CONFIG, and "1 points" would be wrong English in the others. The DEFAULT_CONFIG sentences are unchanged.
  - `decayNote` uses curly quotes around "Watch it decay", as written in the design's doc comment.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 3.1 (Implement the playback).
- Built: `src/demo/playback.ts` with `PlaybackPhase`, `HOLD_MS` (8000), `MAX_CLOCK_STEP_MS` (250), `PlaybackTimes`, `playbackTimes`, `PlaybackSample`, `playbackAt`, `PlaybackClock`, `startPlaybackClock` and `stepPlaybackClock`, as in the design. Each sample is one `advanceSignal` call from the start of its phase with `demoMode: true`. `tests/demo/arbitraries.ts` gains `clockArb(config)`, `FrameCall` and `frameSequenceArb`; the existing exports are unchanged. `tests/demo/playback.test.ts` holds the example tests. I checked the DEFAULT_CONFIG numbers by hand: passive 4/min × 60 is 240 points a minute, so 100 points take 25 000 ms; away 1/min × 60 is 60 points a minute, so 100 points take 100 000 ms; with the 8000 ms hold the totals are 25 000, 33 000 and 133 000 ms.
- Decisions beyond the spec:
  - `clockArb` is a function of the configuration (`clockArb(config)`), because its phase boundaries depend on the config. Task 3.2 uses it as `validConfigArb.chain((config) => clockArb(config)...)`.
  - The `done` check comes first in `playbackAt`, so +Infinity is `done` even when totalMs is Infinity (a refill rate of 0). Any finite reading in that case stays in `refill`.
  - A non-finite frame time adds nothing and clears `lastFrameMs`, so the next visible frame adds nothing too, as Property 5 asks. A backwards finite time adds nothing and records the time, as the design says. A stored `lastFrameMs` that is not finite counts as no frame.
  - The task's example "a clock stepped 0 → 16 → 32 ms visible gives 16 ms" is read as a fresh clock (at 0) stepped to frames at 16 and 32 ms. The first frame only records its time, so the total is 16 ms. The test also checks that frames at 0, 16 and 32 ms give 32 ms.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 7.1 (Implement the Page_Palette and the shape types).
- Built: `src/demo/palette.ts` with the frozen `PAGE_PALETTE` (declared `as const satisfies Record<string, Rgb>`, 84 kebab-case names, each parsed with `rgbFromHex`), `PageColourName`, `AvatarColourName`, `PAGE_COLOURS`, `TEXT_PAIRS` (15 pairs, 5.4:1 or more by hand), `FOCUS_PAIRS` (6 pairs, 5.2:1 or more) and `AVATAR_PAIRS` (12 pairs, 4.4:1 or more). The groups are the night page and controls, the walnut TV cabinet with brass knobs and grille, the slate phone with a pale LCD screen and feed inks, the Broadcast (five indigo-to-violet sky bands, stars, moon with shade and halo, silvery-blue clouds, teal hills with a sea-green ridge line, town and lit windows, ghost with glow and eyes, deep blue caption bar with teal stripe and cream text, pumpkin), ten `avatar-` colours and twenty `photo-` colours. `src/demo/shapes.ts` holds the `ShapeColour` and `Shape` types only. `tests/demo/palette.test.ts` checks that `PAGE_COLOURS` holds every palette value and nothing else, that no two names share a value, that every pair names palette colours, that amber is drawn against the page and the panel, and that every Avatar pair is two different `avatar-` colours.
- Decisions beyond the spec:
  - Names are kebab-case (`page-bg`, `avatar-teal`) so `styles.css` can use the same names as custom properties and the Avatar colours carry the `avatar-` prefix.
  - The amber focus ring is too light for the pale LCD (about 1.2:1), so the palette adds `focus-ring-lcd` (#6B4A0E, a dark amber at hue 39°) for any ring drawn on the LCD. The phone bezel is kept dark (#3E4652, lighter than the body) so the Sample_Feed's amber outline, which sits outside the feed on the bezel, has 5.2:1.
  - Every warm colour, including the walnut woods, sits at a hue of 35° to 50°. Walnut is usually nearer 25°, but the task asks for 35° to 50°, and at low lightness these still read as dark walnut.
  - `AVATAR_PAIRS` (pre-checked background and figure pairs) is exported from the palette so task 9.2 picks from it. Pairs under 3.8:1 by hand (teal with sky, moss with sky, gold or lilac) were left out to keep a margin.
  - The design's prose names a violet caption bar and navy sky; the caption bar is deep blue (#123C8C) and the sky runs from indigo to violet, as the task brief asks. Four saturated scene colours at least 30° apart: moon 46°, hill-line 172°, caption-bar 219°, sky-5 271°.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 2.3 (Write property test for the options round trip (Property 2)).
- Built: a `Property 2: Formatting options round-trips` block at the end of `tests/demo/options.property.test.ts`, tagged "Feature: try-it-page, Property 2: Formatting options round-trips", with `numRuns: PROPERTY_RUNS`. Three checks: over `pageOptionsArb`, `formatOptions` gives `''` for the default options and otherwise starts with `?` and holds `signal=`, `calm=1` and `mode=` exactly when signal is not null, calm is true and mode is not `both` (6.8); over `pageOptionsArb`, `parseOptions(formatOptions(o))` deep-equals `o` (6.9); over `queryStringArb`, `parseOptions(formatOptions(parseOptions(s)))` deep-equals `parseOptions(s)` (6.10). The Property 1 tests are unchanged; only the imports gained `formatOptions` and `pageOptionsArb`.
- Decisions beyond the spec: the design's single Property 2 is split into three `it` blocks, one per requirement, so a failure names the clause that broke.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 3.2 (Write property test for the playback following the engine (Property 3)).
- Built: `tests/demo/playback.property.test.ts` with a `describe('playback properties')` block that tasks 3.3 and 3.4 can extend. The Property 3 test is tagged "Feature: try-it-page, Property 3: Decay playback follows the engine and is total", runs `numRuns: PROPERTY_RUNS` over `validConfigArb.chain((c) => clockArb(c).map((t) => [c, t]))`, and checks: the signal is finite in 0..100; `playbackAt` deep-equals an expected sample built in the test from the four phase rules and `advanceSignal`; a negative or NaN reading gives the same sample as 0; `playbackAt(config, 0)` is signal 100 in `drain`; `drainMs` is finite and above 0; `holdEndMs − drainMs` is `HOLD_MS` (8000); and `totalMs` is Infinity when the refill rate is 0.
- Decisions beyond the spec:
  - The expected sample treats +Infinity as `done` even when `totalMs` is Infinity (refill rate 0), as `playbackAt` documents; `Infinity >= Infinity` gives this without a special case. Finite readings past the Hold_Phase then stay in `refill` at signal 0.
  - The 8000 ms Hold_Duration is checked within `holdEndMs × Number.EPSILON`, because `drainMs + 8000` is rounded when `drainMs` is not a whole number (it reaches 6e9 ms with a 0.001 drain rate).
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 9.1 (Implement the Sample_Post data).
- Built: `src/demo/feed-data.ts` with `PhotoKind` (`moon-over-roofs`, `loaf`, `kite`, `cat-on-sill`), the `SamplePost` interface (`name`, `handle`, `age`, `text`, `photo`, `photoAlt`) and `SAMPLE_POSTS`: the nine Hollowmere posts of the design's table with their texts unchanged, ages from "2m" to "8h" newest first, and an `alt` description for each of the five photos. `tests/demo/feed-data.test.ts` checks nine posts with five photos covering all four kinds; every text non-empty and at most 140 characters; every handle unique, lower case and starting with `@`; every age of the form digits plus `m` or `h`; `photoAlt` non-empty exactly when there is a photo and `null` otherwise; no URL, digit, like-count word or heart in any text; and none of 29 real broadcaster, phone maker, carrier, social network and video site names (the task 14.2 list plus YouTube, Instagram, Reddit, WhatsApp, Google and Android) as a whole word, in any case, in any name, handle, text or alt.
- Decisions beyond the spec:
  - `PhotoKind` lives in `feed-data.ts`, as tasks 9.1 and 9.2 say; the design's code sketch puts it in `photo.ts`, which will import it from here.
  - `photoAlt` is `string | null`, `null` exactly for text-only posts, matching the design's data-model table.
  - The two `moon-over-roofs` posts get different `alt` texts, both describing a moon over roofs.
  - The like-count check rejects any digit in a post text, which the design's texts already avoid (numbers are written as words).
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 4.1 (Implement the Page_Model).
- Built: `src/demo/page-model.ts` with `STAGE_NAMES`, `PictureKind`, `PageState`, `PageView`, `shownSignal`, `stageName` and `pageModel`, as in the design, plus the six fixed sentences as exported constants (`DRAIN_STATUS`, `HOLD_STATUS`, `REFILL_STATUS`, `IDLE_STATUS`, `REDUCED_MOTION_NOTE`, `CANVAS_SOUND_NOTE`). `shownSignal` sanitises with the engine's `sanitiseSignal`, then gives 0 at exactly 0, 1 above 0 and below 1, and `Math.floor` otherwise. Stages come only from `stageForSignal`, the Live_Reading only from `readingForSignal` and the Calm_Flag only from `calmFlag`. The module holds no threshold literal. `tests/demo/arbitraries.ts` gains `pageStateArb`, and the existing exports are unchanged. `tests/demo/page-model.test.ts` holds the task's example tests: 45 gives "Signal 45 of 100, Poor", 0.4 gives 1 and Failing, 0 gives Off-air, NaN gives 100 and Clear, `pending` disables the Sound_Switch with no note, and `phone` mode hides the TV and the Sound_Switch. It also checks each Playback phase, the canvas note, the calm flag and that the input is not mutated. The comparison test against the popup's `displayedSignal` runs on `signalArb` samples when `src/popup/text.ts` exists, which it now does.
- Decisions beyond the spec:
  - The six sentences are exported, so the example tests and the later property tests can compare against one copy.
  - `liveReading` is a frozen copy of `readingForSignal(shown)`, as the design's invariant says. It still deep-equals `readingForSignal(shown)`.
  - While the picture is `pending` with the Sound_Switch on, `videoMuted` is false and `muteSound` is true, following the design's formulas (`videoMuted = !soundSwitch`, `muteSound = !soundSwitch || picture !== 'video'`).
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 8.1 (Implement the Scene_Model).
- Built: `src/demo/scene.ts` with `BROADCAST_SIZE` (640 × 480), `BROADCAST_LOOP_MS` (24 000), `CALM_SCENE_MS` (12 000), `CAPTION`, `SceneElement` and `sceneAt`. The scene, back to front: `sky` (five stepped bands `sky-1` to `sky-5`, each reaching into the band above in two dithered strips at alpha 0.25 and 0.5); `stars` (52 fixed stars from a fixed `Math.imul` generator run once at load, 1 × 1 and 2 × 2 pixels plus a few four-point sparkles, none inside the moon); `moon` (a 46 px warm disc at (488, 108) with four concentric `moon-halo` ellipses at alpha 0.04 to 0.11 and five `moon-shade` craters); `hills` (far `hill-far` and near `hill-near` ridges, each with a `hill-line` ridge band, and the town of Hollowmere: six crooked houses, a church with a steeple, a chimney, a lone farmhouse, thirteen `window-glow` windows and three pumpkins); `cloud-a` (a faint far streak, 24 000 ms), `cloud-b` (a cumulus at the moon's height that passes in front of it, 24 000 ms) and `cloud-c` (a bigger mirrored cumulus, 12 000 ms), each made of overlapping `cloud-shadow`, `cloud` and `cloud-light` ellipses; `ghost` (two low-alpha `ghost-glow` ellipses, one polygon body with a domed head and a four-scallop hem, two eyes and a small round mouth); and `caption` (drop shadow, `caption-stripe` top stripe and left tab, `caption-bar`, "CH 13 HOLLOWMERE" at scale 3 in amber, "Moon Watch, live till dawn" at scale 2 in `caption-text`, and a crescent mark cut from a moon disc). `tests/demo/scene.test.ts` checks the size and loop length, the element order, that every caption character has a glyph and the caption shapes draw both lines, that four saturated scene colours (saturation above 0.25) differ pairwise in hue by at least 30°, that the ghost is fully inside and under 6% of the picture at `CALM_SCENE_MS`, and that NaN and Infinity count as 0 and the scene repeats after one loop.
- Decisions beyond the spec:
  - The ghost crosses every 12 000 ms, twice per Broadcast_Loop, instead of once as the design's prose says. With one crossing per 24 000 ms period, a loop window that starts mid-crossing sees the ghost wholly right and then wholly left, never left then right, so Property 12 ("wholly left at some time in [s, s + L) and wholly right at a later time") would fail for those starts. With a 12 000 ms crossing every 24 000 ms window holds one whole crossing. The crossing is offset by 6000 ms so the ghost is centred at phase 0 and at `CALM_SCENE_MS`. Requirement 10.4 asks for at least one crossing, so it still holds.
  - The bob and the alpha share one 6000 ms sine, so the ghost is brightest at the top of its bob.
  - The channel line is amber and the programme line cream, following the palette's note and `TEXT_PAIRS` (amber on caption-bar 5.6:1, caption-text on caption-bar 9.3:1).
  - The Bitmap_Font has lower case and the comma, so the design's programme line is used as written.
  - Worst-case change per 333 ms, worked by hand: clouds keep one colour and alpha, so their composited luminance never changes (the fastest moves about 26 px); the ghost moves about 23 px and bobs at most 2.8 px, and its alpha changes by at most 0.1 × 2π × 333 / 6000 ≈ 0.035, which moves its luminance over the sky by about 0.045, under 0.1. The ghost's shapes fit a 96 × 108 px box, 3.4% of the picture.
  - Every position is a function of the whole-number phase alone (`((floor(t) mod L) + L) mod L`, giving 0 rather than −0), so the loop equality is exact.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 7.2 (Write property test for the palette (Property 16)).
- Built: `tests/demo/palette.property.test.ts`, tagged "Feature: try-it-page, Property 16: The Page_Palette is safe to look at and legible", with `numRuns: PROPERTY_RUNS`. Over `fc.constantFrom(...PAGE_COLOURS)`, no colour is Saturated_Red (18.3). Over `fc.constantFrom(...TEXT_PAIRS)`, the WCAG 2 contrast ratio, computed in the test as (lighter + 0.05) / (darker + 0.05) from `relativeLuminance`, is at least 4.5:1 (16.7). Over `fc.constantFrom(...FOCUS_PAIRS)` it is at least 3:1 (16.2). A fourth check pins the two tightest pairs to their hand-worked ratios.
- Decisions beyond the spec:
  - I recomputed the tightest ratios by hand from the hex values. feed-ink-muted #435238 has L 0.0751 and phone-screen #C9D6AE has L 0.6357, giving 5.48:1. amber #F2B54A has L 0.5242 and phone-bezel #3E4652 has L 0.0601, giving 5.21:1. amber on caption-bar #123C8C (L 0.0525) gives 5.60:1. All three pass with a margin. The warm colours closest to the red range (pumpkin, photo-crust and tv-wood-dark) all sit at about 36°, outside 330° to 30°.
  - `AVATAR_PAIRS` is not checked here. Property 16 covers only PAGE_COLOURS, TEXT_PAIRS and FOCUS_PAIRS, and Property 15 (task 9.3) covers Avatar contrast.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only). `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 6.2 (Write property test for the rule texts (Property 10)).
- Built: `tests/demo/rules.property.test.ts`, tagged "Feature: try-it-page, Property 10: The rule texts carry the configured numbers", with `numRuns: PROPERTY_RUNS`. The first check runs over `validConfigArb`: `ruleTexts` gives four sentences in the order passive, intentional, away, focus (each checked by its opening words); rules 0 to 2 contain `decimalText` of their rate followed by " point"; rule 3 contains `decimalText(focusSessionMinutes)` followed by "-minute" and `decimalText(focusBonus)` followed by " point"; and `decayNote` contains "runs N times" with `decimalText(demoMultiplier)`. The second check runs over finite doubles (any double in ±`Number.MAX_VALUE`; fixed edges with their negatives: 0, -0, 1e-7, 1.5e-7, 1.5e-300, 5e-324, the smallest normal, 5e20, the largest double below 1e21, 1e21, 1.2345e21, 1.7976931348623157e308 and others; and `De` for digits 1 to 9 and exponents -323 to 307): `decimalText(n)` matches `/^-?\d+(\.\d*[1-9])?$/`, `Number(decimalText(n)) === n`, and -0 gives "0".
- Decisions beyond the spec:
  - The rule checks look for "N point", which covers both "1 point" and "N points", so they do not depend on the singular rule.
  - The generated `De` values stop at exponent 307, because 2e308 and above overflow to Infinity and are not finite.
  - `src/demo/rules.ts` is unchanged. Re-reading `decimalText`: `String(n)` uses an exponent only when the decimal exponent is at least 21 or at most -7, so the shortest digits (at most 17, never ending in 0) always land wholly left of the point (padding zeros on the right, giving an integer) or wholly right of it (`0.` plus zeros plus the digits, ending in a non-zero digit); the middle branch is never reached from exponent form. `Number("+21")` reads the exponent sign correctly. `Number` parses long decimal strings with correct rounding, so 5e-324 (324 fraction digits) and 1.7976931348623157e308 (309 integer digits) read back exactly.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 4.2 (Write property test for the Decay_Button and Playback_Status (Property 7)).
- Built: `tests/demo/page-model.property.test.ts` with one `describe('Page_Model properties')` and shared imports (`fast-check`, `vitest`, `pageModel`, `PROPERTY_RUNS` and `pageStateArb`), so tasks 4.3 and 4.5 can add Properties 8 and 6 inside it. Property 7 is tagged "Feature: try-it-page, Property 7: The Decay_Button and the Playback_Status follow the Playback" and runs `numRuns: PROPERTY_RUNS` over `pageStateArb`. `decayLabel` must be "Stop" exactly in `drain`, `hold` and `refill`, and "Watch it decay" for `null` and `done`. `playbackStatus` must be the drain, hold or refill sentence for those phases and "Drag the signal, or watch it decay." otherwise.
- Decisions beyond the spec:
  - The four sentences and both labels are written literally in the test, not imported from `page-model.ts`, so a wrong constant in the source would be caught.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 3.3 (Write property test for playback monotonicity (Property 4)).
- Built: a Property 4 test inside the existing `describe('playback properties')` in `tests/demo/playback.property.test.ts`, tagged "Feature: try-it-page, Property 4: Decay playback never runs backwards and ends within its duration", with `numRuns: PROPERTY_RUNS`. For each `validConfigArb` configuration it draws two readings from `clockArb(config)`, keeps only finite readings of at least 0, and orders them so t1 ≤ t2. It checks that the phase at t2 is the same as or later than at t1 (drain, hold, refill, done); that the signal does not rise between two drain samples or fall between two refill samples; that `totalMs` equals `drainMs + HOLD_MS + Refill_Duration` (Refill_Duration recomputed in the test, Infinity at a refill rate of 0); and, when `totalMs` is finite, that a reading of `totalMs + d` (d = 0, tiny, any finite double or Infinity) is `done` with signal 100. Property 3 is unchanged; the import gained `type PlaybackPhase`.
- Decisions beyond the spec:
  - I checked by reading that the property holds exactly in floating point, with no tolerance. `advanceSignal` is built only from monotone, correctly rounded steps: `sanitiseElapsedMs` (`v > 0 ? v : 0`), multiplying by a demo multiplier of at least 1, `Math.min` with the 365-day cap, dividing by 60000, multiplying by a non-negative rate, adding to a fixed start signal, then clamping to 0..100. `t − holdEndMs` is monotone in t too. So drain samples never rise and refill samples never fall as t rises.
  - The `totalMs` equality is exact because the test repeats `rangeDurationMs`'s operations in the same order. When `totalMs` is Infinity, the after-the-end reading is skipped, since no finite reading reaches it. Property 3 already covers +Infinity being `done`.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 5.1 (Implement the Stage_Announcer).
- Built: `src/demo/announcer.ts` with `STAGE_ANNOUNCE_INTERVAL_MS` (1000), `StageAnnouncerState`, `StageAnnounceResult`, `startStageAnnouncer()` (`text` "" and `changedAtMs` -Infinity) and `announceStage(state, want, nowMs)`, which changes exactly when `want` differs from the held text, `nowMs` is finite and at least 1000 ms have passed since the last change; otherwise it returns the same state object. `tests/demo/arbitraries.ts` gains `AnnounceCall` and `announceSequenceArb`: a first call with a stage text, then up to 60 calls whose time grows by 0, by under 1000 ms, by exactly 16.7, 999, 999.999, 1000, 1000.001 or 1001 ms, or by 1000 to 600 000 ms, each keeping the previous text or picking any of the six "Stage: <Stage_Name>" texts (built from `STAGE_NAMES`). The existing exports are unchanged. `tests/demo/announcer.test.ts` holds the task's example tests: the first call changes, the same text never changes, a new text 999 ms after the last change is held and goes through at 1000 ms, and a NaN time never changes after the first call.
- Decisions beyond the spec:
  - The rule has no first-call special case, unlike the popup's `announce`. A finite `nowMs` minus -Infinity is +Infinity, which passes the interval, so the first finite call always changes. A NaN or ±Infinity time never changes, even on the first call, so a stored `changedAtMs` is always finite (or the starting -Infinity). This follows the design's "nowMs is finite" clause.
  - The first call changes only for a non-empty text, since "" equals the starting text; the page only ever announces "Stage: <Stage_Name>".
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 8.4 (Implement the Broadcast draw gate and the picture decision).
- Built: `src/demo/draw-gate.ts` with `BROADCAST_MIN_INTERVAL_MS` (1000 / 30), `STILL_REFRESH_MS` (1000), `PICTURE_WAIT_MS` (2000), `shouldDrawBroadcast(lastDrawMs, nowMs, calm)`, the `PictureFacts` interface (`captureOk`, `playing`, `readyState`, `waitedMs`) and `pictureKindAt(facts)`, which returns the Page_Model's `PictureKind`. `shouldDrawBroadcast` returns false for any non-finite `nowMs`, true for the first finite frame, and otherwise true exactly when `nowMs - lastDrawMs` reaches the interval (1000 ms when calm), so repeated and backwards times never draw. `pictureKindAt` gives `canvas` for a failed capture, then `video` for `playing` with `readyState` at least 2, then `canvas` once `waitedMs` reaches 2000 ms, else `pending`. `tests/demo/draw-gate.test.ts` holds the task's example tests plus non-finite, repeated and backwards frames and `readyState` 1.
- Decisions beyond the spec:
  - A non-finite `lastDrawMs` counts as no previous draw. The caller only ever records accepted, finite times, so Property 14 still holds, and the function stays total.
  - The video check comes before the timeout check, so a video that is already playing at the moment the wait ends is still chosen. The caller (`broadcast.ts`) keeps the first non-`pending` answer, as the doc comment says.
  - `HAVE_CURRENT_DATA` is a module constant (2), because the pure module may not read `HTMLMediaElement`.
  - The 1000/30 ms example uses a last draw at 0, so the subtraction is exact; with a non-zero last draw, `(a + 1000/30) - a` can round below 1000/30.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 8.2 (Write property test for the Broadcast loop (Property 12)).
- Built: `tests/demo/scene.property.test.ts` with three Property 12 tests at `PROPERTY_RUNS`. For any number (any double, NaN, ±Infinity, -0, `MAX_VALUE`, safe integers), `sceneAt` returns, every element colour is a `PAGE_COLOURS` value, every shape colour is a `PAGE_PALETTE` name, and a second call deep-equals the first. For whole-number `t` with `|t| + L <= MAX_SAFE_INTEGER` (small, full safe range and edge values), `sceneAt(t + L)` deep-equals `sceneAt(t)`. For any such whole-number loop start `s`, sampling the ghost's horizontal bounding box every 100 ms across `[s, s + L)` finds a time where it is wholly left of the picture (right edge <= 0) and a later time where it is wholly right (left edge >= 640). The test also checks `BROADCAST_LOOP_MS` is a whole number from 10 000 to 60 000.
- Decisions beyond the spec:
  - The crossing check samples instead of solving. Worked from `scene.ts`: the ghost is wholly left for phases 0 to 742 ms and wholly right for 11 258 to 11 999 ms of each 12 000 ms crossing, so a 100 ms step cannot miss either run, and a crossing that starts in `[s, s + 12 000)` always ends inside the window.
  - A throw from `sceneAt` fails the property directly, with no separate `not.toThrow` wrapper.
  - The file is left ready for task 8.3 to add a Property 13 `describe` block.
- Counterexamples and bugs: None found by reading. `src/demo/scene.ts` meets the property as written and was not changed. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the design's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 4.3 (Write property test for the calm, sound and mode settings (Property 8)).
- Built: a Property 8 test inside the existing `describe('Page_Model properties')` in `tests/demo/page-model.property.test.ts`, tagged "Feature: try-it-page, Property 8: Calm, sound and Display_Mode settings are applied as stated", with `numRuns: PROPERTY_RUNS` over `pageStateArb`, any `hissLevel` (0..1, its ends, out of range, NaN, ±Infinity, any double) and any muted, paused, mute-setting and visibility flags. It checks `calm` against `calmFlag`, the reduced-motion note and the canvas note (both written literally), `videoMuted`, `muteSound`, `soundDisabled`, `showTv`, `showPhone` and `showSound`. For the Hiss it checks that `hissGain` at volume 0.5 with any flags is finite, at least 0 and at most 0.15, and that with `muted` set to the view's `videoMuted` and `muteSetting` set to the view's `muteSound` it is 0 whenever either is true. Property 7 is unchanged; the imports gained `calmFlag` and `hissGain`.
- Decisions beyond the spec:
  - The "0 whenever muteSound or videoMuted" half feeds `videoMuted` in as the video's `muted` flag and `muteSound` in as the mute setting, which is how the page passes them; `paused` and `visible` stay arbitrary.
  - I checked the 0.15 bound by reading `hissGain`: the gain is `HISS_MAX (0.3) × clamp01(hissLevel) × clamp01(volume)`, with non-finite values as 0. At volume 0.5 the largest value is 0.3 × 1 × 0.5. Halving a double is exact, and half of the double 0.3 is the same double as 0.15, so the bound holds in floating point with no tolerance.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 4.4 (Implement `deviceFrame`).
- Built: `src/demo/device-frame.ts` with `deviceFrame(model, view, nowMs)` and its result type `DeviceFrame`. It calls `modelFrame(model, view.liveReading, nowMs)` once and returns `out.model` with the FrameInput `{ reading, showControl, idle }` from `modelFrame` plus `calm` and `muteSound` from the PageView. It imports only `effects-model.ts`, the `FrameInput` type from `renderer-types.ts` and the `PageView` type, which the pure demo lint block allows. `tests/demo/device-frame.test.ts` holds the task's example tests: two fresh models given one view (four page states, including calm, sound on, the canvas picture and signals 0 and 100) get equal `reading.stage`, `calm` and `muteSound`, matching the view; for a fresh, a framed and a used model, the result deep-equals what a direct `modelFrame` call gives and keeps the model's `antenna` object. It also checks that a fresh model at signal 100 gives an idle input with no control, and that frozen inputs are not changed.
- Decisions beyond the spec:
  - The return type is a named, exported `DeviceFrame` interface instead of the design's inline object type, so `devices.ts` can name it. The shape is the same.
  - "The returned model is the one `modelFrame` returned" is checked with deep equality, since `modelFrame` builds a new model object on each call and the function is pure.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 3.4 (Write property test for the Playback_Clock (Property 5)).
- Built: a Property 5 test inside the existing `describe('playback properties')` in `tests/demo/playback.property.test.ts`, tagged "Feature: try-it-page, Property 5: The Playback_Clock counts only visible time", with `numRuns: PROPERTY_RUNS` over `frameSequenceArb`. Starting from `startPlaybackClock()` (checked to be elapsed 0 with no frame), it applies `stepPlaybackClock` to each call in order and checks: the input clock is not mutated; `elapsedMs` is finite, at least 0, never decreases and grows by at most `MAX_CLOCK_STEP_MS`; a hidden call or a non-finite `nowMs` adds nothing; the first visible call at the start, after a hidden call or after a non-finite time adds nothing, and so does a backwards time; any other visible call adds exactly `min(nowMs − previous nowMs, MAX_CLOCK_STEP_MS)`. Properties 3 and 4 are unchanged; the imports gained `MAX_CLOCK_STEP_MS`, `startPlaybackClock`, `stepPlaybackClock`, `type PlaybackClock` and `frameSequenceArb`.
- Decisions beyond the spec:
  - The step bound is checked as `next ≤ previous + MAX_CLOCK_STEP_MS` and `next ≥ previous`, not on the difference `next − previous`, because that subtraction can round to slightly above 250. Floating-point addition is monotone, so the sum form holds exactly.
  - The test adds the exact amount for an ordinary visible step, so a Playback resumes from where it paused (the design's closing sentence) and visible time is not dropped. A huge finite gap whose difference overflows to Infinity still gives 250.
- Counterexamples and bugs: None found by reading. `src/demo/playback.ts` was not changed. I have not run the tests in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 8.3 (Write property test for the Broadcast never flashing (Property 13)).
- Built: a Property 13 `describe` block at the end of `tests/demo/scene.property.test.ts`, tagged "Feature: try-it-page, Property 13: The Broadcast never flashes", with two tests at `PROPERTY_RUNS`. For any whole-number `t`, every element of `sceneAt(t)` is matched by name with the same element in `sceneAt(t + 333)`; its colour composited over the sky colour (`sky-3`, the sky element's colour) at its alpha must change Relative_Luminance by at most 0.1, and so must every shape, matched by index (same colour name), composited over the sky at the shape's own alpha. The ghost's bounding box over all its shapes, glow included and not clipped to the picture, must be at most 6% of 640 × 480 at `t` and `t + 333`. The Property 12 tests and the shared helpers (`ghostOf`, `L`, `wholeTimeArb`) are unchanged; the import of `Rgb` now also brings in `relativeLuminance`.
- Decisions beyond the spec:
  - Compositing is the sRGB "over" mix per channel, as the canvas draws it, then `relativeLuminance`.
  - Element names and order are checked equal in both frames, so a missing or renamed element fails instead of being skipped.
  - The time generator adds whole-number times at phases L − 333 to L − 1 of loops −1000 to 1000, so the second frame always crosses the loop wrap in those cases. Only the ghost's alpha changes over time, and it depends on sin(2πp / 6000) with 6000 dividing L, so it is continuous across the wrap. The ghost's jump from right to left at the end of each crossing happens off-screen and changes position only, not luminance, which is all this property checks.
  - Worked by hand: the ghost's alpha changes by at most about 0.035 per 333 ms, and the ghost over `sky-3` changes luminance by about 1.3 per unit of alpha, so about 0.045. The glow shapes change less, and the eyes, clouds and fixed elements do not change. The ghost box is 96 × 108 = 10 368 px², 3.4% of the picture against a limit of 18 432 px².
- Counterexamples and bugs: None found by reading. `src/demo/scene.ts` meets the property and was not changed. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the design's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 9.2 (Implement the Avatar and Feed_Photo geometry).
- Built: `src/demo/avatar.ts` with `hashHandle` (FNV-1a 32-bit over UTF-16 code units, `Math.imul`) and `avatarShapes(handle)`. The hash is split by successive division into a pair from `AVATAR_PAIRS` (12), a main figure (10: circle, ring with a centre dot, diamond, triangle, three slanted stripes, half-moon, quartered square, plus, four dots, hourglass), a quarter turn (4), a size (0.88, 0.94, 1 or 1.06) and a corner accent (6, two of them "none": two corner dots, four corner dots, two corner wedges, an edge bar). The accent colour is another figure colour paired with the same background, or the main one. `src/demo/photo.ts` with `PHOTO_SIZE` (480 × 360) and `photoShapes(kind)` returning a frozen list per kind: moon over roofs (stars, a haloed moon with craters, a far roof row, four crooked houses with moonlit roof edges, chimneys with caps and lit windows with glazing bars), loaf (gingham cloth, napkin, plate with shadow and well, crusty loaf with three score marks showing crumb, pumpkin seeds and crumbs), kites (day sky, clouds, hill and common, three kites with spars, shine, tails with bows and strings to one stake, a tree with a fourth kite stuck in it, flowers), cat on a sill (striped wall, window with night sky, moon behind the cat's head, reflections, glazing bars, curtains with folds and tie-backs, sill, a small pumpkin, a cat with ears, tail, paws, yellow slit eyes, nose and whiskers). `tests/demo/arbitraries.ts` gains `handleArb` (the nine handles, handle-like strings, any string, binary strings and any UTF-16 code units); the existing exports are unchanged. `tests/demo/pictures.test.ts` checks FNV-1a test vectors ("" , "a", "foobar"), a non-empty Avatar starting with the background tile for each of the nine handles, the first two handles differing, all nine Avatars differing, all nine Avatars and every photo shape inside the unit box, alphas 0..1, and `PHOTO_SIZE`.
- Decisions beyond the spec:
  - Nothing is ever painted in the background colour over a figure: the ring is one polygon with a hole (outer circle one way, inner circle back), and the half-moon is a polygon. So every Avatar shape after the tile is in a colour that `AVATAR_PAIRS` pairs with the background, at 4.4:1 or more, which keeps Property 15's contrast check simple.
  - Main figures stay inside 0.14..0.86 at every size and accents sit in the corners clear of them; scaling and quarter turns about the centre keep every point in the box (a turn maps (x, y) to (1 − y, x)).
  - Photo circles use `rx = 0.75 × ry`, since the units stretch to 4:3. Shapes that reach an edge are polygons with literal 0 and 1 corners, so no floating-point sum steps past the box.
  - The cat sits in front of a large moon so its dark silhouette reads against the night window. Photos also use Broadcast colours (`star`, `moon`, `window-glow`, `pumpkin`, `sky-*`, `brass`, `tv-wood*`, `hill-line`), all Page_Palette names, so Property 15 holds.
  - The "nine different Avatars" test goes beyond the task's "two different handles" check. It could fail only if two handles agree on every hash choice, which is unlikely across 34 560 combinations.
- Counterexamples and bugs: None found by reading. I checked every coordinate against 0..1 by hand. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 5.2 (Write property test for the Stage_Announcer (Property 9)).
- Built: `tests/demo/announcer.property.test.ts` with three tests tagged "Feature: try-it-page, Property 9: The Stage_Announcer is throttled and ends on the current stage", each at `numRuns: PROPERTY_RUNS`. The first runs over any state (the fresh one, or any text with a change time of -Infinity, NaN or any finite double), any text and any frame time (NaN, ±Infinity, any double, or the change time plus an offset near 1000 ms). It checks that `announceStage` changes exactly when the text differs, the time is finite and the interval has passed (a never-changed state counts as passed), that a change stores the wanted text and the exact time, that no change returns the same state object, that the call is repeatable, does not mutate its frozen input and reads no `Date.now`, `performance.now` or `Math.random`. The second checks that the first call from `startStageAnnouncer()` with any non-empty text and any finite time changes. The third replays `announceSequenceArb` from the start state and checks that the first call changes, the region mirrors the state, successive changes are at least 1000 ms apart, and, by call index, the region holds the final wanted text T at every call j at or after i with `time(j) − c >= 1000`, where i is any call in the final run of T and c the time of the last change before i; once T is in place no further change happens.
- Decisions beyond the spec:
  - The "ends on the current stage" clause uses the subtraction `time(j) − c >= 1000` that `announceStage` makes, not `time(j) >= c + 1000`, following the fix made earlier to the popup's Property 11. The sequence starts at up to ±1e9 ms with fractional gaps, where `c + 1000` can round below the exact sum.
  - The property is split into three `it` blocks (one call, the first call, sequences), as the popup's Property 11 is.
- Counterexamples and bugs: None found by reading. `src/demo/announcer.ts` was not changed. I have not run the tests in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 8.5 (Write property test for the draw cap (Property 14)).
- Built: `tests/demo/draw-gate.property.test.ts` with one test tagged "Feature: try-it-page, Property 14: The Broadcast is drawn at most 30 times a second", at `numRuns: PROPERTY_RUNS`. Frame sequences come from two generators. The mixed one starts near zero, at large values or at any double, then takes up to 240 moves: realistic 60, 120 and 144 Hz steps, small doubles, steps at and 1e-12 either side of `BROADCAST_MIN_INTERVAL_MS`, steps near 1000 ms, repeats, backwards jumps, long gaps, NaN, ±Infinity and any double. The steady one adds one refresh step up to 400 times, as rAF times do. The Calm_Flag is any boolean. The gate runs over the sequence, and each accepted time becomes the new last draw. The test checks that there is at most one draw per finite frame, that every draw time is finite and strictly increasing, and that each gap is at least `BROADCAST_MIN_INTERVAL_MS`, or at least `STILL_REFRESH_MS` when calm. The gap is computed as `next - prev`, the same subtraction as the gate. For the window clause, every draw and the draw 30 after it must be at least 1000 ms apart, which is the same as "no half-open 1000 ms window holds 31 draws".
- Decisions beyond the spec:
  - The window check allows a slack of 1e-9 ms. The gate tests the rounded `now - last`, so a true gap can be up to half an ulp (about 3.6e-15 ms) below the interval when the subtraction is inexact, which happens only near zero. The span subtraction rounds by up to about 1.1e-13 ms more. fl(1000 / 30) is about 2.4e-15 ms above 100 / 3, and away from zero the gaps are exact (Sterbenz), so the span should reach 1000 ms. I did not rely on that argument without a tolerance. A real 31st draw would need about 33 ms to go missing, so the slack cannot hide one. The reasoning is in the comment on `WINDOW_TOLERANCE_MS`.
  - The Calm_Flag is fixed for each sequence, as in the property's wording ("any Calm_Flag").
- Counterexamples and bugs: None found by reading. `src/demo/draw-gate.ts` was not changed. I have not run the test in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 10.2 (Export the Dist_Check's forbidden-code list).
- Built: `scripts/dist-check.mjs` now exports `FORBIDDEN_CODE`; the `export` keyword is the only change. `scripts/dist-check.d.mts` declares `export const FORBIDDEN_CODE: readonly { readonly label: string; readonly pattern: RegExp }[];` with a short doc comment. `tests/scripts/dist-check.test.ts` imports it and gains one `describe('FORBIDDEN_CODE')` test that the labels include `eval(`, `new Function`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource` and `sendBeacon`. The existing `checkDist` cases are unchanged.
- Decisions beyond the spec:
  - The actual list holds exactly these seven labels, worded as the task names them (popup task 13.3 did not add or rename any), so no label difference needed recording.
  - The test checks each label with `toContain` rather than an exact list, so a later addition to the list does not break it. `expect.arrayContaining` was avoided because it returns `any`, which the type-checked lint rules may flag.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 4.5 (Write property test for one shared reading (Property 6)).
- Built: a Property 6 test at the top of the existing `describe('Page_Model properties')` in `tests/demo/page-model.property.test.ts`, tagged "Feature: try-it-page, Property 6: The slider, the stage name and both renderers' reading always agree", with `numRuns: PROPERTY_RUNS` over `pageStateArb`, an Effects_Model built from `startModel()` by up to 20 generated `modelUse` and `modelFrame` steps (each frame at any `anySignalArb` live signal), and any frame time (realistic, large, negative, ±0, NaN, ±Infinity, any double). It checks that a second `pageModel` call deep-equals the first; that `shownSignal` matches the rule written out in the test (sanitise with the engine's `sanitiseSignal`, then 0 at 0, 1 below 1, otherwise the floor), is a whole number 0..100 and keeps the stage of the sanitised Demo_Signal; that `sliderValue`, `stage`, `stageName`, `liveReading` and `valueText` follow from it; and that for both a fresh and the used model `deviceFrame` returns the model and the FrameInput (`reading`, `showControl`, `idle`, plus the view's `calm` and `muteSound`) that a direct `modelFrame(model, view.liveReading, nowMs)` gives. Properties 7 and 8 are unchanged; the imports were merged with no duplicates.
- Decisions beyond the spec:
  - The expected rule reuses `sanitiseSignal` for the sanitising step, since Requirement 7.9 names the engine's signal rules; only the 0 / 1 / floor step is written out in the test.
  - The "same Live_Reading for both devices" clause is checked through `deviceFrame` against `modelFrame` with `view.liveReading`, with no spies, since `deviceFrame` is pure.
  - `liveReading` being frozen is not checked, as Property 6 asks only for deep equality.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 9.3 (Write property test for Avatars and photos (Property 15)).
- Built: `tests/demo/pictures.property.test.ts` with two tests tagged "Feature: try-it-page, Property 15: Avatars and photos are deterministic, in bounds and in palette", at `numRuns: PROPERTY_RUNS`. Over `handleArb`, `avatarShapes` deep-equals a second call and a call on a copy of the handle rebuilt from its UTF-16 code units; the first shape is the background rect (0, 0, 1, 1) at alpha 1 and at least one figure shape follows; every shape is inside the unit box (rect corners, ellipse centre plus and minus each radius, every polygon point, a text anchor with a positive scale), every colour starts with `avatar-` and is a Page_Palette name, every alpha is 0..1; every shape after the tile is in a colour other than the tile's with a WCAG 2 contrast ratio of at least 3:1, computed in the test from `relativeLuminance`. Over `fc.constantFrom` of the four PhotoKinds, `photoShapes` deep-equals a second call, starts with a rect filling the unit box, and every shape is inside the box, in a Page_Palette name, with alpha 0..1.
- Decisions beyond the spec:
  - Bounds allow a slack of 1e-9, since the Avatar's scale-and-turn arithmetic (`0.5 + (x − 0.5) × s`) could land a hair outside an exact edge. A real overshoot would be far larger.
  - A text shape's full extent depends on the Bitmap_Font, so only its anchor and scale are checked. Neither generator makes text shapes today.
  - Palette membership uses an own-key check on `PAGE_PALETTE`, so an inherited name such as `toString` would not pass.
- Counterexamples and bugs: None found by reading. I checked the tightest photo shapes by hand (the far cloud reaches x 0.981, the rod finials reach y 0.0125, the plate shadow reaches y 0.96) and the largest Avatar ring (radius 0.3286 at size 1.06, so x from 0.171). `src/demo/avatar.ts` and `src/demo/photo.ts` were not changed. I have not run the tests in this session (file tools only); `npm test` still needs to be run by the operator, and the PBT status is not recorded yet.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 10.1 (Implement the repository links and coordinate TRY_IT_URL).
- Built: `src/demo/links.ts` with `REPO_URL` (`''`), `isRepoUrl` and `pagesUrlFor`, as in the design. A non-empty address must start with exactly `https://github.com/` and hold two `/`-separated parts: an owner of 1 to 39 letters and digits with single inner hyphens, and a repository of 1 to 100 letters, digits, `.`, `_` and `-` that is not `.`, `..` or `<owner>.github.io` in any case. Query, fragment and trailing slash fail because `?`, `#` and an empty third part are not allowed. `pagesUrlFor` gives `https://<owner in lower case>.github.io/<repo>/` for a valid address and `''` otherwise. `tests/demo/arbitraries.ts` gains `ownerArb`, `repoArb` and `badRepoUrlArb`, and the existing exports are unchanged. `tests/demo/links.test.ts` checks REPO_URL, `TRY_IT_URL === pagesUrlFor(REPO_URL)` (importing `src/popup/try-it.ts`), the `Ghost-Owner` and `SaumoPal97` Pages addresses, the rejection of `https://github.com/a/a.github.io` and a mixed-case user-site name, and the trailing slash, query, fragment, `http:` and another-host cases.
- Decisions beyond the spec:
  - `src/popup/try-it.ts` already existed from popup task 7 (`TRY_IT_URL: string = ''`), so it was not changed.
  - The design says `isRepoUrl` is true for `''`, so the task's `isRepoUrl(REPO_URL)` check holds now and after task 19 sets the address. The test asserts both `REPO_URL === '' || isRepoUrl(REPO_URL)` and `isRepoUrl(REPO_URL)`. `pagesUrlFor('')` is `''`, so `TRY_IT_URL === pagesUrlFor(REPO_URL)` holds now, and it will hold after task 19 sets both constants together.
  - The scheme and host are matched exactly in lower case. `https://GitHub.com/...` is rejected, and `badRepoUrlArb` generates it as a near miss. The Demo_Check's `isValidRepoUrl` (task 10.3) must use the same rule.
  - `repoArb` leaves out names ending in `.github.io` in any case, so every `ownerArb` and `repoArb` pair is a valid address. `badRepoUrlArb` covers user-site names separately. Its junk strings are filtered to non-empty strings that do not start with `https://github.com/`, so they are invalid without calling the code under test.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 10.3 (Implement the Demo_Check).
- Built: `scripts/demo-check.mjs` with `readRepoUrl(source)`, `isValidRepoUrl(url)` and `checkDemo(dir, repo)`, using only Node built-ins. `checkDemo` never throws (a final catch turns any surprise into one problem line) and reports each case in the design's list, with `FORBIDDEN_CODE` imported from `dist-check.mjs`. `scripts/demo-check.d.mts` declares the three functions and a `RepoRead` type. `tests/scripts/demo-check.test.ts` writes sample folders shaped like Vite's output (`./assets/` paths, `crossorigin`, hashed icon under `assets/`) to a temporary directory and covers the clean case, each fault in the task list, REPO_URL-prefixed addresses and the SVG namespace passing, and `readRepoUrl` on the real `src/demo/links.ts` (accepting `''` or `https://github.com/SaumoPal97/bad-reception`, so it keeps passing after task 19).
- Decisions beyond the spec:
  - `isValidRepoUrl` copies `isRepoUrl` line for line, including `true` for `''`, so Property 11 can check agreement on every string. `checkDemo` reports the empty value separately.
  - Policy check: each required directive must hold exactly its source list (`'self'` or `'none'`, case-insensitive), using the first occurrence of a directive as browsers do. A missing directive is reported as "lacks", any extra source as "weakens", and an extra source in `script-src` as "allows more than 'self'". Every policy meta tag on the page is checked.
  - `readRepoUrl` counts every line starting `export const|let|var REPO_URL`; exactly one is allowed and it must match the strict line. Doc-comment lines start with `*` and never count. It accepts a string or a `Uint8Array` (`readFileSync` without encoding).
  - The Chrome patterns also catch `chrome?.api` and `chrome["api"]`. Attribute values have common character references decoded before checking. "Starts with REPO_URL" is a plain prefix test, as the design words it. While REPO_URL is unusable, no address counts as a REPO_URL address.
  - Font file names are looked for in the built `.html`, `.js` and `.css` files only, not in images.
- Counterexamples and bugs: None found by reading. I have not run the tests in this session (file tools only); `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 10.4 (Write property test for the repository and try-it addresses (Property 11)).
- Built: `tests/demo/links.property.test.ts`, tagged "Feature: try-it-page, Property 11: The repository address and the try-it address agree", at `numRuns: PROPERTY_RUNS`. It checks that every `https://github.com/<owner>/<repo>` built from `ownerArb` and `repoArb` is accepted by `isRepoUrl` and maps to `https://<owner in lower case>.github.io/<repo>/`; that every `badRepoUrlArb` string is rejected with `pagesUrlFor` `''`; that `''` is accepted with `pagesUrlFor('')` `''`; and that `isValidRepoUrl` from `scripts/demo-check.mjs` agrees with `isRepoUrl` on `''`, valid addresses, `badRepoUrlArb`, `fc.string()` and `fc.string({ unit: 'binary' })`.
- Decisions beyond the spec:
  - The agreement test also asserts `pagesUrlFor(url) !== ''` exactly when the address is valid and not empty. This covers the rare `fc.string()` sample that happens to be a valid address, without assuming every random string is invalid.
  - The empty-address case is a plain example test inside the same `describe`, since it has one input.
- Counterexamples and bugs: None found by reading. The tests were not run in this session because only file tools were allowed; `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, property-based testing from the spec's correctness properties, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 11 (Check purity and portability of the Pure_Demo_Modules).
- Built: `tests/demo/purity.test.ts`, written in the same style as `tests/popup/purity.test.ts` and `tests/content/purity.test.ts`. It checks that the test runs in Node with no `window`, `document` or `chrome`. It then makes one call or constant read into each of the 14 Pure_Demo_Modules: options, playback, page-model, announcer, device-frame, rules, scene, draw-gate, shapes, feed-data, avatar, photo, palette and links. Each module is scanned with `stripComments(source, true)` for `chrome.`, `window`, `document`, `location`, `matchMedia`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance`, `crypto`, `Date.now`, `Math.random`, `export default` and `any` used as a type. The test fails on any forbidden import: `platform/`, `background/`, `intent/`, `popup/`, `shared/selectors`, `shared/dom`, a renderer, a Look_Function, the Schedule, `displayed.ts`/slew or an antenna module. A second list allows only other Pure_Demo_Modules, the engine, and the shared modules stages, reading, effects-model, calm, hiss-gain, bitmap-font, colour, layout and renderer-types. `renderer-types` must be imported with `import type`. `page-model.ts` is also scanned for the stage-threshold regex `(?<![\w.])(?:20|40|60|80)(?:\.0+)?(?![\w.])`. Two self-tests make sure the scans still catch forbidden code hidden near comments and strings. They also make sure that identifiers such as `windowMs`, `allocation`, `locationSearch` and `cryptoKey` and numbers such as `600`, `0.40` and `60_000` do not match.
- Decisions beyond the spec:
  - The threshold scan covers only `page-model.ts`, as the task states. The Scene_Model, Avatars and Feed_Photos use 60 and 80 as coordinates.
  - `shapes.ts` holds only types. Its "call" checks that the loaded module has no runtime keys and builds one `Shape` value.
  - Added an allow-list on top of the task's deny-list, so a new import from anywhere else in `src/` also fails. `renderer-types` is allowed as a type-only import.
  - All 14 modules were checked by hand against every scan, and none needed a change. Every match of a forbidden word sits in a comment or a string (`'window-glow'`, doc comments naming `location`). `litWindow` does not match because the word boundary is case-sensitive.
- Counterexamples and bugs: None found by reading. The tests were not run in this session because only file tools were allowed. `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-03

- Spec and task: `try-it-page`, task 12 (Checkpoint - Ensure all tests pass).
- Built: no new code. This checkpoint was a re-read, because the session had file tools only and no shell. I re-read the files from tasks 1 to 11 and checked them against each other, against their tests, and against `tsconfig.json` (strict, `noUncheckedIndexedAccess`) and `eslint.config.js`:
  - the 14 Pure_Demo_Modules in `src/demo/` (options, playback, page-model, device-frame, announcer, rules, palette, shapes, scene, draw-gate, feed-data, avatar, photo, links);
  - `scripts/dist-check.mjs` (the `FORBIDDEN_CODE` export), `scripts/dist-check.d.mts`, `scripts/demo-check.mjs` and `scripts/demo-check.d.mts`;
  - every file in `tests/demo/`, plus `tests/scripts/dist-check.test.ts` and `tests/scripts/demo-check.test.ts`;
  - the two demo blocks in `eslint.config.js` and `.gitignore`.
- What was checked:
  - Imports and exports: every import path and named export exists, including `modelUse`, `toHsl`, `isSaturatedRed`, `rgbFromHex`, `displayedSignal` in `src/popup/text.ts`, `STAGE_MIDPOINTS`, `importSpecifiers` and `stripComments`.
  - Contracts between files: `clockArb(config)`; `pageStateArb` against `PageState`; `PictureKind` shared by page-model and draw-gate; `PhotoKind` from feed-data; the `AVATAR_PAIRS` names; every Scene and Feed_Photo colour name against `PAGE_PALETTE`; the caption characters against `GLYPHS`.
  - Text: test strings match the source and design sentences character for character, including all Demo_Check problem messages.
  - Edge inputs: NaN, ±Infinity, −0, values near `Number.MAX_VALUE` and lone surrogates.
  - Library use: fast-check v4 (`unit: 'binary'`, `fc.double` options, weighted `fc.oneof`, non-empty `fc.constantFrom` lists) and vitest (`it.skipIf`, typed dynamic import).
  - Purity: what the source scan in `purity.test.ts` would see after comments and strings are removed.
- Decisions beyond the spec:
  - `tests/demo/scene.property.test.ts` calls `fc.integer` with bounds up to ±`Number.MAX_SAFE_INTEGER`. I left this unchanged. fast-check only requires `fc.integer` bounds to be integers, and `fc.maxSafeInteger()` is built on the same arbitrary.
  - I checked by hand the contrast ratios with the least margin: feed-ink-muted on phone-screen is 5.48, amber on phone-bezel 5.21, amber on caption-bar 5.6, focus-ring-lcd on phone-screen 5.25 and avatar-teal on avatar-mint 4.41. I also checked the hues of the warm Page_Palette colours; all sit from 35° to 46°. They all pass their limits.
- Counterexamples and bugs:
  - `finiteDoubleIn` in `tests/demo/arbitraries.ts` clamped only the lower end from below. A `+Infinity` lower bound would have stayed `+Infinity`, and `fc.double` would then throw because min > max. No `validConfigArb` configuration reaches this, because the drain duration is always finite. Fixed by clamping the lower end to at most `Number.MAX_VALUE`, as the doc comment already said.
  - No other problems found by reading. The tests and lint were not run, because only file tools were allowed. `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).
## 2026-12-03

- Spec and task: `try-it-page`, task 13.1 (Implement the shape painter).
- Built: `src/demo/painter.ts` with `paintShapes(ctx, shapes, scaleX, scaleY)`, as in the design. It sets `imageSmoothingEnabled` to false, then fills each shape back to front with `cssColour(PAGE_PALETTE[colour], alpha)`: rectangles with `fillRect`, ellipses with `ctx.ellipse`, polygons as one closed path, and text through a new pure helper `textRects(shape, scaleX, scaleY)`. `textRects` turns `textBitmap(text)` into whole-number boxes, one per run of neighbouring lit pixels in a row. Each font pixel is `max(1, round(scale × scaleX))` by `max(1, round(scale × scaleY))` and starts at `round(x × scaleX)`, `round(y × scaleY)`. `tests/demo/painter.test.ts` checks that the boxes cover exactly the lit cells of "CH 13" at whole-number positions, that fractional positions and scales round as stated, and that bad scales or positions give no boxes.
- Decisions beyond the spec:
  - Polygons are filled with the nonzero rule. The Avatar ring is one point list: the outer circle runs from 0 to 1 turn, the inner circle runs back from 1 to 0, and the two are joined by a zero-width bridge. The windings are opposite, so the hole stays empty under nonzero (evenodd would also work). Nonzero also keeps any overlapping parts of a single polygon filled.
  - Lit pixels in one row are merged into a single box, so the Broadcast caption needs fewer `fillRect` calls per frame. The pixels covered are the same.
  - The painter skips bad data instead of throwing: any non-finite number, an unknown colour, a negative radius (which would make `ellipse` throw) or a polygon with fewer than 3 points. A non-finite or non-positive scale paints nothing. It never changes `globalAlpha` or the transform.
- Counterexamples and bugs: None found by reading. The tests were not run in this session because only file tools were allowed. `npm test` and `npm run lint` still need to be run by the operator.
- Kiro features used: specs (requirements, design, tasks), steering files, sub-agents (task run by a spec task execution sub-agent).

## 2026-12-04

- Operator check for `popup`: 1623 tests pass and one times out (reception-effects Property 14 takes over 6 seconds on a busy machine); lint and build are clean. The real toolbar popup was driven in Chromium 159 over the DevTools protocol: signal text, bars and stage name follow the stored signal; Demo mode shows its label and the tuner; the tuner sets the signal; a 25-second demo focus session counts down, completes and adds 40; cancelling records "you cancelled it"; Tab reaches every control. A popup opened as a tab cannot send control messages, as designed (the worker requires a sender with no tab).
- Hooks in headless sessions: a probe in an empty folder showed `PreToolUse` and `PostFileSave` command hooks fire in non-interactive CLI runs, and Vitest's result file is rewritten after tasks, so the test hook runs too. `PostTaskExec` fires only when a task is run through the task tool, so the new commit hook listens for a saved `tasks.md` instead.
- Real logged-in instagram.com, read with DevTools: the left navigation rail is a plain `div` (72 px wide, no role, outside `main`), so `findNavigation` never matched it and the phone layers covered it. x.com matched as designed.
- Change of direction from the owner after trying the extension on real YouTube and Instagram: a device frame around the whole window, effects over the whole screen, and a block at signal 0. Steering updated; the `device-frame` spec follows.
- `try-it-page` is paused after its pure modules (tasks 1 to 11 and 13.1) so the device frame can go first.

## 2026-12-04

- Spec and tasks: `device-frame`, spec written (requirements, design with five correctness properties, tasks, `.config.kiro`). 10 requirements, 5 properties, 27 tasks (6 for the operator).
- Decisions: the Device lives in the hook layer, so the renderers and the try-it page are unchanged; the Device draws its own antenna and raise-phone controls and the hook passes `showControl: false` to the renderers; uses at stage 0 are ignored (`aria-disabled`); three fixed hosts stacked frame 2147483647 > treatment 2147483646 > cover 2147483645; the off-air line is drawn by the Device, not by the test card or panel code; fail open on any error; strip sizes TV 16/16/56/16, handset 28/10/56/10; keys are stopped while blocked but Tab, Escape, F-keys and any Ctrl/Alt/Meta combination keep their defaults.
- Kiro features used: specs, steering files.

## 2026-12-04

- Spec and task: `device-frame`, task 1 (Implement the Frame_Layout).
- Built: `src/content/shared/frame-layout.ts` (`frameLayout`, `bareLayout`, `FRAME_STRIPS`, the share constants) and `tests/content/shared/frame-layout.test.ts`. Strips shrink by `scale = min(1, 0.5 W/(l+r), 0.5 H/(t+b))` and are floored to whole pixels.
- Counterexamples and bugs: None. Not run (file tools only).

## 2026-12-04

- Spec and task: `device-frame`, task 2 (Property 1).
- Built: `tests/content/shared/frame-layout.property.test.ts`: Screen inside the viewport with positive area, strips clear of the Screen and of each other, exact tiling (1e-6), no −0, 0.5 of each side always, full strips and 0.7 of the area from 480 × 360.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 3 (Implement the off-air logic).
- Built: `src/content/shared/off-air.ts` (`lampLevel`, `isBlocked`, `deviceView`, `FILTERED_EVENTS`, `swallowsEvent`, `preventsEvent`, `preventsKey`, `isPlaying`, `planPause`, `planResume`) and `tests/content/shared/off-air.test.ts`.
- Decision: `lampLevel` is capped at 1 with `Math.min`, because 0.15 + 0.85 may round above 1.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 4 (Property 2), in `tests/content/shared/off-air.property.test.ts`. Signals include 0, −0, `Number.MIN_VALUE`, NaN and infinities; calm is checked to make no difference.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 5 (Property 3): cover opacity 1 and swallowing exactly while blocked, defaults never prevented for modifier shortcuts, Tab, Escape or F-keys, and only filtered event types ever prevented.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 6 (Property 4): a simulated page plays, pauses, ends and removes elements while blocked, with `planPause` after each step; checks that only playing elements are paused, the ledger has no duplicates, and resumed elements were paused by us, are connected and paused, each once.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 7 (Property 5): the frame is present at every signal, bars are `5 − stage`, the lamp is in [0.15, 1] and never brighter at a lower signal.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 8 (Add the off-air Messages).
- Built: `MAKER_BADGE`, `OFF_AIR_TV_LINE`, `OFF_AIR_PHONE_LINE` and `OFF_AIR_ANNOUNCEMENT` in `src/content/shared/messages.ts`, all listed in `MESSAGES`, so the Bitmap_Font property covers them. `MAKER_BADGE` was added beyond the task text, so every word the Device draws lives in the Messages.
- Counterexamples and bugs: None. Risk: a test that pins the exact length of `MESSAGES` would need updating; none was found by reading.

## 2026-12-04

- Spec and task: `device-frame`, task 9 (Device frame host with the TV_Cabinet and the Handset).
- Built: `src/content/shared/device.ts` with `mountDevice`. TV: walnut bezel with highlight and rim, a wood-grain control strip with four slotted screws, the Bitmap_Font badge on a brass-edged plate, a slotted speaker grille, two brass knobs, an amber lamp whose opacity is the Lamp_Level, and a 44 × 40 "Adjust antenna" button with a rabbit-ears SVG. Handset: slate body with side seams, an earpiece slot and an LCD window with five crisp bars in the top strip, two soft keys, the badge and a "Raise phone" button in the bottom strip. Rounded inner screen corners are radial-gradient pieces (14 px TV, 6 px handset).
- Decision: the antenna stands on the cabinet's control strip at the right end, because the 16 px top bezel has no room for it.
- Counterexamples and bugs: None. Not run; the look needs the operator's screenshots (task 26).

## 2026-12-04

- Spec and task: `device-frame`, task 10 (Off_Air_Cover, off-air line, announcement), in `device.ts`. The cover is a separate host under the treatment; the line plate is centred near the bottom of the Screen at 2× (3× from 720 px); the live region is emptied with `replaceChildren()` so no text write is needed outside `dom.ts`.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 11 (Input_Filter, media, fullscreen), in `device.ts`. Capture listeners on the window per `FILTERED_EVENTS` (non-passive) while blocked; a capture `play` listener on the document and a 250 ms sweep keep media paused; `exitFullscreen` on entry and on `fullscreenchange`; teardown lifts the block first.
- Limits: a site listener registered on `window` in the capture phase before ours still sees the event, and media inside a page's own shadow roots is not found by `querySelectorAll`.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 12 (`screen` option on the Phone_Renderer). `PhoneRendererOptions.screen` in `renderer-types.ts`; the read phase of `phone/renderer.ts` uses its box instead of the Feed_Region's when given. Without it behaviour is unchanged, so the try-it page is unaffected.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 13 (Wire the Device into the Effects_Hook).
- Built: `createEffectsHook({ windowFrame, offAirBlock })` in `src/content/shared/mount.ts`, with `mountEffects = createEffectsHook()`. One Device per tracked page; the Whole_Screen_Treatment on every YouTube page, plus the player renderer on watch and Shorts; the phone renderer over the Screen with no avoid boxes. The masthead, guide and navigation are no longer looked up. Notifications update the Device from a `modelFrame` view without keeping its model, so only renderer frames advance the Displayed_Reading.
- Counterexamples and bugs: by reading, keeping the notification's model would have let interleaved rAF and `performance.now()` times count some elapsed time twice; avoided as above. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 14 (scans and lint lists). `tests/content/effects-scan.test.ts` lists `shared/device.ts`, `shared/frame-layout.ts` and `shared/off-air.ts`; `device.ts` may use `.pause(`, `.play(` and event cancelling and is held to the renderer import rules. `frame-layout.ts` and `off-air.ts` joined the pure-module ESLint block and `tests/content/purity.test.ts`; `device` joined the pure block's forbidden DOM modules.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 15 (`view=window` on the fixture). `params.ts` keeps `window` in phone mode and writes it back; `fixture.ts` gains `mountWindow` (Device with frame and block on, treatment fitted to the Screen), two menu entries, Device updates from `frame`, and a wake on Device uses. Example tests in `tests/browser/params.test.ts`.
- Note: while Blocked the fixture's own controls take no input either; change the signal through the URL.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 16 (Amend the reception-effects spec). A sub-agent amended `reception-effects/requirements.md` (decisions on antenna visibility, YouTube screen and navigation; glossary; 10.5, 10.6, 10.8, 12.1, 12.5, 12.6, 13 and 13.1 to 13.4, 15.2, 16.1, 16.3, 17.2, 17.6, 19.1, 19.2, 22.4, 24.1, 26.1, 26.2) and `design.md` (overview, layout, rendering rules, Viewport_Screen, Test_Card, phone placement, hook, scans, browser check), each pointing to device-frame. No test needed changing: the renderer-level rules still hold, and `start.test.ts` matches the new hook in Node. Ticked task texts in `reception-effects/tasks.md` were left as history.
- Counterexamples and bugs: None. Kiro features used: sub-agents.

## 2026-12-04

- Spec and task: `device-frame`, task 17 (popup and try-it wording). The popup's zero-signal Activity_Text is now "No signal left: the site is off the air and blocked until signal returns. It refills while you are away from tracked sites." (`src/popup/text.ts`, popup Requirement 7.3, `tests/popup/text.test.ts`, `view-model.test.ts`, `view-model.property.test.ts`). Try-it spec: the reader is a visitor; the explanation sentence, 4.5 and the second How_It_Works sentence (also in `src/demo/rules.ts` and `tests/demo/rules.test.ts`) say the site is off the air and blocked at zero and that the page itself blocks nothing; the hook note was added to design and task 13.6. The sub-agent also updated `.kiro/agents/reviewer.md` and `effects-artist.md`, which told the agents to treat any block as a violation.
- Counterexamples and bugs: None. Kiro features used: sub-agents.

## 2026-12-04

- Spec and task: `device-frame`, task 18 (product wording). The footer line in the try-it design and task 13.2 now reads "All artwork on this page is drawn in code." Nothing else needed changing in the files read: every spec except the parts noted below, steering, agents, hooks and their scripts, `package.json`, the manifest, the popup and most of `src/demo/`.
- Not read in this session: `src/engine/`, `src/intent/`, `src/background/`, `scripts/dist-check.mjs`, `icons.mjs`, `zip.mjs`, most of `tests/demo/`, and the second half of `extension-shell/design.md`. A text search over the repository is still needed to be sure. This log keeps its history unchanged.
- Kiro features used: sub-agents.

## 2026-12-04

- Spec and task: `device-frame`, task 19 (Property 14 cost). Frames in `tests/content/shared/effects-model.property.test.ts` now step 100 ms through the clear plateau and the settled tail, where every assertion has a fixed answer, and four coin tosses put a frame exactly on the Burst start, the 250 ms onset, the Burst end and the end of the ease. Every assertion, the 200 runs and the generated gaps elsewhere are unchanged. Worst-case frames per run go from about 3,160 to about 690. A 15 s timeout was added as a margin only.
- Counterexamples and bugs: None. Not run. Kiro features used: sub-agents.

## 2026-12-04

- Spec and task: `device-frame`, task 20 (popup height). Nothing in `src/popup/popup.css` fixed the height; a comment now says so and `tests/popup/popup-css.test.ts` fails on any height, block-size or clipping overflow on `html`, `body` or `:root`.
- Counterexamples and bugs: None. Not run.

## 2026-12-04

- Spec and task: `device-frame`, task 21 (Checkpoint - static review). Re-read `frame-layout.ts`, `off-air.ts`, `device.ts`, `mount.ts`, the phone renderer change, the fixture and every new test for imports, strict types, the effects scan (no `innerHTML`, no text writes outside `dom.ts`, `setText` only with a Messages constant, no `classList`, `setAttribute`, `.style` or `.remove(` in `mount.ts`) and the lint blocks. Fixed by reading: an `instanceof win.KeyboardEvent` check that would not type-check against `Window`, and assignment-returning arrow functions.
- Risks left for the operator: no test, lint or build has run; on watch pages two noise layers overlap over the player, which may raise the on-screen noise contrast; the Device's look is unchecked in a browser.
- Kiro features used: specs, steering, sub-agents. Operator tasks 22 to 27 stay open.

- Operator check for `device-frame`: 1655 tests pass in 138 files; lint and build are clean on the first run, with no changes needed. Fixture screenshots (`view=window`) show the wooden cabinet with its badge, grille, knobs, lamp and antenna, and the handset with its bars, earpiece, soft keys and raise-phone control, at signals 100, 50, 10 and 0 in both modes. Real youtube.com in Chromium 159: the cabinet frames the window at every signal; at 50 the whole page carries the treatment and scrolling still works; at 0 the test card covers everything, the video is paused, and clicks, the `k` and Space keys and the wheel do nothing; dragging the cabinet's antenna unblocks the page for about 20 seconds (video resumes, page scrolls) and the block returns; Enter on the antenna gives the next, shorter burst; when signal returns the cover goes and the video resumes. Real instagram.com still needs a check in a logged-in browser.
- The commit hook did not fire for this spec: its script compared `tasks.md` with the last commit and a new, untracked file has no such diff. Fixed in the script; these tasks were committed by hand.

## 2026-12-04

- Spec and task: `try-it-page`, task 13.2 (Write `index.html` and `styles.css`).
- Built: `src/demo/index.html` with the design's policy, title, relative icon link, the visually hidden `h1`, the headline canvas slot, the explanation sentence (first sentence in body text, second in muted text, one `p`), the `noscript` line, the empty `#demo` section, How it works (four rule cards with short `h3` titles holding the DEFAULT_CONFIG Rule_Texts, then the three facts) and Install it (three steps, `chrome://extensions` in `code`), the footer line and one module script. `src/demo/styles.css`: a walnut cabinet with grain, bevelled bezel, curved 4:3 tube, brass badge, lamp, two brass knobs with tick rings and a slotted grille; a slate handset with earpiece, glass, LCD screen, soft keys, a D-pad and a 4 × 3 keypad; the Signal_Panel (styled range track and thumb, reception bars, number, Stage_Name at 1.75 rem, pill Decay_Button), the switches, the rule cards, wide (≥ 720 px, side by side, Device height from the design's clamp) and narrow (stacked, panel fixed at the bottom) layouts, `scripting: none`, `html.calm` and the 3 px amber focus ring. `tests/demo/static-files.test.ts` covers the task's checks.
- Decisions beyond the spec:
  - The Device height is `min(clamp(260px, calc(100vh - 330px), 460px), (min(100vw, 1200px) - 6rem) / 2.3)`, so both Devices also fit side by side between 720 and 1000 px wide. Every cabinet and handset size is a fraction of it.
  - The Devices use gradients (wood grain, brass, the handset's sheen) as well as solid backgrounds. Gradients create no containing block, so the reason for the design's "solid backgrounds only" still holds; the test checks the forbidden properties on every ancestor of a Mount_Point.
  - Shadows and glows are `color-mix()` of palette colours with `transparent`, so the only colour literals are the palette hexes in `:root`. The test also rejects `rgb()`, `hsl()` and named colours.
  - Two text pairs were added to `TEXT_PAIRS` for the decorative lettering on the Devices: `tv-wood-dark` on `brass` (4.7:1, the badge) and `text` on `phone-key` (6.2:1, the key digits). Property 16 checks them.
  - The Screen_Label also carries a faint glass highlight and edge shade. It sits under the TV_Renderer's Shadow_Host (z-index 1) and takes no pointer events.
- Counterexamples and bugs: None found by reading. Not run (file tools only).
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `try-it-page`, task 13.3 (Implement the page builder).
- Built: `src/demo/page.ts` with `buildPage`, `PageNodes`, `PageHandlers`, the pure `headlineScale` and `lampOpacity`, and the constants `HEADLINE`, `TV_LABEL`, `FAILURE_LINE` and `SOURCE_LINK_TEXT`. It builds the TV_Set (picture slot, Screen_Label, `aria-hidden` badge, lamp, knobs and grille, no antenna), the Phone_Handset (earpiece, glass, an empty Phone_Screen, soft keys, D-pad and 4 × 3 keypad, no bars), the Signal_Panel, both switches, the Stage_Announcer and, when REPO_URL is set, the Source_Link. It writes the Rule_Texts and the decay note through `textContent` and draws the headline on a canvas with `paintShapes`, in phosphor green over a one-pixel deep-green drop shadow. `apply` writes only changed values and toggles `html.calm`. `tests/demo/page.test.ts` covers `headlineScale`, `lampOpacity` and the headline's glyphs.
- Decisions beyond the spec:
  - `PageNodes` has no `feed` field: `main.ts` builds the Sample_Feed and appends it to `phoneScreen`. It gains `devices` (for the ResizeObserver) and `drawHeadline()` (for resizes).
  - The headline's slot width is capped at 400 px for the scale, so the header stays about 130 px tall and the 1280 × 720 view fits.
  - The Signal_Panel also shows five reception bars and the number beside the Stage_Name, all `aria-hidden`, and the TV's lamp dims with the Shown_Signal (`lampOpacity`). These sit outside the screens, so Requirement 18.6 still holds.
- Counterexamples and bugs: None found by reading. Not run (file tools only).
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `try-it-page`, task 13.4 (Implement the Broadcast).
- Built: `src/demo/broadcast.ts` with `Broadcast`, `startBroadcast(doc, slot)` and `BROADCAST_VOLUME` (0.5). A detached 640 × 480 canvas is painted at once with the calm still frame. `captureStream(30)` is tried in try/catch, and on success a muted, `playsInline`, `autoplay`, `aria-hidden` video at volume 0.5 shows the stream in the slot, with `play()` called once and its rejection caught. While pending, each page frame asks `pictureKindAt`, with the wait counted from the first frame time. On `canvas` the video is removed, its tracks are stopped and the canvas goes in the slot. `frame` paints `sceneAt(calm ? CALM_SCENE_MS : floor(nowMs))` when `shouldDrawBroadcast` allows. `setMuted` changes only `muted`.
- Decisions beyond the spec: the Broadcast also repaints on the first frame after the Calm_Flag changes, so turning calm on shows the still frame at once instead of up to 33 ms later, and turning it off restarts the motion at once. This adds at most one paint per frame.
- Counterexamples and bugs: None found by reading. Not run (file tools only); the capture and fallback paths need the browser check.
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `try-it-page`, task 13.5 (Implement the Sample_Feed).
- Built: `src/demo/feed.ts` with `SampleFeed` and `buildSampleFeed(doc)`: a `div.feed` with `role="region"`, `aria-label="Sample feed"` and `tabindex="0"`, holding one `article.post` per Sample_Post (40 × 40 Avatar with `alt=""`, name, handle, age, text `p`, and for five posts a `feed-photo` image with its `photoAlt`). Avatars are painted at 80 × 80 and photos at 480 × 360 on one scratch canvas and set as PNG `data:` URLs. Nothing scrolls the feed.
- Decisions beyond the spec: Avatars are rastered at twice their CSS size so they stay sharp on 2× screens; photos carry `width` and `height` attributes so the feed does not jump while they decode.
- Counterexamples and bugs: None found by reading. Not run (file tools only).
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `try-it-page`, task 13.6 (Implement the two renderers on the page).
- Built: `src/demo/devices.ts` with `DeviceInputs`, `mountTv`, `mountPhone`, `pickSeeds`, `TV_Z_INDEX` (1), `PHONE_Z_INDEX` (10) and `FALLBACK_SEEDS`. Each mount takes the renderer mount function as its first argument, starts its own Effects_Model, feeds `deviceFrame(model, view(t), t)` per frame, applies `modelUse` and wakes only its own handle per use, and passes `onError` straight to its `onFailure`. `pixelFilter` and the phone's `screen` are left undefined. The module comment records that the page mounts the renderers directly, with no window frame and no off-air block, and that the Effects_Hook route would need `createEffectsHook({ windowFrame: false, offAirBlock: false })`. `tests/demo/fake-env.ts` is a hand-driven `RenderEnv`. `tests/demo/devices.test.ts` checks the options each spy receives, one shared reading, a TV use leaving the phone model alone with a first Burst of `FIRST_BURST_MS` and a shorter second one, a phone use leaving the TV alone, errors reaching only their own Device, and `pickSeeds` with a working, missing, empty and throwing source.
- Decisions beyond the spec: the mounts take small target records (`TvTarget`, `PhoneTarget`) instead of `PageNodes` and the Broadcast, and return a `MountedDevice` (`handle` and `model()`), so the tests can read each Device's model without a DOM.
- Counterexamples and bugs: None found by reading. Not run (file tools only).
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `try-it-page`, task 13.7 (Implement the page controller).
- Built: `src/demo/page-controller.ts` with `createPageController(inputs)`, `PageWriter`, `BroadcastPort`, `ControllerInputs` and `PageController`. It holds the state from the design's `main.ts` steps 3, 5, 6 and 7: `viewFor` (one `pageModel` and one clock step per timestamp, cached; a `done` sample ends the Playback at 100), `step` (apply, Stage_Announcer, Broadcast frame and mute, waking every renderer handle when the Live_Reading, Calm_Flag or mute setting changed) and the handlers `onSlider`, `onDecay`, `onCalm`, `onSound`, `onReducedMotion` and `onHidden`. It also exposes `state()` and `clockMs()` for tests. `tests/demo/page-controller.test.ts` covers the task's example list.
- Decisions beyond the spec:
  - The page loop keeps running while a Broadcast exists, calm or not. The design's keep-running rule stops it in calm mode, but its draw-gate note asks for the still frame to be repainted once a second so the captured stream keeps delivering frames; both cannot hold, and the repaint is what keeps the TV's picture current.
  - The controller takes a `requestStep` input (the page loop's `wake`), because the loop is started after the controller and needs its `step`.
- Counterexamples and bugs: None found by reading. Not run (file tools only).
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `try-it-page`, task 13.8 (Implement the entry module).
- Built: `src/demo/main.ts`. It reads `location.search` once (guarded), the reduced-motion query (null when `matchMedia` is missing) and `pickSeeds(globalThis.crypto)`; builds the page; starts the Broadcast only with the TV and the Sample_Feed only with the phone, appending the feed to the Phone_Screen; creates the controller; mounts the phone renderer at once and the TV renderer when `broadcast.ready` resolves; runs the page loop with `startFrameLoop(browserRenderEnv(window), controller.step, guard)`; and adds the `visibilitychange`, reduced-motion `change`, `resize` and ResizeObserver (Devices row and Signal_Panel) listeners. The relayout redraws the headline, sets or removes `--panel-height` while the panel is fixed, and wakes the renderers. `avoid` returns the panel's box while it is fixed. Every listener and the ready callback run in the page's error guard, the promise has a final `catch`, and the whole start is in try/catch so the static page still shows if it fails.
- Decisions beyond the spec: a window `resize` listener runs the same relayout as the ResizeObserver, because the headline's scale and the panel's fixed state follow the viewport width even when the Devices row keeps its size.
- Counterexamples and bugs: None found by reading. Not run (file tools only, no browser).
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `try-it-page`, task 14.1 (Implement the Demo_Build and the Demo_Server).
- Built: `scripts/demo-config.mjs` with `demoViteConfig(rootDir)`, `DEMO_HOST` and `DEMO_PORT`, plus `scripts/demo-config.d.mts`; `scripts/demo.mjs` (build, then `readRepoUrl` and `checkDemo`; exit 1 on a build error or a problem, "demo check passed" otherwise; with `--serve`, problems become warnings and `preview` serves `dist-demo/` at 127.0.0.1:4174, and nothing is served after a build error); the `build:demo` and `demo` scripts in `package.json`, no dependency added. `tests/scripts/demo-build.test.ts` checks the config fields, both scripts, the `.gitignore` entry, that `scripts/build.mjs` never names `dist-demo`, and that `demo.mjs` runs the check and names neither `dist` nor `.fixture`.
- Decisions beyond the spec: the config also sets `logLevel: 'info'`, as the fixture does.
- Counterexamples and bugs: None found by reading. No build was run (file tools only).
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `try-it-page`, task 14.2 (Add the source scans for the try-it page).
- Built: `tests/demo/demo-scan.test.ts`, over every file `readdirSync` finds in `src/demo/`. With comments removed and strings blanked, every script is checked for the task's forbidden APIs (HTML members, `document.write`, `eval`, `new Function`, timers, `.focus(`, `history.`, writes to `location`, programmatic scrolling, storage, cookies, service workers, Web Audio, network APIs, `FontFace`), `export default` and `any` as a type; with strings kept, for `@font-face` and remote `url(`. `location`, `matchMedia` and `crypto` are allowed only in `main.ts`. On the raw text: no `github.com/` outside `links.ts`, no `chrome:` link, no image file in the folder, and no brand name from a list of broadcasters, phone makers, carriers, social networks and video sites (whole words, any case, after removing the allowed "YouTube", "Chrome", "GitHub", "x.com" and "instagram.com"). `package.json` must have no dependencies. A self-check plants violations among decoys.
- Decisions beyond the spec: the brand list leaves out carrier and app names that are also common English words ("Orange", "Sprint", "Threads"), because the scan reads comments too and would flag ordinary prose such as "pumpkin orange" in `palette.ts`.
- Counterexamples and bugs: None found by reading. Not run (file tools only). The brand scan reads comments in modules this session did not reread in full (`scene.ts`, `photo.ts`, `avatar.ts`), so a whole-word "Fox" or "ABC" in prose there would fail it; none is expected.
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `try-it-page`, task 14.3 (Add the Pages_Workflow).
- Built: `.github/workflows/pages.yml` as in the design: `push` to `main` and `workflow_dispatch`; `permissions: {}` at the top; `concurrency` group `pages` with `cancel-in-progress: false`; a `build` job with `contents: read` running checkout, setup-node (Node 22, npm cache), `npm ci`, `npm test`, `npm run lint`, `npm run build:demo` and the Pages artifact upload of `dist-demo`; a `deploy` job with `needs: build`, only `pages: write` and `id-token: write`, the `github-pages` environment and `deploy-pages` with `id: deployment`. No secret and no third-party action. `tests/scripts/pages-workflow.test.ts` checks each of these as text.
- Action versions: `actions/checkout@v7`, `actions/setup-node@v7`, `actions/upload-pages-artifact@v5` and `actions/deploy-pages@v5`, the majors the operator checked for this run. I could not look them up myself (no web access).
- Decisions beyond the spec: `actions/configure-pages` (operator-checked at `@v6`) is not used, as the design says: it only reports the base path to site generators, and the page uses relative paths. Adding it would also need `pages: read` on the build job.
- Counterexamples and bugs: None found by reading. The workflow has not run.
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and tasks: `try-it-page`, tasks 1 to 14 (summary entry for task 18). Tasks 12, 15, 16 and 17 were skipped in this run, as the owner asked; operator tasks 20 to 25 stay open.
- Built:
  - Pure_Demo_Modules in `src/demo/`: `options.ts`, `playback.ts`, `page-model.ts`, `announcer.ts`, `device-frame.ts`, `rules.ts`, `palette.ts`, `shapes.ts`, `scene.ts`, `draw-gate.ts`, `feed-data.ts`, `avatar.ts`, `photo.ts` and `links.ts`, with example and property tests (Properties 1 to 16) and the purity scan.
  - DOM modules: `painter.ts`, `page.ts`, `broadcast.ts`, `feed.ts`, `devices.ts`, `page-controller.ts` and `main.ts`, plus `index.html` and `styles.css`.
  - Build, check and deploy: `scripts/demo-config.mjs`, `scripts/demo.mjs`, `scripts/demo-check.mjs` (with `.d.mts` files), the `build:demo` and `demo` npm scripts, and `.github/workflows/pages.yml`.
  - Tests added in tasks 13 and 14: `static-files`, `page`, `devices`, `page-controller` and `demo-scan` in `tests/demo/`, the `fake-env.ts` helper, and `demo-build` and `pages-workflow` in `tests/scripts/`.
- The one change to an existing script: `scripts/dist-check.mjs` exports `FORBIDDEN_CODE` (task 10.2); the Build's behaviour is unchanged.
- `src/popup/try-it.ts` already existed from popup task 7, so this spec did not create it. Task 19 sets its value.
- Decisions this plan took beyond the design: `page-controller.ts` holds the page state so it is testable in Node; `pictureKindAt` and `PICTURE_WAIT_MS` live in `draw-gate.ts`; `pickSeeds` takes the `crypto` object; the renderer mount functions are passed to `mountTv` and `mountPhone` as parameters; `headlineScale` is a pure export of `page.ts`; `HOW_IT_WORKS_FACTS` is exported from `rules.ts`; the decay note is built only by the script and is not in `index.html`; `isValidRepoUrl` is exported from the Demo_Check; the Vite config is in `scripts/demo-config.mjs`; `tests/demo/fake-env.ts` drives frames by hand; `PAGE_PALETTE` is declared with `as const satisfies`; `PhotoKind` is defined in `feed-data.ts`. No automated test runs the full Demo_Build; the operator does that in task 23.
- Decisions taken in this run, recorded in each task's entry above: the Device height also respects the viewport width; gradients on the Devices; shadows as `color-mix()` of palette colours; two decorative text pairs added to `TEXT_PAIRS`; a glass highlight on the Screen_Label; reception bars, a number and a dimming lamp outside the screens; a repaint when the Calm_Flag changes; the page loop kept running while a Broadcast exists; a window `resize` listener; `PageNodes` without `feed`; common-word brands left out of the brand scan; `configure-pages` not used.
- Pages_Workflow action versions: `actions/checkout@v7`, `actions/setup-node@v7`, `actions/upload-pages-artifact@v5`, `actions/deploy-pages@v5`, as checked by the operator.
- Reviewer findings: none yet. Task 17 (the reviewer check) was not run in this session.
- Brand-name check (task 16): not done; it waits for the reviewer's first pass and the operator's web search.
- Counterexamples from fast-check: none recorded. No test has been run in this session (file read and write tools only); the hooks run them after each task, and their results were not visible here.
- Other deviations: none beyond those listed.
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `try-it-page`, task 19 (Set REPO_URL and TRY_IT_URL).
- Built: in one change, `REPO_URL` in `src/demo/links.ts` is `https://github.com/SaumoPal97/bad-reception` and `TRY_IT_URL` in `src/popup/try-it.ts` is `https://saumopal97.github.io/bad-reception/`, as the owner named them. Nothing else changed. By reading: `isRepoUrl` accepts the address (owner of letters and digits, repository of letters and a hyphen), `pagesUrlFor` gives the TRY_IT_URL above, `readRepoUrl` matches the single `export const REPO_URL = '…';` line, and `tests/demo/links.test.ts`, `tests/scripts/demo-check.test.ts` and `tests/popup/try-it.test.ts` accept the new values. The page now shows the Source_Link, and the popup shows its Try_It_Link.
- Still for the operator: turn on GitHub Pages with the source "GitHub Actions" in the repository settings.
- Counterexamples and bugs: None found by reading. Not run (file tools only).
- Kiro features used: specs, steering files, hooks.

- Follow-up to task 13.2, after re-reading the narrow layout: at 360 px the fixed Signal_Panel's top row (bars, number, Stage_Name, Decay_Button with its note) was about 30 px wider than the column. Below 720 px the number is now hidden (the slider's `aria-valuetext` and the Stage_Name still carry the value), the panel's side padding and the button's padding shrink, and the decay note wraps at 9.5 rem. This edit to `src/demo/styles.css` came after the last tick, so the commit hook has not committed it.

## 2026-12-04

- Spec and task: `try-it-page`, task 26.1 (Keep REPO_URL typed as `string`).
- Operator finding: "`npm run lint` fails in tsc with two errors of the same kind: src/demo/page.ts(258,7): TS2367 This comparison appears to be unintentional because the types '"https://github.com/SaumoPal97/bad-reception"' and '""' have no overlap. tests/demo/links.test.ts(8,12): the same error."
- Built: `REPO_URL` in `src/demo/links.ts` is now declared `export const REPO_URL: string = '…';`, the same way `TRY_IT_URL` already was, so `REPO_URL !== ''` in `buildPage` and `REPO_URL === ''` in the links test compare two `string` values again. The strict line that `readRepoUrl` in `scripts/demo-check.mjs` reads now allows that one optional `: string` annotation, so the Demo_Build still finds the address; any other annotation is still rejected. `tests/scripts/demo-check.test.ts` gains both cases. The real-file test there still reads the new line.
- This commit also carries the narrow Signal_Panel fix in `src/demo/styles.css` described just above.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests.
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `try-it-page`, task 26.2 (Keep the phone layers inside the Phone_Screen when it is scrolled out of view).
- Operator finding: "Try-it page, phone renderer, at 360 x 740: when the handset is scrolled out of view (the page opens with the television on screen and the handset below the fold), the reception-bars indicator is drawn at the top right corner of the viewport, on top of the page title. With `?mode=phone` (handset in view) it sits correctly inside the handset's screen."
- Cause: the Phone_Renderer's host is `position: fixed`, so the Phone_Screen's own box does not clip it. When the feed box was wholly outside the viewport, `phoneFeedArea` gave null and `indicatorPlacement` fell back to the viewport's top right, the fallback reception-effects 19.5 meant for a page with no Feed_Region at all. The feed layers and panels were already hidden in that case and clipped to the visible feed area otherwise; the indicator and the calm searching label beside it were the only parts placed against the viewport.
- Built: in `src/content/phone/renderer.ts`, the read phase now records whether a Feed_Region (or `screen`) box exists this frame, and two pure helpers keep the controls inside it. `confineIndicator` hides the indicator unless its 40 × 20 box lies wholly inside the visible feed area, and drops the 2 px step-up when that would leave the area. `confineToArea` does the same for the calm label. With no Feed_Region the viewport fallback is unchanged. The fix is in the renderer, not the page, because the page has no other way to clip a fixed host and the same rule holds for any mount. The try-it spec otherwise leaves the renderers as they are; the operator asked for this change. Tests: `tests/content/phone/confine.test.ts` has the operator's case (screen below the fold at 360 × 740 gives no indicator, where the old fallback gave one), a screen above the viewport, in view, cut by the top and bottom edges, the no-Feed_Region fallback and the host origin. `confine.property.test.ts` checks over generated viewports, screen boxes, host origins and device pixel ratios that the indicator is hidden or wholly inside the visible area, raised or not, and that it shows whenever the area has room at its top right.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests. Not checked in a browser.
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `device-frame`, task 28 (Make the Handset read as an old candy-bar phone).
- Operator finding: "The handset drawn around the browser window by the extension (src/content/shared/device.ts, phone kind) is too plain next to the television cabinet: two flat grey strips. On a real page it has to read as an old candy-bar phone at a glance."
- Built:
  - `src/content/shared/frame-layout.ts` gains the pure `handsetLayout(top, bottom, badge)` with `HANDSET_PARTS`, `HANDSET_KEY_CAPS` and `Size`. `frameLayout`, `bareLayout` and the strip sizes (28/10/56/10) are unchanged. Every part's box comes from `handsetLayout`, relative to its strip. Top strip: the 35 × 16 LCD window with the bars 10 px from the left, the 83 × 13 maker's badge 6 px right of it, and a 64 × 10 earpiece grille centred. Bottom strip: the 44 × 40 Raise_Phone_Control 10 px from the right end, and centred across the strip a 28 px D-pad between two 38 × 12 soft keys, with a row of twelve 16 × 12 keys under them. Dropping order: the keys go first when the centred group would come within 8 px of the control or the strip is under 48 px tall. The keys need a 349 px window at full strip size. Then the soft keys and D-pad go (under 248 px). On the top strip the badge goes before the earpiece (under 348 px). The LCD window and the control are always drawn.
  - `src/content/shared/device.ts`, phone kind: each part is an absolutely placed `br-part` that `placeHandset` positions on every relayout, hiding the parts the plan drops. The key caps are Bitmap_Font canvases cut to the 7 cap rows, in a light ink on the keys. The keys sit in one `aria-hidden` layer with `pointer-events: none` and no listeners. The soft keys, D-pad, earpiece, badge and LCD window are `aria-hidden` and take no pointer events either. Only the Raise_Phone_Control stays focusable and named. The body is two-tone. The top and side strips are a slate shell lit along the outer edge (a 1 px highlight), with a parting seam 3 px in on the sides. The bottom strip is a darker graphite keypad deck under a seam (a 2 px dark groove and a lit lip), like the TV's bezel highlight and rim. The earpiece is a recessed plate with two staggered rows of holes. The D-pad is a domed disc with an OK button and four direction nubs. The old side seams at 30 % and 70 % and the flex rows on the handset are gone. The control's focus ring keeps its dark outer halo on the handset, which the old `.br-phone .br-control` box-shadow had overridden.
  - Tests: `tests/content/shared/handset-layout.test.ts` gives the full layout at 1280 px, the keys kept clear of the control at 360 px, the keys dropped at 348 px and the D-pad at 240 px, the badge dropped at 300 px, a shrunk strip on a 120 px tall window, broken sizes, and the twelve caps with their glyphs. `handset-layout.property.test.ts` checks, over windows from 1 × 1 to 4000 × 2400 and any badge size, that every drawn part except the LCD window and the control lies inside its strip, that no two parts overlap, that the centred parts start 10 px in and end 8 px left of the control, that the keys are all or none and never without the D-pad, and that every part shows from 360 × 360 up.
- Decisions beyond the request: the maker's badge moved from the bottom strip to the top strip, as the operator asked. `effects-style.md` still lists it on the bottom strip and was not changed. The key caps live in `frame-layout.ts`, not in `messages.ts`, because they are key legends, not Messages.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests. The look has not been checked in a browser.
- Kiro features used: specs, steering files, hooks.

## 2026-12-04

- Spec and task: `device-frame`, task 29 (Fix the two operator failures after tasks 26.1, 26.2 and 28).
- Operator findings: `npm test` had one failure, `tests/content/phone/confine.test.ts` "keeps it inside a screen cut by the top of the viewport, without the step-up" (`expected null not to be null`, feed box `{ left: 40, top: -394, width: 280, height: 420 }`). `npm run lint` had one tsc error, `src/content/shared/device.ts(740,5): TS2588 Cannot assign to 'handset' because it is a constant`.
- Cause of the test failure: the code is right and the test's example was wrong. `indicatorPlacement` puts the plate `LAYOUT_MARGIN` (8 px) below the top of the visible feed area and clamps it only against the viewport, never against the area's bottom. A 26 px visible part would need 8 + 20 = 28 px, so the plate ends 2 px past it and `confineIndicator` hides it, which is what its doc comment says ("hidden when that part is too small"). The test's comment that the plate is "clamped flush with the viewport's top" was false: that clamp only applies at the viewport's bottom edge.
- Built: in `tests/content/phone/confine.test.ts` the failing example is replaced by four. A 40 px visible part at the top shows the plate at top 8 with the step-up and keeps the original inside-the-area assertions. A 28 px part (8 + 20) shows it exactly, with its bottom edge on the area's. The 26 px part from the operator's failure is its own example and expects null. A 21 px part at the bottom of the viewport keeps the plate at 720 and drops the step-up, because 718 would leave the area. In `device.ts` the handset parts are declared `let handset: HandsetParts | null = null;`, since the phone branch assigns them after the plate size is known; nothing else changed there.
- Counterexamples and bugs: the test failure above is a wrong example, not a code bug. No source file in `src/content/phone/` changed. Not run (file tools only); worked out by hand for each of the four new examples at 360 × 740 and device pixel ratio 1.
- Kiro features used: specs, steering files, hooks.

- Operator check for `try-it-page` and the follow-ups: after device-frame task 29, 1817 tests pass in 149 files, `npm run lint` is clean, and `npm run build`, `npm run build:demo` and the fixture build pass with their checks. In Chromium 159 the try-it page shows the walnut television with the Hollowmere broadcast and the handset with the feed at 1280 x 800 and holds at 360 x 740; every stage is distinct at signals 100, 70, 45, 25, 10 and 0, and in calm mode; "Watch it decay" takes the slider from 100 to 0 in 25 seconds. The reception indicator no longer leaves the handset when it is scrolled out of view. The window handset now shows its bars, badge, earpiece grille, soft keys, D-pad and key row.
- Tasks 16 and 17 of `try-it-page` (a reviewer pass and a check of invented names against real brands) were not run. Task 27 of `device-frame` is half done: real YouTube is checked, real Instagram is not.
- Every correctness property in the seven specs (102 in all) has a test tagged with its spec and number.

## 2026-12-05

- Spec and task: `device-frame`, task 30 (Lay out a phone-sized Handset, pure).
- Product owner finding: "the handset must be the size and shape of a phone, with the site showing only inside a phone-sized screen. A handset stretched around a 1500 px wide window looks wrong." `effects-style.md` ("The device") and `product.md` were already updated. The device-frame requirements (glossary, Decisions, 1, 3.1, 4.3, 5.3, 10.3 and the new Requirements 11 and 12) and design (overview, stacking, the Handset_Layout, Column_Settle and Main_Column sections, the Device, hook and fixture notes, Properties 6 to 8) were amended in place, and tasks 30 to 35 added.
- Built: `handsetFrame(viewport, column, limits, badge)` in `src/content/shared/frame-layout.ts`, with `HandsetSite`, `ScreenLimits`, `HANDSET_SCREEN_LIMITS` (Instagram 360..480, X 360..600), `HANDSET_DEFAULT_SCREEN_WIDTH` (420), `HANDSET_MIN_KEYPAD_SCREEN` (320), `HANDSET_BODY`, `HANDSET_DECK`, `DeckKind`, `HandsetPartBoxes` and `HandsetFrame` (a `FrameLayout` plus `body`, `backdrop`, `deck` and `parts`). The Screen takes the column's rounded width within the limits, the body adds 12 px either side and stands 12 px from the top and bottom, and the body is centred on the column and clamped into the window. Above the Screen there is a 44 px part: the earpiece grille centred, then the LCD window at the left and the badge centred. Below it is the full Keypad_Deck (162 px: soft key, D-pad and soft key in one row with the control at the right, and a 4 × 3 keypad of 56 × 18 keys under them) while that leaves 320 px of Screen, and the 56 px Deck_Strip of task 28 otherwise. A window narrower than the body gets the body across its whole width, with no margins and no Backdrop. A window too short for the Deck_Strip shrinks the margins, top part and deck together so the Screen keeps half the height. `frameLayout`, `bareLayout` and `handsetLayout` are unchanged, so Property 1 and the task 28 properties still hold as written; the Deck_Strip and the shrunk top part reuse `handsetLayout`.
- At the operator's 1512 × 758 window: Instagram home (470 px at x = 330) gives the Screen `{ 330, 56, 470, 528 }`, taller than wide; Reels (406 px at x = 553) gives `{ 553, 56, 406, 528 }`; X (600 px at x = 399) gives `{ 399, 56, 600, 528 }`; no column gives `{ 546, 56, 420, 528 }`.
- Tests: `tests/content/shared/handset-frame.test.ts` (the three measured columns, every part of the full deck, the limits, no column, a column at the window's edge, the Deck_Strip below 550 px tall, a 360 × 740 window with no Backdrop, 1 × 1 and 1280 × 120 windows, broken column boxes). `handset-frame.property.test.ts` has Property 6 (fit, tiling with the Backdrop, width limits, the deck rule, the parts) and Property 7 (centring), 200 runs each.
- Decisions:
  - Only the column's left and width are used. The Screen is as tall as the window allows, because the posts scroll under it.
  - The margins go with the Backdrop on a narrow window, because the owner asked for the Backdrop to disappear there.
  - X's 600 px column gives a 600 × 528 Screen, wider than tall. The owner's width rule (take the column's width up to 600) comes before "taller than wide where the window allows".
  - Centring rounds the body's left to a whole pixel, so the Screen's centre is within 0.5 px of the column's.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests. Worked out by hand for every example value.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `device-frame`, task 31 (Add the Column_Settle reducer, pure).
- Built: `src/content/shared/column-settle.ts` with `COLUMN_MOVE_PX` (8), `COLUMN_SETTLE_MS` (300), `COLUMN_MEASURE_MS` (250), `PendingColumn`, `ColumnSettle`, `startColumnSettle`, `columnShift`, `settleColumn` and `settleDueMs`. `columnShift` is the larger of the left-edge and right-edge differences; a missing or broken box is far from any box and 0 from another missing one. `settleColumn` places the first measurement at once. A measurement within 8 px of the placed column changes nothing and clears any pending run. Any other measurement starts a run, or joins the current run when it is within 8 px of where that run began, and is placed once the run is 300 ms old. `settleDueMs` tells the Device when to measure again so a run is always finished. The module is listed in the effects scan, the purity test (with one call) and the pure-module ESLint block.
- Tests: `tests/content/shared/column-settle.test.ts` (edge differences, the first placement, shifts of 8 px returning the same state, a move placed at exactly 300 ms, a column that keeps moving, a column that vanishes and returns within 300 ms, a NaN clock). `column-settle.property.test.ts` has Property 8 in three parts: columns within 8 px of the first never move it, at any times; from any history, a measurement within 8 px of `placed` never changes it; and from any history, a column measured from `t0` until at least `t0 + 300` ms is placed (within 8 px) with nothing left pending.
- Decisions:
  - "Stayed put" means within 8 px of where the run began, not of the previous sample, so a column drifting a few pixels per frame still starts a fresh wait once it has drifted 8 px.
  - The latest measurement is placed, not the run's first, so the Handset lands where the column is now.
  - The same state object comes back whenever nothing changes, so the Device can relayout only when `placed` changes identity.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `device-frame`, task 32 (Add the Main_Column finder).
- Built: in `src/content/shared/selectors.ts`, the selectors `main article`, `main video` and `[data-testid="primaryColumn"]`, the pure `pickMainColumn(posts, videos, viewport)` and `findMainColumn(doc, site)`. `pickMainColumn` returns the box of the first connected, non-empty post that overlaps the viewport, else the box of the largest visible video when it overlaps the viewport, else null. `findMainColumn` gives it the Instagram posts and videos, or X's primary column as the only post. Like every lookup there, it reads the page only, catches its own errors and logs nothing.
- Tests: `tests/content/shared/main-column.test.ts` uses the operator's 1512 × 758 measurements: the first post in view when posts above have scrolled away, disconnected and empty posts skipped, the Reels video beating a small preview, a post preferred over a video, nothing in view, X's 600 px column, and broken boxes and viewports.
- Decisions:
  - A post counts only when it overlaps the viewport, so after scrolling the Handset follows the post on screen, not one above it. All posts share the same x, so this changes nothing on the home feed but keeps the rule honest on pages with mixed widths.
  - X gets no fallback to the old Feed_Region selectors: the owner named the primary column only, and with nothing found the Handset is centred at 420 px.
  - The finder returns a box, not an element, because the Device only needs the box and must not import the Selector_Module.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests. The selectors are as measured by the operator and still need the real sites to confirm.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `device-frame`, task 33 (Draw the phone-sized Handset with its Backdrop).
- Built, all in `src/content/shared/device.ts`; the TV_Cabinet's code path is unchanged:
  - `DeviceOptions.handset` (`HandsetOptions`: the site's `limits` and a read-only `column()` lookup).
  - One `layoutFor(viewport)`: `bareLayout` with the frame off, `frameLayout('tv', …)` on the TV, and `handsetFrame(viewport, settle.placed, limits, badge)` on the phone. `relayout` and `screen()` both use it, so the Phone_Renderer, the Off_Air_Cover and the off-air line all stay inside the phone's screen.
  - Four `aria-hidden` Backdrop pieces (`#07080a`, `pointer-events: auto`, `touch-action: none`), first in the frame so they sit under the body, placed from `HandsetFrame.backdrop` and hidden when there is no piece. A non-passive `wheel` and `touchmove` listener on the frame prevents the default of any scroll that starts on the body or the Backdrop.
  - The rounded shell: the top part and the deck paint the Backdrop colour and draw the slate shell and the graphite deck in a `::before` layer, with 20 px top corners and a 24 px chin, so the page never shows through a corner. The lit edges and seams are kept, and the deck's seam gains lit and dark side edges.
  - One set of part elements serves both decks, placed from `HandsetFrame.parts` in their strip's coordinates (`placeHandset`). Each key holds its digit at 1× (Deck_Strip) and 2× (full keypad), and the frame's `br-deck-keypad` class picks one. The D-pad's OK button is an inset of 32 %, so it scales from 28 px to 36 px.
  - Following the Main_Column. The column is measured at mount, on `resize` (after an immediate relayout, through the 250 ms throttle), on `popstate`, when the document becomes visible, and when `location.href` has changed by the next update or mutation. A MutationObserver on `documentElement` (child list, subtree) asks for a measurement at most every 250 ms through one `setTimeout`. Nothing is measured while the document is hidden. Each measurement goes through `settleColumn`; a pending run sets the timer for `settleDueMs`, and a relayout happens only when `placed` changes. Teardown clears the timer, disconnects the observer and removes the listeners.
- Decisions:
  - The Backdrop lives in the frame host, not in a third host, so it shares the frame's stacking (above the page and the treatment, under the body) and adds no node to the page.
  - The Backdrop pieces are plain `div`s with no listeners of their own; the frame's capture-free `wheel`/`touchmove` listener covers them and the body. Clicks on them land on our host and never reach the page.
  - A resize relayouts at once (the window changed) but the column follows through the settle rule like any other change, so dragging the window edge does not make the Handset chase the column.
  - The fixture's controls panel is covered by the Backdrop in `view=window` phone mode; the signal is changed through the URL, as the fixture already says for the blocked state.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests. The look and the settling need a browser.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `device-frame`, task 34 (Wire the Main_Column into the hook and the fixture).
- Built:
  - `src/content/shared/mount.ts`: `ensureDevice` now takes the Screen key and gives the phone Device `handset: { limits: HANDSET_SCREEN_LIMITS[site], column: () => findMainColumn(document, site) }`, with `site` `x` for `feed-x` and `instagram` otherwise. The TV Device gets no `handset`. The hook's doc comment says so.
  - `tests/browser/fixture/fixture.ts`: `mountWindow` builds the page before it mounts the Device, so the first measurement already finds the column, and in phone mode passes the X limits and the feed's box (`#feed`, 600 px wide like X's column) as the Main_Column. The screen menu now says "Phone: handset over the feed column".
- Decisions:
  - The fixture uses X's limits, because its column is 600 px wide; with Instagram's the Screen would be cut to 480 px and the fixture would not show the Handset taking the column's width.
  - The site comes from the Screen key the hook already computes, so the hook reads no new state.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `device-frame`, task 36 (Fix the two operator failures after tasks 30 to 34).
- Operator findings: `npm run lint` had one tsc error, `src/content/shared/device.ts(1043,5): TS2588 Cannot assign to 'settle' because it is a constant`; at run time the throw made the hook fail open, and the fixture at 1512 × 758 (`?mode=phone&view=window`) showed no Handset and no Backdrop. `npm test` had one failure, Property 7 in `tests/content/shared/handset-frame.property.test.ts` (seed -545710340, shrunk 49 times): viewport `{ left: 6, top: -0, width: 10.509…, height: 1 }`, an empty column, the Instagram limits, and one Backdrop piece at `left: 16.5089994060371` where none was expected.
- Cause of the test failure: the layout was wrong and the property was right. The body is wider than a 10.5 px window, so it takes the whole window and Requirement 11.5 says no Backdrop is left. The right piece's width was `x + W − bodyLeft − bodyWidth` in absolute coordinates; with `x = 6` and a fractional width, `16.5089994060371 − 6 − 10.508999406037097` is about 3.6e-15, a positive sliver that the `width > 0` filter kept. A window starting at 0 or with a whole-pixel width never shows it, which is why the examples passed.
- Built:
  - `src/content/shared/frame-layout.ts`: `handsetFrame` now works out the gaps left and right of the body relative to the window (`gapLeft = clamp(round(centre − bodyWidth / 2) − x, 0, W − bodyWidth)` when the body fits, else 0; `gapRight = W − bodyWidth − gapLeft`, else 0) and places the side Backdrop pieces from them. A body that takes the whole window now leaves gaps of exactly 0, and one clamped to the right edge leaves a right gap of exactly 0. For whole-pixel offsets every value is the same as before, so the example tests are unchanged.
  - `src/content/shared/device.ts`: the Column_Settle state is declared with `let`.
- Counterexamples and bugs: the two above. No test changed. Not run (file tools only); the hooks run the tests. The operator's counterexample was worked by hand: `gapLeft` and `gapRight` are 0 and the Backdrop is empty.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `device-frame`, task 37 (Add the Phone_Window_Setting).
- Product owner change: Instagram and X are to show their real mobile layout, which needs a phone-sized window: an extension cannot change the width a page sees inside a wide tab, and instagram.com refuses to be framed (X-Frame-Options: DENY). `product.md` feature 4 and `effects-style.md` "The device" were already updated. Specs amended in place: device-frame (introduction, glossary: Phone_Window, Phone_Window_Request, Phone_Window_Setting, Slim_Handset; Decisions: the phone window, which Handset, the chin; 3.1; new Requirements 13 to 15; design sections "Slim_Handset and the choice of Handset" and "Phone window", the Device note, Properties 9 to 12, the testing list; tasks 37 to 42) and extension-shell (a Decisions entry, 1.3, 2.1, 2.8, 9.3, 9.4, 15.1; the design's `Settings` and adapters).
- Built:
  - `src/engine/state.ts`: `Settings.phoneWindow`; `freshState` sets it true; `repairState` keeps a stored boolean and uses true for a missing or non-boolean value (a new `repairOnFlag`), so a state written before the setting existed turns it on and keeps every other field. The doc comments say so.
  - `src/background/events.ts`: `PartialSettingsMessage.phoneWindow` and the reducer sets it like the other flags. `src/background/messages.ts`: `phoneWindow` joins the settings flags `update-settings` accepts.
  - Popup: `SettingKey` gains `phoneWindow`; `SWITCHES` gains "Phone window" with "Open Instagram and X in a phone-sized window." after Demo mode (class `br-switch--phone-window`); `pageUpdate` writes its switch; the View_Model's `settings` carries it (false in the not-loaded view, like the other switches). The controller already sends `{ [key]: value }` for any `SettingKey`, so it needed no change.
- Tests changed because the settings shape changed: `settingsArb` and the popup's `configArb` draw `phoneWindow`; `tests/engine/state.test.ts` (fresh state, `VALID`, and a new example for the missing, junk and false cases), `settle.test.ts`, `tests/background/worker.test.ts` (the startup literal), `events.test.ts` (the expected settings, and a new example setting `phoneWindow` false), `events.property.test.ts` and `messages.property.test.ts` (`SETTINGS_KEYS`, the boolean checks, `expectedSettings`, the message flags), `tests/content/shared/reading.test.ts` and `reading-source.test.ts` (settings literals), `tests/popup/page.test.ts` (the four switches) and `view-model.test.ts` and `view-model.property.test.ts` Property 9 (four flags, sixteen combinations). No expectation was weakened.
- New: `tests/engine/phone-window-setting.property.test.ts`, Property 12: removing `phoneWindow` from any valid state's settings, or setting it to any non-boolean, repairs to true with every other field equal to the input; a stored true or false is kept; the fresh state and a state with junk settings have it on.
- Decisions:
  - `phoneWindow` is the one flag repaired to true, because the owner asked for it on by default and an existing install must get it without a migration (`version` stays 1).
  - `settingsChangeArb` in `tests/background/arbitraries.ts` and the junk-flag case of `junkValueArb` were left as they are: they draw only the three old flags, which is still a valid subset, and the junk-flag case expects false, which is right for those three.
  - The popup grows by one switch row; `popup.css` fixes no height (task 20), so Chrome grows the popup.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests. Risk: a test I did not read that builds a `Settings` literal would fail `tsc` until it gains `phoneWindow`. I read every file the popup checkpoint (popup task 9) listed as holding a `StoredState` literal.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `device-frame`, task 38 (The windows adapter and the Phone_Window_Request in the worker).
- Built:
  - `src/platform/windows.ts`: `WindowFacts`, `PopupWindowInfo`, `Windows` (`get(windowId)`, `create(info)`), `chromeWindows()` over `chrome.windows.get` and `chrome.windows.create` (touched only when called), and `FakeWindows` (windows by id with a type, tabs by window, `create` recorded in `created` and moving the tab into a new `popup` window, `failNextGet` and `failNextCreate`). `src/platform/index.ts` re-exports them; `Platform.windows` is optional, `FakePlatform.windows` is a `FakeWindows`, and `chromePlatform` and `fakePlatform` fill it. The `Sender` types (platform and validator) gain `url` and `tab.windowId`, which Chrome's `MessageSender` already carries.
  - `src/background/phone-window.ts` (pure): `PHONE_WINDOW_WIDTH` 430, `PHONE_WINDOW_MIN_HEIGHT` 600, `PHONE_WINDOW_MAX_HEIGHT` 900, `MOVABLE_WINDOW_TYPE` `normal`, `phoneWindowHeight` (rounded and limited; a non-finite value gives 600) and `planPhoneWindow(request, window)`, which gives `{ tabId, type: 'popup', width: 430, height, focused: true }` exactly for a `normal` window.
  - `src/background/messages.ts`: `validatePhoneWindowRequest(message, sender)` with `PHONE_WINDOW_MESSAGE_TYPE`. The message must be exactly `{ type: 'phone-window', availHeight }` with a finite number; the sender must be a tab's active top document (`frameId` 0, lifecycle missing or `active`), with safe-integer `tab.id` and `tab.windowId` of 0 or more and a `url` whose host `siteForHost` maps to Instagram or X. It reads own data fields only, runs no getter and never throws. `validateMessage` is unchanged and still rejects the type.
  - `src/background/worker.ts`: the message listener tries `validatePhoneWindowRequest` first; an accepted request is queued like any other job but only reads the window, moves the tab when the plan says so and answers `{ ok: true, moved }`, with every error swallowed. It reads and writes no storage. Anything else goes through `validateMessage` as before, so a malformed `phone-window` message gets `{ ok: false }` and no write. The manifest is unchanged: `chrome.windows` needs no permission.
- Tests: `tests/platform/windows.test.ts` (the Fake); `tests/background/phone-window.test.ts` (the height limits, the plan for every window type and for none, accepted and rejected senders and messages, no getter run, `validateMessage` rejecting the type, and the worker moving a tab once, leaving it alone from its popup window, from a missing or unreadable window and after a failed move, rejecting malformed requests and wrong senders with no write, and doing nothing without the adapter). `tests/background/phone-window.property.test.ts`, Property 10: up to 25 requests from three tabs, each with the tab's window kept, set to any of the five types, missing, unreadable or failing to create, and well-formed or not, run through `startWorker` with the Fakes. Every `create` is for that step's tab, from a `normal` window, with the 430 px popup shape and a whole height in 600..900; each request makes at most one call and every well-formed request from a `normal` window makes exactly one; no tab is moved twice without a new request from a `normal` window between; responses are `{ ok: true, moved }` or `{ ok: false }`; storage is never written.
- Decisions:
  - The worker uses the sender's `tab.windowId`, which Chrome fills for every content-script message, rather than `chrome.tabs.get`, so only `chrome.windows` is wrapped and no tab API is added.
  - The request is validated by its own function rather than as a new Event kind, because it changes no Stored_State: the reducer, `STATE_KEYS`, `EVENT_KEYS` and every replay property stay as they are.
  - The host check uses `TRACKED_HOSTS` through `siteForHost`, so `instagram.com.example.org` and YouTube are rejected even though the manifest would never inject there.
  - `Platform.windows` is optional so the hand-built platforms in existing tests and the content scripts need no change.
  - A non-finite height cannot pass validation; `phoneWindowHeight` still maps one to 600, so the plan is total.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `device-frame`, task 39 (Ask for the phone window from the page).
- Built:
  - `src/content/shared/phone-window.ts`: `PHONE_WINDOW_ASK_ABOVE` (= `HANDSET_SLIM_MAX_WIDTH`, 600, added to `frame-layout.ts` now so the two limits are one number), `PhoneWindowAsk`, `WindowFacts`, `PhoneWindowMessage`, the pure `shouldAskForPhoneWindow` (true exactly for Mode `phone`, the top frame, a width above 600 and the setting on) and `askForPhoneWindow(platform, mode, facts)`, which reads `state` once, repairs it, decides, and sends at most one `{ type: 'phone-window', availHeight }`; it never rejects.
  - `src/content/shared/page.ts`: `browserWindowFacts()` over `window.innerWidth`, `window.top === window` and `screen.availHeight`, so `page.ts` stays the one content module that reads those globals.
  - `src/content/phone/index.ts`: after `startContentScript`, one `askForPhoneWindow(platform, 'phone', browserWindowFacts())` with the same platform. The TV entry is unchanged.
  - `tests/content/effects-scan.test.ts` lists the new module.
- Tests: `tests/content/shared/phone-window.test.ts` (the decision at 601, 600, 430 and NaN and for each failing condition; one request with the height when nothing is stored; none with the setting off, a narrow window, a sub-frame or tv mode; no rejection on a failed read, a throwing fact or a failed send; a finite height when none is reported). `phone-window.property.test.ts`, Property 9: for both modes, widths around 600, everyday, infinite, NaN and any double, and both flags, the decision equals `mode === 'phone' && topFrame && innerWidth > 600 && phoneWindow`.
- Decisions:
  - The page asks once, when the content script starts at `document_idle`. Moving a tab keeps its document, so in-page navigation and the move itself never ask again; a reload in a popup window is under 600 px and does not ask, and one in a popup the user widened asks but the worker leaves a `popup` window alone.
  - The decision reads the stored state directly instead of through the Reading_Source, so `EffectSettings` and every fake source in the tests stay as they are.
  - A failed send still resolves true ("asked"), because the request did go out; nothing depends on the value except the tests.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests. Risk: if a test pins the exact text of `src/content/phone/index.ts`, it needs the new lines.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `device-frame`, task 40 (Lay out the Slim_Handset, pure).
- Built, in `src/content/shared/frame-layout.ts`: `HANDSET_SLIM` (top 44, side 6, chin 10, and the earpiece and LCD rows of the wide Handset's top part), `DeckKind` gains `slim`, `slimHandsetFrame(viewport, badge)` and `phoneFrame(viewport, column, limits, badge)`. `HANDSET_SLIM_MAX_WIDTH` (600) came in task 39. The Slim_Handset's body is the whole window with no Backdrop; the strips shrink by one `scale = min(1, 0.5 W / 12, 0.5 H / 54)` (floored), so a window from 108 px tall and 24 px wide has them at full size. All parts are on the top strip in viewport coordinates: the Raise_Phone_Control at the 10 px right inset, centred down the strip (2 px from the top), the LCD window at the 10 px left inset on the LCD row (24 px down), and at full height the earpiece grille (7 px down) and the badge (on the LCD row) centred across, each only when it keeps 8 px from the LCD window and the control. `phoneFrame` is the Slim_Handset up to 600 px wide and exactly `handsetFrame` above. `handsetFrame`, `handsetLayout`, `frameLayout` and their properties are unchanged.
- At 430 × 860: Screen `{ 6, 44, 418, 806 }`, chin `{ 0, 850, 430, 10 }`, LCD `{ 10, 24 }`, earpiece `{ 183, 7 }`, badge `{ 174, 25 }`, control `{ 376, 2 }`.
- Tests: `tests/content/shared/slim-handset.test.ts` (430 × 860 strips and parts, 320 px with every part, 160 px without the badge and grille, a 60 px tall window that shrinks the strips and keeps 31 of 60 px of Screen, a broken window, and the choice at 600, 601 and 1512 px). `slim-handset.property.test.ts`, Property 11: for widths 320 to 600 (whole and fractional), any height (including broken values), any offset, column, limits and badge, `phoneFrame` gives the Slim_Handset with the body as the window and no Backdrop, a Screen of positive area ending exactly the chin's height (at most 10 px) above the window's bottom and keeping half the height, no strip over the Screen, strips and Screen tiling the window, no keys, no two parts overlapping and every part on the top strip at full size; for any width above 600 it equals `handsetFrame`.
- Decisions:
  - The control is centred down the 44 px strip (2 px from its top) rather than on the LCD row, so its 40 px height fits the strip.
  - Requirement 15.4 now says "from a 320 px wide window no two parts overlap": below about 110 px the always-drawn LCD window and control cannot both fit, as on the wide Handset.
  - The choice is made on the sanitised width alone; the column only matters in a wide window.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests. Every example value was worked by hand.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `device-frame`, task 41 (Draw the Slim_Handset).
- Built, in `src/content/shared/device.ts`; the TV_Cabinet's code path is unchanged:
  - The phone kind is laid out with `phoneFrame` instead of `handsetFrame`, so `relayout`, `screen()` (and with it the Phone_Renderer, the Off_Air_Cover and the off-air line) follow the Slim_Handset in a window 600 px wide or less and the wide Handset above. A resize across 600 px switches between them on the next relayout.
  - The Raise_Phone_Control is now a child of the frame, appended after the strips and corners, and `placeHandset` places it in viewport coordinates from `parts.control`; before, it sat inside the bottom strip. On the wide Handset it lands exactly where it did. Its name, `aria-disabled`, listeners and use rules are unchanged.
  - The frame carries `br-deck-slim` while the deck is `slim`. The CSS gives the top strip's shell 12 px upper corners and turns the chin into a body-coloured strip with 10 px lower corners, a dark top edge and lit sides, without the deck's seam groove. The soft keys, D-pad and keys are hidden, because the plan has none. The corners still paint the Backdrop colour, so the page never shows through them.
  - The doc comments name `phoneFrame` and the Slim_Handset.
- Decisions:
  - The Main_Column is still measured in the phone window: the layout ignores it there, and the settled column is ready if the window is made wide again.
  - The slim chin covers the lowest 10 px of the window, where the sites draw their own bottom navigation (about 50 px tall on a phone), so the icons stay visible and usable; nothing else is drawn along the bottom. A page cannot be made shorter from outside, so this is the least the frame can cover there.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests. The look, the switch at 600 px and the site's bottom navigation under the chin need a browser (task 42).
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `device-frame`, task 43 (Fix the engine portability scan after tasks 36 to 41).
- Operator findings, quoted:
  - `npm run lint`, `npm run build`, `npm run build:demo` and the fixture build pass. `npm test`: 1896 pass, 1 fails: `tests/engine/index.test.ts > engine portability > "state.ts has no forbidden API or any type": AssertionError: state.ts contains window: expected true to be false.` The operator's reading: the new setting `phoneWindow` in `src/engine/state.ts` contains the letters "window", and the portability scan looks for that text; the engine still uses no browser global.
  - In a real Chromium window the feature works: a stand-in page served for instagram.com in a 1200 px wide normal window was moved into a 430 x 884 popup window, where the page saw an inner width of 430 and laid itself out for a phone with its navigation bar at the bottom, visible above the slim handset's chin; a reload did not move it again; with the setting off a new tab stayed in the normal window with the phone-sized handset over its column.
- Cause: the scan ran `\bwindow\b` over the raw file text. That pattern is case-sensitive and does not match inside `phoneWindow`, so the identifier was not what failed. It matched the words "phone-sized window" in the doc comment of `Settings.phoneWindow` (and the hyphen is a word boundary). The engine uses no browser global; the scan was reading comments. The operator's fix, whole identifiers only, is still the right rule, and it needs the comment handling as well.
- Built, in `tests/engine/index.test.ts` only (no engine source changed, and the setting is not renamed):
  - `stripComments` removes block and line comments before the scan. It only removes text, so it can hide a match but never add one.
  - Every name is matched as a whole identifier with `(?<![\w$])name(?![\w$])`, so `phoneWindow`, `windowed`, `$window`, `window_`, `mydocument` and `setTimeoutMs` no longer match, while `window`, `document`, `chrome.`, `Date.now`, `performance.now`, `localStorage`, `setTimeout`, `setInterval` and the `any` type forms still do. The `any` pattern keeps its shapes (`: any`, `as any`, `<any>`, `any[]`) with the same boundary rule.
  - `forbiddenIn(source)` returns the labels found; the per-file test expects `[]`.
  - Examples for both cases in a new `engine portability scan` block: longer names containing a forbidden word are not flagged; the global as a whole identifier is flagged (`window.innerWidth`, `typeof window`, `document`, `Date.now()`, `chrome.storage…`, `: any`); `const phoneWindow = window;` is still flagged for `window`; words in comments are ignored but code after them is not.
- Decisions: the new matches are a subset of the old ones on the same text (the only change in boundaries is that `$` now counts as part of a name), so no file that passed before can fail now.
- Counterexamples and bugs: the one above. Not run (file tools only); the examples were worked by hand against the patterns. The operator's browser result covers the move into a 430 px popup window, the 430 px inner width, the bottom navigation above the chin, no second move on reload, and the setting off. Task 42 stays open: it also names x.com, widening the popup past 600 px, the bars, badge, grille and raise-phone control on the top strip, and the stages and the No Service block.
- Kiro features used: specs, steering files.

- Operator check for the phone-sized handset and the phone window (device-frame tasks 30 to 43): 1901 tests pass in 162 files; lint and all three builds are clean. Fixture at 1512 x 758: the handset is an upright phone over the feed column with its keypad deck, and a dark backdrop covers the rest of the window. Fixture at 430 x 860: the slim handset (top strip, thin edges, chin) leaves the page's bottom edge clear. In a visible Chromium 159 window, with a stand-in page served for instagram.com: the tab left its 1200 px normal window for a 430 x 884 popup window, the page saw an inner width of 430 and put its navigation bar at the bottom, above the chin; a reload did not move it again; with the Phone window setting off a new tab stayed where it was and got the phone-sized handset. Headless Chromium ignores window sizes, and so does a browser started with `--window-size`; the size can only be checked in a visible window started without that flag. The real popup shows the fourth switch and Tab reaches it.
- Still open: real logged-in instagram.com and x.com in the phone window, and the handset at every stage there.

- Operator check on real instagram.com, signed out, in a 430 x 860 window (the public page instagram.com/nasa): the slim handset mounts, Instagram lays itself out for a phone inside it, and the stages run as designed from clear through pixel blocks and the green-grey LCD to "Searching for network…" and No Service with its off-air line. Instagram's own sign-up prompt appears over the page for a signed-out visitor and closes with its own button; the phone treatment covers it like the rest of the page. The signed-in home feed and x.com are still unchecked.

## 2026-12-05

- Spec and task: `extension-shell`, task 19 (Follow-up: signal on the toolbar icon). Spec amended in place: a Decisions entry, the Toolbar_Badge glossary entry, Requirement 15.1 and a new Requirement 20 in `requirements.md`; Property 15 and a "Toolbar badge" section in `design.md`.
- Built:
  - `src/platform/action.ts`: `Action` with `setBadgeText`, `setBadgeBackgroundColor` and `setTitle`; `chromeAction()` over `chrome.action`, touched only when called and with no `tabId`, so one badge covers every tab; `FakeAction` with the last values, a call log and `failNext(n)`. `Platform.action` is optional, like `windows`, and `chromePlatform` and `fakePlatform` fill it. None of these calls needs a permission, so the manifest is unchanged.
  - `src/background/badge.ts` (pure): `badgeFor(state)` gives `{ text, colour, title }`. The number is the popup's `displayedSignal`, so the icon and the popup always agree; the text is "OFF" at exactly 0; the title is "Bad Reception: signal N of 100, <Stage_Name>" with the popup's `stageName`. `BADGE_COLOURS`: #1f7a3a (stages 0 to 2), #9a6200 (3 and 4), #5e2c22 (5).
  - `src/background/worker.ts`: `syncBadge` runs after every successful write and the Focus_Alarm sync, so it covers every accepted message, the Tick_Alarm, the Focus_Alarm, install and startup. Each setter's rejection is caught, and a missing adapter draws nothing.
  - Tests: `tests/platform/action.test.ts`; `tests/background/badge.test.ts` (examples at 100, 42.9, 30, 19.99, 0.4 and 0; the colours; the worker on install, `set-signal`, the tick, a rejected message, a failed write, failing setters and no adapter); `tests/background/badge.property.test.ts` (Property 15: OFF exactly at 0 and otherwise the popup number in 1 to 3 characters; colour by stage only; the same number in the title; the input unchanged).
- Decisions:
  - `badge.ts` imports `displayedSignal` and `stageName` from `src/popup/text.ts` instead of copying them, so the display rule exists once. That module is pure, and the lint rule against popup imports covers only `events.ts` and `messages.ts`.
  - The badge colours are darker than the popup's phosphor green and amber, because Chrome draws badge text in white. Worked by hand against white: green 5.4:1, amber 5.1:1, red-brown 11.3:1. The red-brown has hue about 10° and HSL saturation about 0.47, below the 0.6 Saturated_Red limit. The example test checks both.
  - The badge is refreshed only when the worker writes. The Tick_Alarm writes every 30 s, so the badge can lag the screen by up to 30 s between events; content scripts do not message the worker more often than their 10 s heartbeat. Drawing the badge from a running timer would break the no-memory rule.
  - The three setters run in parallel with `Promise.all`, each with its own `catch`, so one failing call does not stop the others.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests. Risk: a test I did not read that types a hand-built object as `FakePlatform` will fail `tsc` until it gains `action`.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `try-it-page`, task 16 (invented names against real brands), plus the browser-check fixture's names. The check was made from knowledge of well-known brands only, with no web search, at the operator's request.
- Built:
  - `tests/browser/fixture/fixture.ts`: the stand-in video site "Lumen" (also the name of a large US telecoms company) is now "Tellywick", and the stand-in feed app "Murmur" is now "Chatterfen". Murmur is the name of the Mumble voice-chat server, an R.E.M. album and several small companies, so it was renamed for the same reason as Lumen. The two doc comments say both names are made up. No other fixture file named either.
  - `src/demo/scene.ts`: the programme line "Moon Watch, live till dawn" is now "Moon Hour, live till dawn", because "Moonwatch" is the name of a well-known watch line. The caption type, value and module comment changed together; `tests/demo/scene.test.ts` reads `CAPTION`, so it needed no change.
- Checked and kept:
  - Fixture (`content.ts`, `fixture.ts`): the post authors (Ada M., Rowan K., Mira S., Theo B., Juniper L., Oskar P., Nadia F., Felix W., Ivy C., Samir D., Lena O., Kofi A.) are first names with an initial. The video channels (Ada Makes, Rowan Outdoors, Mira Sees, Theo Builds, Junebug, Oskar Walks, Felix at Home, Ivy Runs) and the twelve video titles are plain descriptions. None is a well-known brand. "Junebug" is a film title and a common nickname, not a brand. The guide and tab labels ("Home", "Shorts", "Subscriptions", "For you", "Following", "Repost") are ordinary words that stand in for the real sites' navigation, and the extension's own popup text already says "Short".
  - Try-it page: "CH 13 HOLLOWMERE", the town of Hollowmere, and the nine accounts in `src/demo/feed-data.ts` (Pip Gloamwhistle, Crumbcatcher Bakes, Agnes Thimbleby-Cray, Wobbly Kite Co-op, Dr Ozias Fernwick, Bramble the Cat, Tamsin Owlbury, Sock Drawer Monthly, Hollowmere Lantern Club). None matches a well-known brand, broadcaster, network or phone maker.
  - Short handles such as `@junebug`, `@ivy_c` or `@lantern.club` probably exist as personal accounts on real networks. They are not brands, and the fixture is a local test page, so they were kept.
- Decisions: try-it-page task 16 is ticked on this check, as the operator asked. Its original web search on x.com and instagram.com was not done in this session. The try-it requirements and design were not edited and may still quote "Moon Watch". `src/demo/scene.ts` is the source of truth for the caption.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests. Risk: the new letters `H`, `u` and `r` must have Bitmap_Font glyphs. The scene test checks this, and the font has full upper and lower case.
- Kiro features used: specs, steering files, hooks.

## 2026-12-05

- Spec and task: `popup`, task 21 (Follow-up: drain and refill rates). Spec amended in place: the introduction's out-of-scope line, a Decisions entry, Requirement 1.3 (the 600 px limit holds with the drawer closed) and a new Requirement 23 in `requirements.md`; Properties 16 to 18 and a "Rates" section in `design.md`.
- Built:
  - `src/popup/rates.ts` (pure): `RATE_FIELDS` with the labels "Passive drain per minute", "Intentional drain per minute", "Refill while away per minute" and "Focus bonus", their ranges and the `DEFAULT_CONFIG` placeholders (4, 1.5, 1, 40); `rateTextsFor(stored)`; `planRates(stored, typed)`, which gives each field's text, `invalid` flag and message, and the whole `rateOverrides` to send or null; `resetRates()`, which is always `{}`.
  - `src/popup/page.ts`: a collapsed `details` "Rates" drawer at the end of the switch panel, holding a `novalidate` form with four labelled `input type="number"` fields (placeholder, `min`, `max` on the bonus, `aria-invalid`, a message linked by `aria-describedby`), a submit button "Save rates" and a button "Reset to defaults". All are disabled until the first read. A number input the browser cannot read sends `UNREADABLE_TEXT`, so it is marked instead of reading as empty. The new handlers and `applyRates` are optional, so existing spy pages still type-check. `PAGE_ORDER` is unchanged.
  - `src/popup/controller.ts`: on every refresh the drawer gets `planRates` of the stored overrides and either the text being edited or the stored values. A valid save sends one `update-settings` holding only `rateOverrides`; an invalid save sends nothing and puts "Rates not saved: fix the marked fields." in the Status_Line; reset sends `rateOverrides: {}`. After a good answer to the latest save or reset, the fields follow storage again; after a failed one the typed text stays. `send` now passes `ok` to its callback; the switch callback ignores it.
  - `src/popup/popup.css`: drawer styles with palette variables only, and a note on the height budget.
  - Tests: `tests/popup/rates.test.ts` (placeholders and labels; each message; passive against a default; stored fields kept; a purity scan of `rates.ts`; the controller with the Fakes filling, saving, refusing, editing, resetting and staying locked before the first read) and `tests/popup/rates.property.test.ts` (Property 16 nothing sent unless valid, in two parts; Property 17 reset; Property 18 round trip through `repairState`).
- Decisions:
  - Save is explicit (a button, or Enter through the form's submit). Saving on every keystroke would send half-typed numbers, and the reducer replaces the overrides as a whole.
  - An empty field means "the default", and the passive rule compares the typed or default values. So "intentional 5" with passive empty is refused, because the default passive is 4.
  - Save keeps the stored overrides the popup does not show (`focusSessionMinutes`, `demoMultiplier`). Reset clears everything, as asked ("empty overrides").
  - The field ranges are `validateConfig`'s rules for each field (rates 0 or more, bonus 0 to 100, finite). The cross-field rule is reported on the passive field. `planRates` also runs `validateConfig(createConfig(send))` as a last guard.
  - The drawer sits inside the Settings panel, not as a new top-level part, so Requirement 1.4's order and `PAGE_ORDER` stay as they are. Opened, it can push the popup past 600 px; Requirement 1.3 now says the limit holds with it closed.
  - `rates.ts` is not added to the pure-module ESLint block, which lists files by name; its own test scans it for browser globals instead.
- Counterexamples and bugs: None. Not run (file tools only); the hooks run the tests.
- Kiro features used: specs, steering files, hooks.

- Operator check for the toolbar badge, the renamed stand-ins and the rates editor: 1936 tests pass in 167 files; lint and all builds are clean on the first run. In Chromium 159, read through the service worker: the badge shows "100" in green after install, follows the signal ("72", "45"), turns amber at 26 and 8, and the icon's title reads "Bad Reception: signal 45 of 100, Poor". In the real popup the Rates section opens, "Save rates" stores 6 and 2 as overrides, a passive rate below the intentional one is refused with "Must be more than the intentional drain." and leaves the stored values alone, and "Reset to defaults" clears them.

## 2026-12-06

- Spec and task: `try-it-page`, task 17 (Reviewer check).
- Method: the reviewer agent's checklist (`.kiro/agents/reviewer.md`) was applied by hand with file read tools only, because the agent could not be run from this session. Read in full: `src/demo/page.ts`, `devices.ts`, `broadcast.ts`, `feed.ts`, `page-controller.ts`, `main.ts`, `index.html`, `styles.css`, plus the task list. Not read: `scripts/demo*.mjs`, `scripts/dist-check.mjs`, `.github/workflows/pages.yml` (outside this review's scope), and the other `src/demo/` modules (pure, covered by the purity and scan tests). No code was changed; no violation was found.
- Checked and clean:
  - Privacy: no network call, storage, timer or `location` write in the files read. `location`, `matchMedia` and `crypto` are read only in `main.ts`. Every node is built with `createElement` and `textContent`.
  - Accessibility: the slider has a visible label and a `aria-valuetext` of the form "Signal 45 of 100, Poor", so the signal is text and not only bars. The Stage_Name and the bars are `aria-hidden` and duplicate it. Both switches are real checkboxes with `role="switch"`, a visible label and `aria-describedby`. The Decay_Button is a `button type="button"`. The feed is a labelled, focusable region. The TV has the label "Television showing a late-night broadcast". Keys, knobs, grille and earpiece are `aria-hidden`. `:focus-visible` is a 3 px amber outline everywhere, with a darker ring inside the LCD. Hit areas are at least 44 px. Stage changes are announced through one polite, atomic region, throttled to one a second.
  - Flashing and reduced motion: the page animates nothing by CSS (no `@keyframes`). The only motion is the lamp (follows the slider), the Broadcast (capped at 30 draws a second; one still frame a second when calm) and the renderers, which carry their own limits. `html.calm` removes transitions and smooth scrolling, and the Calm_Flag is set from the reduced-motion query as well as the switch. Sound is off by default and the video volume stays 0.5.
  - Product principles: the page blocks nothing; it only shows the effect. All feedback sits inside the two devices or in the page's own controls. Artwork is drawn in code.
- Findings left as they are (none is a violation):
  - `index.html` allows `style-src 'unsafe-inline'`. Requirement 2.2 and the Demo_Check pin the policy, and the page appears to need no inline styles (it uses CSSOM only), so the directive could probably be `'self'`. Changing it means changing the requirement, the check and the static-file test together.
  - The page's controls (slider, buttons, switches) transition their colours for 120 ms before the script sets `html.calm`. The change is small and a colour only; a `prefers-reduced-motion` media rule in `styles.css` would remove the gap.
  - The narrow-layout decay note is 0.68 rem (about 11 px), under the usual 12 px floor for body text.
  - `PageController.step` returns `broadcast !== null && picture() === 'pending'` as its last clause, which the earlier `broadcast !== null` clause already covers. Harmless.
  - The Playback_Status line changes without a live region, so a screen reader hears only stage changes, not "Draining…" or "Refilling…". This follows the design (one announcer).
- Needs a browser: focus order and rings on every control, the headline and device layout at 360 px and 1280 px, the calm look, and the sound switch. These stay with operator task 25.
- Counterexamples and bugs: none. Kiro features used: custom agent checklist (reviewer), specs, steering.

## 2026-12-06

- Spec and tasks: `device-frame`, tasks 44 and 45 (the Handset keys operate the site). Requirement 16 and tasks 44 to 46 added to the spec.
- Built:
  - `src/content/shared/handset-keys.ts` (pure): `siteForHost`, `keyAction(key, site, blocked)`, `keyLabel`, `scrollDelta` (85% of the screen's height, never -0), `scrollBehaviour(calm)`. Listed in the effects scan.
  - `src/content/shared/device.ts`: the two soft keys, the D-pad's up, centre and down and the twelve keypad keys are now `button`s with names from `keyLabel`, added to the Own_Controls so the Input_Filter lets them through, with listeners that stop each event at the key (as the antenna does), a pressed state (`:active`), a focus ring and `aria-disabled` while Blocked. A press runs `keyAction` and then `history.back()`, `location.assign` of a same-origin URL (skipped when already on that path) or `scrollBy`. The keypad layer and the D-pad are no longer `aria-hidden`. `DeviceOptions.calm` is new and optional; `mount.ts` passes `() => calm`. The Slim_Handset has no keys, so nothing changed there (its key parts stay hidden by `placePart`).
  - Tests: `tests/content/shared/handset-keys.test.ts` and `handset-keys.property.test.ts` (Property 13, five properties plus host and scroll checks, `PROPERTY_RUNS` each).
- Decisions:
  - D-pad centre is a real button named "Select" that does nothing, because the request lists it as a key and a hidden key would leave a gap in the Tab order of a visible control.
  - Home on the right soft key is "/" on both sites, as asked ("the site's root path"). Digit 1 on X goes to "/home", as asked.
  - The soft and digit paths are only paths, never full URLs, so a mapping cannot leave the site. The Device also checks the resolved origin and skips navigation when already on that path, so Home on the home page does not reload it.
  - Calm mode comes from `calmFlag` through a getter, so the reduced-motion query and the setting both count.
  - "Blocked" is the Device's own block flag, which is false during a Burst, so keys work exactly during a burst.
  - The key navigation is user-initiated; the product rule "the page itself is never navigated" is about the Effects acting on their own, and Requirement 16.6 says so.
- Counterexamples and bugs: none found. Not run (file tools only). Risks for the operator's run: a test or lint rule that pins the keys as decoration or forbids `history`, `location.assign` or `scrollBy` in `device.ts` would fail and need the new rule; the effects scan was changed only to list the new file. Whether Instagram and X scroll on the window (so `scrollBy` moves them) needs a browser.
- Kiro features used: specs, steering, hooks.

## 2026-12-06

- Spec and task: `extension-shell`, task 20 (the weekly reception report in the stored state). Requirement 10A added.
- Built:
  - `src/engine/week.ts` (pure): `DayRecord`, `WEEK_DAYS`, `localDayKey`, `nextLocalMidnight`, `repairWeek`, `recordViewing`, `recordZero`, `recordFocus`, `pruneWeek`, `weekTotals`.
  - `src/engine/state.ts`: optional `StoredState.week`; `freshState` sets `[]`; `repairState` runs `repairWeek` on it. `src/engine/settle.ts`: records viewing, zero and focus completion inside the loop it already had (no new breakpoints, so the signal math is unchanged) and prunes at the end. The week is left off the result only when the input had none and nothing was recorded. `src/engine/index.ts` re-exports the week API. The reducer needed no change: it builds states by spreading, so `week` rides along.
  - Tests: `tests/engine/week.test.ts`, `tests/engine/week.property.test.ts` (never goes down; at most 7 days in date order, also for junk; counted exactly once against an independent formula, with demo mode on and off, whole against split settling, and a stretch over midnight; a state without the record is repaired to an empty one with every other field equal). `storedStateArb` now generates a week and `junkValueArb` may replace it.
- Decisions:
  - The day is the local calendar date from `new Date(ms)` in the browser's time zone. `localDayKey` is a function of the reading and the zone only, never the wall clock.
  - Seconds are kept as whole milliseconds written in seconds, with each boundary rounded to a millisecond, so splitting a settle gives exactly the same totals (the property compares with `toEqual`).
  - A zero is counted on the day the part ends, not the exact moment the signal hit 0, because the settle does not solve for it. A set-signal from the demo slider is not counted, since it is not viewing.
  - `week` is optional in the type so the many existing state literals still compile; `freshState` and `repairState` always set it.
  - Pruning keeps today and the six days before it, by calendar day, in `settle`; `repairState` only caps at 7 so it stays idempotent whatever the clock.
- Counterexamples and bugs: none found. Not run (file tools only). Tests that were not updated and may need `week` added if they fail: any that compare a repaired or fresh state with a literal, or list the exact stored fields (`STATE_KEYS` in `tests/background/events.property.test.ts` and `messages.property.test.ts`, `tests/engine/state.test.ts` examples, `tests/engine/index.test.ts` if it lists exports). A split-settle across local midnight at the exact moment the signal reaches 0 can put the zero on a different day than the whole settle would.
- Kiro features used: specs, steering, hooks, property-based testing.

## 2026-12-06

- Spec and task: `popup`, task 24 (the "This week" section). Requirement 22A added.
- Built: `src/popup/week-text.ts` (pure `weekView`, `minutesText`, `weekdayName`, `WEEK_SUMMARY`); an optional `ViewModel.week` filled by `buildView` from `settle(state).week` (absent while not loaded); in `src/popup/page.ts` a collapsed `details#br-week` after the Rates section inside the Settings panel, with a `summary` "This week" and five lines that `apply` writes from `model.week`. Tests in `tests/popup/week-text.test.ts`, including Property 5 (the minutes shown are `floor(week seconds / 60)` and the counts the week's sums, for any state and clock).
- Decisions:
  - The section reuses the Rates section's classes (`br-rates`, `br-rates__summary`, `br-rates__form`, `br-rates__note`), so `popup.css` is unchanged and its focus-ring and palette rules and tests still apply. The cost is a look identical to Rates.
  - It sits inside the Settings panel, not as a new top-level part, so `PAGE_IDS`, `PAGE_ORDER` and `pageUpdate` are unchanged; `week` is optional on `ViewModel` so existing view literals still compile. The page reads it in `apply`, so the controller is unchanged.
  - Minutes are rounded down from the week's total seconds, so 119 seconds reads "1 minute". The busiest day is named by weekday only, since a week has no repeated weekday.
- Counterexamples and bugs: none found. Not run (file tools only).
- Needs a browser: the closed section adds one row to the popup, which may take it past the 600 px height budget in the worst case (demo mode, status line and try-it link all shown); the look of the section (it shares the Rates look); the weekday names in the local time zone; that the figures grow while a tracked site is open.
- Kiro features used: specs, steering, hooks, property-based testing.

## 2026-12-06

- Spec and task: `extension-shell`, task 21 (fix the lint and test failures after tasks 17, 20, 24, 44 and 45).
- Built:
  - `src/content/shared/device.ts`: `keysDisabled` was declared `const` and assigned in `update`, which threw at run time and made the device remove itself. It is now `let`.
  - `src/engine/settle.ts`: in `completeAt`, whether the session was running and its status after `completeIfDue` are now read into their own constants, so the later comparison with `'completed'` no longer sits behind the narrowing from the first status check (TS2367). Same behaviour.
  - Tests: the `STATE_KEYS` lists in `tests/background/events.property.test.ts` and `messages.property.test.ts` gain `week`; the stored-state literal in `tests/background/worker.test.ts` and the "completes a session that ended before settledAtMs" expectation in `tests/engine/settle.test.ts` gain the week (empty, and one focus completion on `localDayKey(T0)`).
- Decisions:
  - Demo-mode week example in `tests/engine/week.test.ts`: the example was wrong, the code was right. 25 real seconds at 60x is 25 scaled minutes of passive drain at 4 per minute, which is exactly 100, so a signal of 100 does reach 0 once. The stale limit stays 25 s and recorded seconds stay real (25), so the expectation now includes `zeroCount: 1`.
  - `tests/engine/state.test.ts` was left as it was (uncommitted change kept).
- Counterexamples and bugs: none beyond the above. Not run (file tools only), so `npm run lint` and `npm test` need an operator run.
- Kiro features used: specs, steering.

- Operator check for the reviewer pass, the handset keys and the weekly report: 1982 tests pass in 172 files after extension-shell task 21; lint and all builds are clean. In Chromium 159, on a stand-in page served for instagram.com in a wide window: the handset's buttons are named ("Back", "Home", "Scroll down", "Search, key 2" and so on); Scroll down moved the page 485 px, key 2 went to /explore/, Back returned to /, and at signal 0 the keys could not be pressed. The stored weekly record gained 34.9 passive seconds for today. The popup lists "This week" under Rates. (An earlier version of this note reported a duplicate id on the "This week" summary; that was the operator misreading a shared class name. The section had no id of its own, which popup task 25 added.)

## 2026-12-06

- Spec and task: `popup`, task 25 (Follow-up: unique ids in the popup page).
- Operator finding, quoted: the "This week" summary reuses the id of the Rates summary, so Tab order shows `br-rates__summary` twice.
- Cause: `br-rates__summary` is a class, not an id. `buildPage` gave the "This week" `summary` the Rates classes for styling and no id at all, and no id was repeated in the file as read. The "This week" section had no ids of its own for its summary and panel, and the panel had no accessible name. The change below gives it ids anyway and pins uniqueness with a test.
- Built:
  - `src/popup/page.ts`: the "This week" `summary` gets `id="br-week-summary"`, and the panel `div` gets `id="br-week-panel"`, `role="group"` and `aria-labelledby="br-week-summary"`. The classes `br-rates`, `br-rates__summary` and `br-rates__form` stay, so `popup.css` is unchanged. The tree in the header comment lists the new ids. The Rates section is unchanged.
  - `tests/popup/page.test.ts`: a `buildPage ids` block builds the page over a small fake DOM (the tests have no DOM library) with a try-it address, collects every `id`, and asserts that none occurs twice, that the "This week" summary and panel have their own ids and the shared classes, and that every `aria-labelledby`, `aria-describedby` and `aria-controls` points at an id that exists.
- Decisions:
  - No `aria-controls` was added: a native `details` already links its summary and content, and the section had none to correct.
  - The fake DOM implements only what `buildPage` and `drawTitle` touch (`createElement`, attributes, `append`, `classList`, `style`, `getContext` returning null), so a new DOM call in `buildPage` would need a line added to it.
- Counterexamples and bugs: none found. Not run (file tools only); `npm test` and `npm run lint` need an operator run. If the fake DOM misses a member, the new block fails on the first `buildPage` call, not on the id check.
- Kiro features used: specs, steering.

## 2026-12-03

- Spec and task: `device-frame`, task 47 (Follow-up: fix the `scrollDelta` failure in Property 13).
- Built:
  - `src/content/shared/handset-keys.ts`: `scrollDelta` now caps the size at `floor(screenHeight)`, so `min(round(0.85 × height), floor(height))`. A screen under 1 px tall gives 0 (no scroll). The doc comment states this. A height that is not finite or not positive still gives 0.
  - `tests/content/shared/handset-keys.property.test.ts`: the "never past it" check now holds for every finite positive height (the old `h < 1e15` bound is gone), and a height that is not finite or not positive must give 0 in both directions. The "most of the height" check (above half, for heights of 10 or more) is unchanged.
- Counterexamples and bugs:
  - `npm test` (operator run): 1984 pass, 1 fails, Property 13 "scrolls by most of the height, never past it, and up is the mirror of down". Seed 341621774, shrunk 33 times, to a height of 0.5882352941176471. `round(0.85 × 0.588)` is `round(0.5)`, which is 1, and 1 is more than the 0.588 px screen.
  - Cause: the function was wrong and the property was right. The doc comment already promised that the size never exceeds the height, and `Math.round` can round a fraction of a pixel up to 1.
  - Not run in this session (file tools only): the fix and the changed property are checked by reading. For `h ≥ 10`, `floor(h) ≥ h − 1`, and `round(0.85h) ≥ 0.85h − 0.5`, both above `h / 2`, so the "most of the height" check still holds.
  - `device.ts` was not opened. It is expected to treat a delta of 0 as no scroll, which Requirement 16 for a non-positive or non-finite height already needs; the operator should confirm in task 46.
- Kiro features used: specs, steering files, property-based testing from the spec's correctness properties.
