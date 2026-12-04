# Implementation Plan

## Overview

Build the extension shell in the design's dependency order: tooling and lint first, then the platform adapters and their fakes, then the pure state logic (`src/engine/state.ts`, `src/engine/settle.ts`), the pure background logic (`src/background/events.ts`, `src/background/messages.ts`), the service worker, the content-script modules and entries, the manifest, and finally the Node scripts for icons, the build, the dist check and the release zip. Each property test follows the code it tests. The last tasks are left for the operator to confirm.

## Tasks

- [x] 1. Prepare tooling, types and lint rules
  - Add `vite` and `@types/chrome` to `devDependencies` in `package.json`. Add no runtime dependencies.
  - In `tsconfig.json`, add `"DOM"` to `lib` and `"chrome"` to `types`, so content scripts type-check against the DOM and `src/platform/` against `chrome.*`. Keep `include` as `src` and `tests`. The lint rules below, not the compiler, keep DOM and Chrome out of the pure modules.
  - In `eslint.config.js`, add a block for `src/**/*.ts` with `ignores: ['src/platform/**']` that sets `no-restricted-globals` for `chrome`, placed before the existing `src/engine/**` and `src/intent/**` blocks (both already list `chrome`, so their later overrides keep the restriction).
  - Add a block for `src/background/events.ts` and `src/background/messages.ts`: `@typescript-eslint/no-restricted-imports` with a `group` of `**/platform/**`, `**/content/**` and `**/popup/**`; `no-restricted-globals` for `chrome`, `window`, `document`, `setTimeout`, `setInterval` and `performance`; `no-restricted-properties` for `Date.now` and `performance.now`.
  - Add a block for `scripts/**/*.mjs` giving the Node globals the scripts use (`process`, `console`, `URL`).
  - Add `release/` to `.gitignore` (and `dist/` if it is not already there).
  - Do not change the existing `src/engine/**` or `src/intent/**` rules, and do not change the Vitest Node environment.
  - _Requirements: 15.8, 17.7, 17.8, 19.3_

- [x] 2. Platform adapters and fakes

- [x] 2.1 Implement the platform adapters and fakes
  - Create `src/platform/storage.ts`, `src/platform/alarms.ts`, `src/platform/runtime.ts` and `src/platform/index.ts` with the `StorageArea`, `Alarms`, `Runtime`, `Clock` and `Platform` interfaces from the design.
  - Real adapters wrap exactly `chrome.storage.local` get/set/`onChanged`, `chrome.alarms` create/get/clear/`onAlarm`, `chrome.runtime` `id`/`sendMessage`/`onMessage`/`onInstalled`/`onStartup`, and `Date.now` for the clock. Export a `chromePlatform()` builder.
  - Define the message sender type structurally in `runtime.ts` (`id?`, `tab?: { id? }`, `frameId?`). `src/background/messages.ts` declares its own matching `Sender` interface, so the validator imports nothing from `src/platform/` (Requirement 19.2).
  - Fakes: `FakeStorage` (in-memory, notifies `onChanged` listeners with `local` and `{ oldValue, newValue }` on every `set`, can be told to fail the next read or the next write), `FakeAlarms` (records created alarms with their info, `fire(name)`), `FakeRuntime` (fixed `id`, `deliver(message, sender)` returns a promise of the response, records sent messages, can be told to make `sendMessage` reject with a given error, can fire install and startup), `FakeClock` (settable time). Export a `fakePlatform()` builder.
  - Doc comment on every public function and class stating its invariants. Named exports only.
  - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 15.7, 15.8_

- [x] 2.2 Write example tests for the fakes
  - Create `tests/platform/storage.test.ts`, `tests/platform/alarms.test.ts` and `tests/platform/runtime.test.ts`.
  - `FakeStorage`: `get` of a missing key gives `undefined`; `set` then `get` round-trips; `onChanged` receives the old and new value; a forced read or write failure rejects once and the next call succeeds.
  - `FakeAlarms`: `create`, `get`, `clear`, and `fire` reaching `onAlarm` listeners by name.
  - `FakeRuntime`: `deliver` passes the message and sender to the listener and resolves with what it responds, including an asynchronous response after the listener returns `true`.
  - _Requirements: 15.2, 15.3, 15.4, 15.5, 15.6_

- [x] 3. Implement the stored state and its repair
  - Create `src/engine/state.ts` with `TabEntry`, `RateOverrides`, `Settings`, `StoredState`, `STATE_VERSION`, `freshState`, `repairState` and `activeConfig`, as in the design. `repairState` never throws, drops unknown fields and bad Tab_Entries, clamps `lastReportMs` to `settledAtMs`, validates `focus` and `rateOverrides`, and is idempotent. A non-finite clock reading given to `freshState` or `repairState` is sanitised to a finite value (document the choice in the doc comment).
  - Add the new names to `src/engine/index.ts` as named re-exports.
  - Doc comment on each public function stating its invariants.
  - Add example tests in `tests/engine/state.test.ts`: `undefined`, `null`, a string and an array give the fresh state; a non-number `signal` gives 100 and `150` gives 100 via `sanitiseSignal`; a NaN `settledAtMs` gives the clock reading; tab keys `"-1"`, `"1.5"` and `"abc"` are dropped and `"7"` is kept; a bad context is dropped; a future `lastReportMs` is clamped; a focus with `lengthMs` 0 or an unknown status becomes `null`; a non-boolean flag becomes false; overrides with an unknown field or with `passive` equal to `intentional` become `{}`; `version` 2 with an extra field repairs to `version` 1 without it; a valid state survives `structuredClone` and a JSON round trip unchanged.
  - Extend `tests/engine/arbitraries.ts` with `storedStateArb` (empty and many-tab maps, running/completed/abandoned/`null` focus, demo on and off, valid and empty overrides), `junkValueArb` (non-objects, wrong-typed fields, bad tab keys, out-of-range numbers, NaN, infinities) and `clockArb` (finite readings, backward jumps, NaN and infinities).
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 2.9, 2.10, 2.11, 2.12, 19.1, 19.4, 19.5_

- [x] 4. Settler

- [x] 4.1 Implement the Settler
  - Create `src/engine/settle.ts` with `STALE_LIMIT_MS` (25000), `HEARTBEAT_MS` (10000), `effectiveTime`, `combinedContextAt` and `settle`, following the design's algorithm: split the interval at every Viewing_Window end and at a running session's Session_End, call `advanceSignal` once per part with the part's Combined_Context, `settings.demoMode` and the Active_Config, complete the session with `completeFocusSession` at its Session_End (or at the input `settledAtMs` when the end is earlier), prune stale Tab_Entries, and leave `settings` unchanged.
  - Add the new names to `src/engine/index.ts`.
  - Doc comment on each public function stating its invariants.
  - Add example tests in `tests/engine/settle.test.ts`: a one-week gap with one passive tab reported at `settledAtMs` drains for exactly 25 s and refills for the rest; a passive and an intentional tab together drain at the passive rate; a NaN or backward clock leaves the state unchanged apart from pruning; a session whose end lies inside the interval gets viewing before and away after the bonus in that order; a session that ended before `settledAtMs` completes at `settledAtMs`; demo mode does not change the 25 s stale limit; a stale tab is pruned and a live one kept.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.8, 3.9, 4.1, 4.2, 4.3, 5.1, 5.2, 5.4, 6.7, 6.8, 19.1, 19.4, 19.5_

- [x] 4.2 Write property test for two-step settling (Property 2)
  - Create `tests/engine/settle.property.test.ts` and add this property.
  - **Property 2: Settling in two steps equals settling in one**
  - **Validates: Requirements 3.1, 3.2, 3.7**

- [x] 4.3 Write property test for the stale limit (Property 3)
  - **Property 3: A silent tab drains for at most the stale limit**
  - **Validates: Requirements 5.1, 5.2, 5.3, 5.4**

- [x] 4.4 Write property test for no viewing tabs (Property 4)
  - **Property 4: With no viewing tabs the signal never falls**
  - **Validates: Requirements 3.3, 4.3, 4.4**

- [x] 4.5 Write property test for an added passive viewer (Property 5)
  - **Property 5: Adding a passive viewer never leaves more signal**
  - **Validates: Requirements 4.1, 4.2, 4.5, 4.6**

- [x] 5. Event reducer

- [x] 5.1 Implement the Event_Reducer
  - Create `src/background/events.ts` with the `Event` union, `ReduceResult` and `reduceEvent`, as in the design. Settle first, then apply the one event: Viewing reports set the tab's entry and abandon a running session; hidden or untracked reports remove the entry; `start-focus` uses an Active_Config whose `focusSessionMinutes` is divided by `demoMultiplier` when demo mode is on; `cancel-focus` abandons; `update-settings` is all-or-nothing on `rateOverrides` and keeps a running session's `lengthMs`; `set-signal` applies only with demo mode on; `get-state`, `tick` and `focus-end` only settle.
  - Import only from `src/engine/` and `src/intent/`. No platform, DOM, timer or clock.
  - Doc comment on `reduceEvent` stating its invariants.
  - Add example tests in `tests/background/events.test.ts`: a Viewing report records the Effective_Time; a hidden report removes the entry; `start-focus` with demo off gives `lengthMs` 1 500 000 and with demo on at 60x gives 25 000; a second `start-focus` changes nothing; `cancel-focus` keeps the signal; a Viewing report during a session abandons it; `update-settings` with invalid overrides changes nothing but settling; `set-signal` is ignored with demo off and applied with demo on; `tick` after a Session_End applies the bonus once and a later `focus-end` adds nothing.
  - Create `tests/background/arbitraries.ts` with `eventArb` and `eventSequenceArb` (ordered events with non-decreasing clock readings, including Viewing, hidden and untracked reports for a few tab ids).
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.9, 7.2, 7.6, 10.1, 10.2, 10.3, 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 8.4, 8.5, 19.2, 19.4, 19.5_

- [x] 5.2 Write property test for the signal range (Property 1)
  - Create `tests/background/events.property.test.ts` and add this property.
  - **Property 1: The stored signal stays in range after any events**
  - **Validates: Requirements 3.6, 7.8, 1.1, 1.4**

- [x] 5.3 Write property test for the focus bonus (Property 6)
  - **Property 6: The focus bonus applies at most once and never after viewing**
  - **Validates: Requirements 6.6, 6.7, 6.8, 6.9, 6.10**

- [x] 5.4 Write property test for hidden and untracked reports (Property 11)
  - **Property 11: A hidden or untracked report never lowers the signal later**
  - **Validates: Requirements 10.2, 10.4**

- [x] 5.5 Write property test for per-tab reports (Property 12)
  - **Property 12: A report changes only its own tab**
  - **Validates: Requirements 10.1, 10.3**

- [x] 5.6 Write property test for settings changes (Property 13)
  - **Property 13: Settings changes are all-or-nothing and keep a running session**
  - **Validates: Requirements 11.2, 11.3, 11.4, 11.7**

- [x] 5.7 Write property test for set-signal (Property 14)
  - **Property 14: set-signal obeys demo mode**
  - **Validates: Requirements 11.5, 11.6**

- [x] 6. Message validator

- [x] 6.1 Implement the Message_Validator
  - Create `src/background/messages.ts` with its own `Sender` interface and `validateMessage(message, sender, extensionId)`, as in the design. Exact field sets per `type`; a report needs a tab id and a `frameId` that are safe integers of 0 or more, and is accepted only from the tab's active top document (`frameId` 0 and Document_Lifecycle `active`, a missing or undefined `documentLifecycle` counting as `active`) or from a Departing_Document (Document_Lifecycle `pending_deletion` or `cached`, any `frameId`), whose report Event always has `visible` false whatever the message said; reports from `prerender` documents, from non-top active frames and with an unknown or non-string `documentLifecycle` (including an accessor, which is not run) are rejected; control messages only from the extension's own pages with no tab; `update-settings` needs one or more known settings with the right types; `set-signal` needs a finite number from 0 to 100. Never throws, including for getters that throw or proxies (wrap the inspection so any failure returns `null`).
  - Import only types from `./events` and the engine. No platform, DOM, timer or clock.
  - Doc comment on `validateMessage` stating its invariants.
  - Add example tests in `tests/background/messages.test.ts`: a valid report from frame 0 is accepted and from frame 1, from a tab-less sender or with an extra field is rejected; `get-state` from a tab is rejected; `update-settings` with `{}` or a string flag is rejected; `set-signal` with 101 or NaN is rejected; `null`, an array and a number message are rejected. Document_Lifecycle cases: a hidden report from frame 3 with `pending_deletion` is accepted; a Viewing report from a `pending_deletion` or `cached` document becomes an Event with `visible` false; a top-frame report with `documentLifecycle` `active` or with no such field is accepted unchanged; an `active` document in frame 3 and a `prerender` document in frame 0 or 5 are rejected; an unknown string (`'zombie'`) or a non-string lifecycle is rejected; a `documentLifecycle` getter is rejected without being run; a Departing_Document with a negative or fractional `frameId` is rejected.
  - Extend `tests/background/arbitraries.ts` with `messageArb` and `senderArb`. `senderArb` mixes `tabSenderArb` (frame 0 with a missing, undefined or `active` lifecycle), `pageSenderArb`, `departingSenderArb` (`pending_deletion` or `cached`, any frame id), `wrongSenderArb` and junk senders. `wrongSenderArb` covers extra-field and tab-less cases plus the rejected lifecycle cases: a non-zero frame that is active or unlabelled, `prerender` in any frame, an unknown or non-string `documentLifecycle`, and a Departing_Document with a tab or frame id that is not a safe integer of 0 or more.
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.7, 9.9, 9.10, 19.2, 19.4, 19.5_

- [x] 6.2 Write property test for total repair and validation (Property 8)
  - Create `tests/background/messages.property.test.ts`. This property tests `repairState` (task 3) as well as `validateMessage`, so it is placed after task 6.1.
  - **Property 8: Repair and validation never throw**
  - Draw report senders from `tabSenderArb`, `departingSenderArb` and `wrongSenderArb` as well as hostile and junk senders: a report from a Departing_Document is accepted only as a not-viewing report for its tab with `visible` false; a Viewing report needs `frameId` 0 and an `active` (or missing) Document_Lifecycle; `prerender`, non-top active frames and unknown lifecycles are rejected.
  - **Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5**

- [x] 6.3 Write property test for deterministic replay (Property 7)
  - Add to `tests/background/events.property.test.ts`. This property tests `reduceEvent` (task 5.1) but also `validateMessage`, so it is placed after task 6.1.
  - **Property 7: Replay is deterministic**
  - **Validates: Requirements 3.8, 7.3, 7.6, 7.7**

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Service worker

- [x] 8.1 Implement the service worker wiring
  - Create `src/background/worker.ts` with `startWorker(platform)`, which registers the `runtime.onMessage`, `alarms.onAlarm`, `runtime.onInstalled` and `runtime.onStartup` listeners synchronously before any `await`.
  - Serialise every event through one promise queue. For each event: read `state`, repair it with the clock reading taken once for that event, validate (messages only; respond `{ ok: false }` and write nothing on rejection), `reduceEvent`, write `state`, then set the `focus-end` alarm with `when` at the Session_End when the session is running and clear it otherwise, then respond `{ ok: true, state }`. The message listener returns `true` so the response can be sent asynchronously.
  - Install and startup: write the fresh state when none is stored, otherwise repair and settle (handled as a settle-only event), and create the `tick` alarm with `periodInMinutes: 0.5` when `alarms.get('tick')` finds none. `tick` and `focus-end` alarms are settle-only events; any other alarm name is ignored.
  - A storage read or write failure drops that event, responds `{ ok: false }` where a response is expected, and does not break the queue. The worker never sends messages to tabs.
  - Create `src/background/service-worker.ts`, the build entry, which only calls `startWorker(chromePlatform())`.
  - Doc comment on `startWorker` stating its invariants.
  - _Requirements: 1.5, 6.11, 6.12, 7.1, 7.3, 7.4, 7.5, 7.9, 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 9.6, 9.8, 13.10_

- [x] 8.2 Write integration tests for the service worker with the fakes
  - Create `tests/background/worker.test.ts` driving `startWorker(fakePlatform())`.
  - Cover: listeners exist immediately after `startWorker` returns; install with empty storage writes the fresh state and creates `tick` at 0.5 minutes; startup with a stored state keeps its signal, tabs, focus and settings; two messages delivered without awaiting are both reflected in the final stored state; a rejected message gets `{ ok: false }` and no write; an accepted one gets `{ ok: true, state }` equal to the stored state; `start-focus` sets `focus-end` at the Session_End and `cancel-focus` clears it; firing `focus-end` after the end applies the bonus once; an unknown alarm changes nothing; a forced read failure and a forced write failure each give `{ ok: false }` and the next event succeeds; no message is ever sent through `runtime.sendMessage`; a fresh `startWorker` over the same `FakeStorage` continues from storage alone; after a Viewing report from the tab's active top document, a hidden report for the same tab from frame 3 with Document_Lifecycle `pending_deletion` removes the Tab_Entry and the signal then refills, and a Viewing report from such a Departing_Document (frame 0 or 3) never adds one.
  - _Requirements: 6.11, 6.12, 7.1, 7.3, 7.4, 7.5, 7.9, 8.1, 8.2, 8.3, 8.5, 8.6, 9.6, 9.8, 10.5, 13.10, 15.7_

- [x] 9. Shared content-script modules

- [x] 9.1 Implement the Signal_Reading builder
  - Create `src/content/shared/reading.ts` with `SignalReading` and `buildReading(state, nowMs)`: settle with the engine's `settle`, `stage` from `stageForSignal`, `stageProgress` from the stage's bounds in `STAGE_THRESHOLDS` (0 for stage 5), clamped to 0..1. Pure; no DOM, Chrome, timer or clock.
  - Doc comment on `buildReading` stating its invariants.
  - Add example tests in `tests/content/shared/reading.test.ts`: signal 100 gives progress 0, 90 gives 0.5, 80 gives stage 1 progress 0, 10 gives stage 4 progress 0.5, 0 gives stage 5 progress 0.
  - _Requirements: 13.2, 13.6, 13.7, 13.8, 13.9, 19.4, 19.5_

- [x] 9.2 Write property test for content and stored projections agreeing (Property 9)
  - Create `tests/content/shared/reading.property.test.ts` and add this property.
  - **Property 9: A content projection equals the stored projection**
  - **Validates: Requirements 13.2, 13.3**

- [x] 9.3 Write property test for stage progress (Property 10)
  - **Property 10: Stage progress is bounded and monotone**
  - **Validates: Requirements 13.6, 13.7, 13.8**

- [x] 9.4 Implement the page environment and the Reading_Source
  - Create `src/content/shared/page.ts` with a small `PageEnv` interface (visibility state, `visibilitychange`/`pagehide`/`pageshow` listeners with the `persisted` flag, current URL, `setInterval`/`clearInterval`) and `browserPage()`, which wraps the real `document`, `window` and `location`. This is the only content module that touches those globals. The design reads them directly in `reading-source.ts` and `report.ts`; passing a `PageEnv` keeps those modules testable in Node with a fake page, and is recorded as a deviation in task 13.
  - Create `src/content/shared/reading-source.ts` with `ReadingSource` and `startReadingSource(platform, page, classification)`: read and repair `state` on start and on `onChanged` for `state` in the `local` area only, recompute with `buildReading` every 250 ms while visible, stop the timer while hidden and recompute once on becoming visible, expose `current()`, `classification()`, `settings()` and `subscribe()` returning an unsubscribe, and `stop()`.
  - Doc comment on each public function stating its invariants.
  - Add tests in `tests/content/shared/reading-source.test.ts` with `fakePlatform()`, a fake `PageEnv` and Vitest fake timers: the first reading reflects stored state; a change to another key or area is ignored; subscribers are notified every 250 ms only while visible; becoming visible recomputes once; unsubscribe and `stop()` end notifications; a missing or junk stored value gives the fresh-state reading.
  - _Requirements: 13.1, 13.4, 13.5, 14.3, 15.7_

- [x] 9.5 Implement the reporter
  - Create `src/content/shared/report.ts` with `startReporter(platform, page, onContextInvalidated)`, returning `stop()` and the current `Classification`. Keep a `TabState` from `initialTabState`, feed URLs through `reduceTab`, and send `{ type: 'report', intent, visible }` on start, within 1000 ms of a URL change using a 250 ms poll while visible, on `visibilitychange` after re-checking the URL, on `pagehide` with `visible` false, on `pageshow` with `persisted` true, and every `HEARTBEAT_MS` while visible only. `visible` comes from the visibility state only, never from window focus.
  - A send that rejects with an extension-context-invalidated error stops all timers and listeners and calls `onContextInvalidated`; any other rejection drops that report. No uncaught error either way.
  - Doc comment on `startReporter` stating its invariants.
  - Add tests in `tests/content/shared/report.test.ts` with `fakePlatform()`, a fake `PageEnv` and fake timers: a start report; an SPA URL change from home to watch reported within 1000 ms with the passive intent; heartbeats every 10 s while visible and none while hidden; a `pagehide` report with `visible` false; a `pageshow` from the back-forward cache reports again; an invalidated-context rejection stops every timer and listener and calls the callback once; another rejection is dropped and the next heartbeat is still sent.
  - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7, 12.8, 12.9, 12.10, 12.11, 15.7_

- [x] 9.6 Implement the effects hook and the content-script start function
  - Create `src/content/shared/mount.ts` with `Mode`, `EffectsHook` and `mountEffects`, which adds nothing to the page and returns a no-op cleanup.
  - Create `src/content/shared/start.ts` with `startContentScript(mode, platform, page)`: start the reporter, start the Reading_Source with the reporter's classification, call `mountEffects(mode, source)` once, and on context invalidation stop the Reading_Source and call the hook's cleanup.
  - Doc comment on each public function stating its invariants.
  - Add tests in `tests/content/shared/start.test.ts`: the hook is called once with the Mode and a working Reading_Source; `mountEffects` returns a function and touches no fake page API; context invalidation stops the reporter and the Reading_Source and runs the cleanup once.
  - _Requirements: 12.10, 14.2, 14.3, 14.4, 14.5, 15.7_

- [x] 10. Content entries and manifest

- [x] 10.1 Create the two content-script entries
  - Create `src/content/tv/index.ts` calling `startContentScript('tv', chromePlatform(), browserPage())`, and `src/content/phone/index.ts` doing the same with `'phone'`. No other logic in the entries.
  - _Requirements: 14.1, 14.2_

- [x] 10.2 Write the manifest and its test
  - Create `public/manifest.json`: `manifest_version` 3, name "Bad Reception", the `package.json` version, `minimum_chrome_version` "120", permissions exactly `storage` and `alarms`, `background.service_worker` pointing at the built worker file with `type` `module`, two `content_scripts` entries (YouTube hosts for the TV bundle; x.com, twitter.com and instagram.com hosts for the phone bundle) with `*://<host>/*` matches, `all_frames` false and `run_at` `document_idle`, `icons` and `action.default_icon` at 16/32/48/128 under `icons/`, `action.default_title` "Bad Reception", and no popup, `host_permissions`, optional permissions, `externally_connectable`, `web_accessible_resources` or `content_security_policy`.
  - Add `tests/public/manifest.test.ts`: the version equals `package.json`; permissions equal exactly `['storage', 'alarms']`; the forbidden keys are absent; the union of both entries' matches equals `TRACKED_HOSTS` mapped to `*://<host>/*` with each host in the entry for its Site; both entries have `all_frames` false and `run_at` `document_idle`; the four icon sizes are declared in both places.
  - _Requirements: 16.1, 16.2, 16.3, 16.4, 16.5, 16.6, 16.7_

- [x] 11. Node scripts and the build

- [x] 11.1 Implement the icon script
  - Create `scripts/icons.mjs` using only `node:zlib`, `node:fs` and `node:path`/`node:url`. Export a function that draws reception bars of rising height on a transparent RGBA background at a given size and encodes a PNG (signature, IHDR with colour type 6, IDAT via `zlib.deflateSync` with fixed options, IEND, CRC-32 computed in the script), and a function that writes `icon-16.png`, `icon-32.png`, `icon-48.png` and `icon-128.png` to a given directory (default `public/icons/`). Running the file writes the default directory. Original artwork only: no text, no third-party marks.
  - Add the `icons` script (`node scripts/icons.mjs`) to `package.json`.
  - Add `tests/scripts/icons.test.ts` writing to a temporary directory: each file has the PNG signature, IHDR of the exact size and colour type 6, valid chunk CRCs, inflatable IDAT, a transparent corner pixel and at least one opaque pixel; two runs give byte-identical files.
  - _Requirements: 18.1, 18.2, 18.3, 18.4, 18.5_

- [x] 11.2 Implement the dist check
  - Create `scripts/dist-check.mjs` using only Node built-ins. Export `checkDist(dir)` returning a list of problems, and when run as a script exit non-zero after printing them. Checks: each content bundle has no `import`/`export` statement and no `import(`; no bundle contains `eval(`, `new Function`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource` or `sendBeacon`; every file the manifest names (worker, content scripts, icons) exists; permissions equal exactly `storage` and `alarms` with no host or optional permissions.
  - Add `tests/scripts/dist-check.test.ts` with temporary fixture folders: a clean folder passes; each forbidden pattern, a missing icon, an `export` in a content bundle and an extra permission are each reported.
  - _Requirements: 16.7, 17.6_

- [x] 11.3 Implement the Vite build
  - Create `scripts/build.mjs` using Vite's JavaScript API with three passes into `dist/`: the service worker from `src/background/service-worker.ts` as one ES module file (first pass empties `dist/` and copies `public/`), then each content entry as its own self-contained IIFE bundle with all imports inlined (later passes do not empty `dist/` or copy `public/` again). Output file names match the manifest. No source maps or chunks that need runtime loading.
  - With `--watch`, run the three passes in Vite watch mode so `dist/` rebuilds on every source change. Without it, run `scripts/dist-check.mjs` after the passes and exit non-zero on any problem.
  - Add the `build` (`node scripts/build.mjs`) and `dev` (`node scripts/build.mjs --watch`) scripts to `package.json`. Keep `test` and `lint` unchanged.
  - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.6, 17.7, 17.8_

- [x] 11.4 Implement the release zip script
  - Create `scripts/zip.mjs` using only Node built-ins (`node:zlib` deflate-raw, `node:fs`, `node:path`, a CRC-32 in the script). Export a function that zips a directory's contents with paths relative to it (forward slashes) into a given file; when run as a script, zip `dist/` into `release/bad-reception-<version>.zip` with the version from `package.json`, creating `release/` if needed.
  - Add the `zip` script (`node scripts/zip.mjs`) to `package.json`.
  - Add `tests/scripts/zip.test.ts`: zip a temporary folder with a nested file, then parse the central directory and inflate each entry with `node:zlib` to confirm names at the archive root, contents and CRCs.
  - _Requirements: 17.5_

- [x] 12. Check purity and portability
  - Add `tests/background/portability.test.ts` that reads `src/background/events.ts` and `src/background/messages.ts` and fails on `chrome.`, `document`, `window`, `setTimeout`, `setInterval`, `performance`, `Date.now`, an import from `platform/`, `content/` or `popup/`, `export default` or the word `any` as a type.
  - Add `tests/platform/chrome-boundary.test.ts` that reads every file under `src/` and fails if any file outside `src/platform/` uses `chrome.`.
  - Add a test in `tests/content/shared/reading.test.ts` (or a new `tests/content/shared/index.test.ts`) that imports `settle`, `repairState`, `reduceEvent`, `validateMessage` and `buildReading` in the Node environment with no DOM or Chrome and calls each once.
  - Confirm the existing `tests/engine/index.test.ts` portability scan covers `state.ts` and `settle.ts`; extend it only if it lists files explicitly.
  - _Requirements: 15.8, 19.1, 19.2, 19.3, 19.4, 19.5_

- [x] 13. Record the work
  - Append an entry to `docs/build-log.md` for the completed task groups, in the format of the existing entries: what was added; the Effective_Time, stale-limit and focus-completion decisions; the `PageEnv` argument and the separate `service-worker.ts` and `start.ts` entry modules as deviations from the design; the structural `Sender` type kept out of `src/platform/`; the `tsconfig.json` DOM and Chrome types; any counterexamples fast-check found; and any other deviation from this spec.
  - _Requirements: 19.4_

- [x] 14. Operator verification: generate and commit the icons
  - Left for the operator to confirm. Do not mark this task complete without the operator's confirmation.
  - Run `npm run icons`, check the four PNGs in `public/icons/` look like rising reception bars, and commit them. This comes before the build task because the dist check fails when an icon named in the manifest is missing.
  - _Requirements: 18.1, 18.3, 18.4, 18.5_

- [x] 15. Operator verification: all tests pass
  - Left for the operator to confirm. Do not mark this task complete without the operator's confirmation.
  - Run `npm test` and confirm it exits clean.
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 17.7_

- [x] 16. Operator verification: lint passes
  - Left for the operator to confirm. Do not mark this task complete without the operator's confirmation.
  - Run `npm run lint` and confirm it exits clean.
  - Confirm the lint probes: a use of `chrome.storage` in a scratch file under `src/background/` is rejected; adding an import from `../platform/storage`, or a call to `Date.now()`, to `src/background/events.ts` is rejected. Delete the scratch file and revert `events.ts` afterwards.
  - _Requirements: 15.8, 19.3_

- [x] 17. Operator verification: the build succeeds
  - Left for the operator to confirm. Do not mark this task complete without the operator's confirmation.
  - Run `npm run build` and confirm it exits clean, including the dist check. Confirm `dist/` holds `manifest.json`, the worker bundle, the two content bundles and the four icons, and that `npm run zip` writes `release/bad-reception-<version>.zip`.
  - _Requirements: 17.1, 17.2, 17.3, 17.5, 17.6_

- [~] 18. Operator verification: load in Chrome and confirm tracking
  - Left for the operator to confirm. Do not mark this task complete without the operator's confirmation.
  - In Chrome 120 or later, open `chrome://extensions`, turn on Developer mode, choose "Load unpacked" and select `dist/`. Confirm there are no errors on the extension card or in the service worker console, and that the permissions shown are only storage and alarms.
  - Open YouTube home in a focused tab for about a minute, then inspect the service worker and run `chrome.storage.local.get('state')`: confirm a passive Tab_Entry and a signal below 100. Switch to an untracked tab and confirm the entry disappears and the signal rises. Confirm the YouTube and X pages look and behave exactly as without the extension.
  - Open YouTube in a focused tab again until its Tab_Entry appears, then navigate that same tab to an untracked site (for example by typing its address). Run `chrome.storage.local.get('state')` and confirm the tab's entry is gone within a second. This is the cross-site navigation case the first real-extension check found: the old document's last hidden report comes from a Departing_Document with a non-zero `frameId`.
  - _Requirements: 8.1, 8.3, 9.1, 9.9, 10.1, 10.2, 10.5, 12.2, 12.3, 14.5, 16.2, 17.1_

- [x] 19. Follow-up: signal on the toolbar icon
  - Add `src/platform/action.ts` (`Action`, `chromeAction`, `FakeAction`) and `Platform.action` (optional), filled by `chromePlatform` and `fakePlatform`.
  - Add the pure `src/background/badge.ts` (`BADGE_COLOURS`, `BADGE_OFF_TEXT`, `badgeFor`) using the popup's `displayedSignal` and `stageName`.
  - In `src/background/worker.ts`, refresh the badge after every successful write (which includes the Tick_Alarm), swallowing every action error. No manifest change.
  - Tests: `tests/platform/action.test.ts`; `tests/background/badge.test.ts` (examples, colours not Saturated_Red and legible under white text, the worker drawing the badge on install, a message and the tick, nothing after a rejected message or a failed write, errors swallowed, no adapter); `tests/background/badge.property.test.ts` (Property 15).
  - _Requirements: 15.1, 15.2, 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.7_

## Notes

- Property tests use fast-check with `numRuns: 200` (`PROPERTY_RUNS` from `tests/engine/arbitraries.ts`) and are titled with the tag **Feature: extension-shell, Property {number}: {property_text}**.
- Each property test task sits directly after the code task it tests. Properties 7 and 8 are the exceptions in file terms: they also need `validateMessage`, so they follow task 6.1.
- Property test tasks are not marked optional, to match the signal-engine and intent-detection plans.
- Chrome APIs are tested only through the in-memory fakes in `src/platform/`. Tasks 14 to 18 are for the operator to run and confirm.

- [x] 20. Follow-up: keep a weekly reception report in the stored state
  - Product owner change: the extension keeps, locally in `state`, one small record per local calendar day for the last 7 days: seconds viewed passively, seconds viewed intentionally, the number of times the signal reached zero and focus sessions completed. `StoredState` gains the optional `week` (a list of `DayRecord`), which `freshState` sets to an empty list and `repairState` repairs (missing or junk gives an empty list, bad days dropped, at most 7 days in date order, every other field unchanged). `settle` records into it where it already splits the interval: viewing seconds per part (real time, also in demo mode, split at local midnights, kept as whole milliseconds so split and whole settling add the same), one count when a part takes the signal from above 0 to 0 (on the day of the part's end), one count when a running session completes, then prunes days older than today and the six before. No new alarm, message or permission; the reducer carries `week` through its spreads.
  - New pure module `src/engine/week.ts`; changes in `state.ts`, `settle.ts`, `index.ts`. Tests: `tests/engine/week.test.ts`, `tests/engine/week.property.test.ts` (Properties W1 to W4), `storedStateArb` gains a week.
  - Rules: totals never go down as time passes within a day; the record never holds more than 7 days; time is counted exactly once (a day's seconds equal the viewing time settled in that day); a state without the record is repaired to an empty one with every other field unchanged.
  - _Requirements: 1.1, 3.1, 3.2 (weekly record; Requirement 16 below)_

- [x] 21. Follow-up: fix the lint and test failures after the weekly record and device-frame changes
  - `src/content/shared/device.ts`: declare `keysDisabled` with `let`, as `update` assigns it. `src/engine/settle.ts`: in `completeAt`, read the "was running" flag and the status after `completeIfDue` into constants, so the `'completed'` comparison is not narrowed away (TS2367).
  - Tests: add `week` to the `STATE_KEYS` lists in `tests/background/events.property.test.ts` and `messages.property.test.ts`, to the state literal in `tests/background/worker.test.ts` and to the expected state in `tests/engine/settle.test.ts`. In `tests/engine/week.test.ts` the demo-mode example was wrong, not the code: the signal reaches 0 exactly at the 25 s stale limit, so the day's record has `zeroCount: 1`.
  - _Requirements: 3.1, 3.2 (weekly record)_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1", "3"] },
    { "id": 2, "tasks": ["2.2", "4.1"] },
    { "id": 3, "tasks": ["4.2", "5.1"] },
    { "id": 4, "tasks": ["4.3", "5.2", "6.1"] },
    { "id": 5, "tasks": ["4.4", "5.3", "6.2"] },
    { "id": 6, "tasks": ["4.5", "5.4"] },
    { "id": 7, "tasks": ["5.5"] },
    { "id": 8, "tasks": ["5.6"] },
    { "id": 9, "tasks": ["5.7"] },
    { "id": 10, "tasks": ["6.3"] },
    { "id": 11, "tasks": ["7"] },
    { "id": 12, "tasks": ["8.1", "9.1", "10.2", "11.1", "11.2"] },
    { "id": 13, "tasks": ["8.2", "9.2", "9.4", "11.4"] },
    { "id": 14, "tasks": ["9.3", "9.5"] },
    { "id": 15, "tasks": ["9.6"] },
    { "id": 16, "tasks": ["10.1"] },
    { "id": 17, "tasks": ["11.3"] },
    { "id": 18, "tasks": ["12"] },
    { "id": 19, "tasks": ["13"] },
    { "id": 20, "tasks": ["14"] },
    { "id": 21, "tasks": ["15"] },
    { "id": 22, "tasks": ["16"] },
    { "id": 23, "tasks": ["17"] },
    { "id": 24, "tasks": ["18"] },
    { "id": 25, "tasks": ["19"] }
  ]
}
```
