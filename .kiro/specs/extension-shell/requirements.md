# Requirements Document

## Introduction

The extension shell turns the pure signal engine (`src/engine/`) and intent detection (`src/intent/`) into a Manifest V3 Chrome extension that loads through "Load unpacked" and tracks the signal correctly. It has no visual effects and no popup UI; those are the next two specs. It covers:

- `src/platform/`: thin adapters over the `chrome.*` APIs the extension uses (`storage.local`, `alarms`, `runtime`), plus in-memory fakes for tests.
- A pure stored-state model: the shape of the one stored state, its repair, and the Settler that brings it to a given moment. Content scripts, the service worker and the future popup all use the same Settler.
- `src/background/`: a pure Event_Reducer and Message_Validator, and the service worker that wires them to the adapters.
- The reporting and reading part of `src/content/shared/`, and the two content-script entries (YouTube and the social sites), each ending in a `mountEffects` hook that does nothing yet.
- The Vite build, `public/manifest.json`, the icon-drawing script and the release zip script.

Existing behaviour this spec builds on, by name: `advanceSignal` (one constant-context step, exact up to the 1e-9 tolerance when split), `sanitiseSignal`, `sanitiseElapsedMs`, `sanitiseContext`, `FRESH_SIGNAL` (100), `MAX_ELAPSED_MS`, `createConfig`, `validateConfig`, `DEFAULT_CONFIG`, `startFocusSession`, `completeFocusSession`, `abandonFocusSession`, `FocusSession` (`running`, `completed`, `abandoned`), `stageForSignal` and `STAGE_THRESHOLDS` from `src/engine/`; `classify`, `reduceTab`, `initialTabState`, `toViewingContext` and `TRACKED_HOSTS` from `src/intent/`.

Out of scope: every visual and audio effect, the antenna ritual, the popup UI, the try-it page and `npm run demo`.

Decisions taken where the notes were silent (reviewable):

- **Where the pure state model lives.** The Stored_State type, the State_Repairer and the Settler live in `src/engine/` (new modules, for example `state.ts` and `settle.ts`). They are pure signal logic, the content scripts and the popup must import them, and `src/engine/` already has the lint rules that forbid Chrome, DOM and clock access. The Event_Reducer and the Message_Validator are also pure but are used only by the service worker, so they live in `src/background/`.
- **Effective time.** Time never runs backwards in the stored state. Every event and every projection uses Effective_Time, which is the later of the event's clock reading and the stored `settledAtMs`. If the system clock moves back, no time passes, so the signal neither drains nor refills, until the clock catches up.
- **Stale limit.** A Tab_Entry counts as viewing from the stored `settledAtMs` until 25000 ms after its `lastReportMs`. The 25 s limit and the 10 s heartbeat are real time and are not scaled by demo mode.
- **Focus completion time.** A session completes at its end time, inside the settled interval. The Settler applies the viewing or away steps before the end time, then the bonus, then the steps after it. Because content scripts use the same Settler, the screen shows the bonus as soon as the end time passes, even though Chrome may fire the Focus_Alarm later (Chrome 120 delays alarms under 30 s, and the demo session is 25 s).
- **What abandons a session.** Only a Viewing report received during the session, or a cancel message, abandons it. Viewing time left over from a report made before the session started still drains the signal, but does not abandon the session.
- **Demo-mode focus length.** `lengthMs` is fixed when the session starts: the configured length divided by the demo multiplier if demo mode is on at that moment, otherwise unchanged. Turning demo mode on or off later does not change a running session. The engine's `startFocusSession` is called with an Active_Config whose `focusSessionMinutes` has already been divided.
- **Last session kept.** The stored `focus` field holds the most recent session (running, completed or abandoned) or `null`, so the popup can show the last result. Starting a session while one is running is ignored.
- **Rate overrides.** A settings change that includes `rateOverrides` replaces the stored overrides as a whole (an empty object resets to the defaults). The change is applied only if `createConfig` of the new overrides passes `validateConfig`; otherwise the whole message is ignored. Stored overrides that fail validation are dropped during repair.
- **Senders.** A page report is accepted only from a content script in a tab (`sender.tab.id` a safe integer of 0 or more, `frameId` a safe integer of 0 or more) that is either the tab's active top document (`frameId` 0, Document_Lifecycle `active`) or a Departing_Document, whose report always counts as not viewing (Requirement 9.1, 9.9, 9.10). Control messages (get state, start focus, cancel focus, change settings, set signal) are accepted only from the extension's own pages: `sender.id` equals the extension id and `sender.tab` is absent. Everything else is ignored.
- **Message strictness.** A message is valid only if it is a plain object whose `type` is known and whose fields are exactly the fields that type defines, with values of the right type. Extra fields make it malformed. A malformed or ignored message gets the response `{ ok: false }` and changes nothing.
- **Get state writes.** A get-state message is an event like any other: the Service_Worker settles, writes the settled state, and responds with it.
- **Storage layout.** The Stored_State is kept under one key, `state`, in `chrome.storage.local`, with a `version` field (1 for this spec).
- **Tab entries are pruned** when their viewing window has ended at or before the settled time, so the stored map stays small. Closed tabs are not detected with `chrome.tabs.onRemoved`; the stale limit removes them within 25 s.
- **Reading cadence.** Content scripts recompute the Signal_Reading every 250 ms while the document is visible, and pause the timer while hidden. The same timer checks for in-page URL changes, so a navigation is reported within 1 s.
- **Stage progress.** "How far through the stage" is a number from 0 to 1: 0 at the stage's upper (better) bound and rising to 1 as the signal falls to the lower bound. Stage 5 (signal exactly 0) has progress 0.
- **The `mountEffects` hook** receives the Mode, the current Classification, the current Signal_Reading, the effect settings (calm effects, mute effects sound) and a way to subscribe to changes. It returns an optional cleanup function. This spec's hook does nothing.
- **Match patterns.** Content scripts match `*://<host>/*` for exactly the hosts in `TRACKED_HOSTS`, in the top frame only, at `document_idle`. No `host_permissions` key is needed for content scripts.
- **Action.** The manifest declares an `action` with the icons and the title "Bad Reception" but no popup page; the popup spec adds `default_popup`.
- **Release zip.** `npm run zip` writes `release/bad-reception-<version>.zip` with a dependency-free Node script. `release/` is git-ignored.
- **Build check.** `npm run build` ends with a dependency-free Node check of `dist/` (Requirement 17.6), so a bad bundle fails the build instead of failing in Chrome.
- **Chrome access only in `src/platform/`.** The lint step fails if any module outside `src/platform/` uses the `chrome` global, so background and content code reach Chrome only through adapters.
- **Two-step settling (correction).** Requirement 3.7 is limited to finite clock readings, because a non-finite reading lets no time pass, and requires the Tolerance for `signal` only inside the Exact_Clock_Range, because elsewhere the extra split's subtractions can round by more than the Tolerance once scaled by the demo multiplier.
- **Departing documents (correction).** Loading the built extension in Chromium 159 showed that navigating a tab from a YouTube page to an untracked site (example.org) left the tab's Tab_Entry in place, so the signal kept draining until the 25 s Stale_Limit. During a cross-site navigation Chrome has already swapped the tab's top frame, so the old document's last hidden reports arrive with a non-zero `frameId` and a Document_Lifecycle of `pending_deletion`, and the earlier top-frame-only rule rejected them. Requirement 9.1 now also accepts a report from a Departing_Document, and Requirement 9.9 makes such a report always count as not viewing, so it can only remove that tab's Tab_Entry and never add or refresh one. This is safe because removing a Tab_Entry never lowers the signal (Requirement 10.4). Reports from `prerender` documents and from active frames other than the top frame are still rejected (Requirement 9.10).
- **Tolerance on the comparison criteria (correction).** Requirements 4.5 and 10.4 compare signals from differently split histories, so like Requirement 3.7 they hold within the Tolerance and only when the times they list lie in the Exact_Clock_Range. Requirements 3.7, 4.5 and 10.4 list the end (`startedAtMs + lengthMs`) of the focus session whenever there is one, whatever its status.
- **Phone window (amendment, device-frame Requirements 13 and 14).** The settings gain `phoneWindow`, on by default and repaired to on when missing or not a boolean. A content script on Instagram or X may send one more message, the Phone_Window_Request `{ type: 'phone-window', availHeight }`, which the worker answers by moving that tab into its own phone-sized `popup` window through a new windows adapter over `chrome.windows` (no permission needed). It is validated beside the other messages by its own function, changes no Stored_State and writes nothing. Requirements 1.3, 2.1, 2.8, 9.3, 9.4 and 15.1 are amended where they stand.
- **Toolbar badge (amendment).** The Service_Worker shows the signal on the toolbar icon as the Toolbar_Badge (Requirement 20), through a new action adapter over `chrome.action` `setBadgeText`, `setBadgeBackgroundColor` and `setTitle`, which need no permission. The badge uses the popup's Displayed_Signal rule, so the icon and the popup always show the same number, and reads "OFF" at exactly 0. It is drawn after every write of the Stored_State; the Tick_Alarm writes every 30 s, so the badge is never more than 30 s behind while the browser runs. Requirement 15.1 is amended where it stands.

## Glossary

- **Extension**: the built Chrome extension in `dist/`.
- **Service_Worker**: the Manifest V3 background service worker, `src/background/`.
- **Content_Script**: one of the two content-script bundles: the YouTube one (Mode `tv`) or the social one (Mode `phone`, for x.com, twitter.com and instagram.com).
- **Platform_Adapter**: a module in `src/platform/` that wraps one `chrome.*` API behind a small TypeScript interface.
- **Fake**: an in-memory implementation of a Platform_Adapter interface in `src/platform/`, for tests.
- **Stored_State**: the one plain-data object kept in `chrome.storage.local` under the key `state`, with the fields in Requirement 1.
- **Tab_Entry**: the record in the Stored_State for one tab currently counted as viewing: its context (`passive` or `intentional`) and `lastReportMs`.
- **Stale_Limit**: 25000 milliseconds of real time.
- **Toolbar_Badge**: the text, background colour and title of the extension's toolbar icon, computed by a pure function from a settled Stored_State (Requirement 20).
- **Heartbeat_Interval**: 10000 milliseconds of real time.
- **Viewing_Window**: for a Tab_Entry being settled from `settledAtMs` to Effective_Time T, the interval from `settledAtMs` up to the earlier of T and `lastReportMs + Stale_Limit`. Empty when that bound is at or before `settledAtMs`.
- **Combined_Context**: at a moment in time, `passive` if any Tab_Entry whose Viewing_Window contains that moment is `passive`; otherwise `intentional` if any is `intentional`; otherwise `away`.
- **Effective_Time**: for an event or projection with clock reading `nowMs`, the larger of `nowMs` and the Stored_State's `settledAtMs`. A non-finite `nowMs` counts as `settledAtMs`.
- **Active_Config**: `createConfig(settings.rateOverrides)` when that passes `validateConfig`, otherwise `DEFAULT_CONFIG`.
- **Settler**: the pure function in `src/engine/` that takes a Stored_State and a clock reading and returns the Stored_State settled to the Effective_Time.
- **State_Repairer**: the pure function in `src/engine/` that turns any value read from storage into a valid Stored_State.
- **Event_Reducer**: the pure function in `src/background/` that takes a valid Stored_State, one Event and a clock reading, and returns the next Stored_State and the response for the Event.
- **Event**: one input to the Event_Reducer: a Page_Report, a control message, a Tick_Alarm or a Focus_Alarm.
- **Message_Validator**: the pure function in `src/background/` that turns an incoming message and its sender into an Event, or rejects it.
- **Document_Lifecycle**: the `documentLifecycle` field Chrome puts on a message sender: `prerender`, `active`, `cached` or `pending_deletion`. A missing or undefined field is treated as `active`.
- **Departing_Document**: a sender whose Document_Lifecycle is `pending_deletion` or `cached`, that is, a document being unloaded or put in the back-forward cache. Because the manifest injects the Content_Scripts in the top frame only (`all_frames` false) and the Extension accepts no external messages, a Departing_Document that sends a Page_Report is the tab's former top document.
- **Page_Report**: a message from a Content_Script: `{ type: 'report', intent, visible }`, where `intent` is `passive`, `intentional` or `untracked` and `visible` is a boolean.
- **Viewing report**: a Page_Report with `visible` true and `intent` `passive` or `intentional`.
- **Control_Message**: one of `{ type: 'get-state' }`, `{ type: 'start-focus' }`, `{ type: 'cancel-focus' }`, `{ type: 'update-settings', settings }` and `{ type: 'set-signal', signal }`.
- **Tick_Alarm**: the repeating `chrome.alarms` alarm named `tick`, every 0.5 minutes.
- **Focus_Alarm**: the one-shot `chrome.alarms` alarm named `focus-end`, set for the running session's end time.
- **Session_End**: `startedAtMs + lengthMs` of a running focus session.
- **Signal_Reading**: plain data for effects: the signal, its Stage from `stageForSignal`, and the stage progress from 0 to 1.
- **Reading_Source**: the object in `src/content/shared/` that holds the Content_Script's current Signal_Reading and notifies subscribers.
- **Effects_Hook**: the function `mountEffects` that each Content_Script calls once with the Reading_Source. Empty in this spec.
- **Tolerance**: the engine's absolute floating-point tolerance, 1e-9.
- **Exact_Clock_Range**: times from 2^40 ms (1 099 511 627 776 ms, about November 2004) up to but not including 2^41 ms (about September 2039), which contains every real `Date.now()` reading of this era. The doubles in this one binade all have the same spacing, 2^-12 ms, so the difference of any two of them is computed exactly; outside the range, subtracting times of very different size can round.
- **Build**: `npm run build`, producing `dist/`.
- **Icon_Script**: the dependency-free Node script that draws the icon PNGs into `public/icons/`.
- **Zip_Script**: the dependency-free Node script behind `npm run zip`.
- **Dist_Check**: the dependency-free Node script that inspects `dist/` at the end of the Build.

## Requirements

### Requirement 1: Stored state

**User Story:** As the service-worker author, I want one stored object that holds everything the signal depends on, so that any event can be handled from storage alone.

#### Acceptance Criteria

1. THE Stored_State SHALL hold exactly these fields: `version` (the number 1), `signal` (a finite number from 0 to 100), `settledAtMs` (a finite number), `tabs` (a plain object mapping a tab id written as a decimal string to a Tab_Entry), `focus` (a `FocusSession` or `null`) and `settings`.
2. THE Tab_Entry SHALL hold exactly `context` (`passive` or `intentional`) and `lastReportMs` (a finite number no greater than the Stored_State's `settledAtMs`).
3. THE `settings` field SHALL hold exactly `demoMode` (boolean), `calmEffects` (boolean), `muteEffectsSound` (boolean), `phoneWindow` (boolean, device-frame Requirement 14) and `rateOverrides` (a plain object holding zero or more `EngineConfig` fields, each a finite number, such that `createConfig` of it passes `validateConfig`).
4. THE Stored_State SHALL contain only plain objects, strings, finite numbers, booleans and `null`, so that it survives `structuredClone` and a `JSON.stringify` and `JSON.parse` round trip unchanged.
5. THE Service_Worker SHALL keep the Stored_State in `chrome.storage.local` under the single key `state`.

### Requirement 2: Repairing stored state

**User Story:** As a user, I want the extension to keep working after a crash, an update or corrupted storage, so that a bad stored value can never stop tracking or throw.

#### Acceptance Criteria

1. WHEN the value under `state` is missing, THE State_Repairer SHALL return a fresh Stored_State with `signal` 100 (`FRESH_SIGNAL`), `settledAtMs` equal to the given clock reading, no Tab_Entries, `focus` `null`, `demoMode`, `calmEffects` and `muteEffectsSound` false, `phoneWindow` true, and empty `rateOverrides`.
2. IF the value under `state` is not a plain object, THEN THE State_Repairer SHALL return the fresh Stored_State of criterion 1.
3. IF the `signal` field is not a number, THEN THE State_Repairer SHALL use 100; IF it is a number, THEN THE State_Repairer SHALL use `sanitiseSignal` of it.
4. IF the `settledAtMs` field is not a finite number, THEN THE State_Repairer SHALL use the given clock reading.
5. IF a Tab_Entry has a key that is not a decimal non-negative integer, a context other than `passive` or `intentional`, or a `lastReportMs` that is not finite, THEN THE State_Repairer SHALL drop that Tab_Entry and keep the others.
6. IF a Tab_Entry's `lastReportMs` is greater than the repaired `settledAtMs`, THEN THE State_Repairer SHALL set it to the repaired `settledAtMs`.
7. IF the `focus` field is not a valid `FocusSession` with a known `status` and finite `startedAtMs` and a finite `lengthMs` greater than 0, THEN THE State_Repairer SHALL use `null`.
8. IF a settings flag is not a boolean, THEN THE State_Repairer SHALL use false for that flag, except `phoneWindow`, for which it SHALL use true (so a state written before the setting existed gets it on and keeps every other field).
9. IF `rateOverrides` is not a plain object, holds a field that is not an `EngineConfig` field or not a finite number, or gives an `EngineConfig` that fails `validateConfig`, THEN THE State_Repairer SHALL use empty `rateOverrides`.
10. WHEN the value has a missing or different `version`, or extra fields, THE State_Repairer SHALL repair each known field by criteria 3 to 9, drop unknown fields and set `version` to 1.
11. THE State_Repairer SHALL never throw for any input value and any clock reading, and SHALL always return a Stored_State that satisfies Requirement 1.
12. WHEN the input is already a valid Stored_State, THE State_Repairer SHALL return an equal Stored_State (repair is idempotent).

### Requirement 3: Settling the state

**User Story:** As a maintainer, I want one pure function that brings the stored state to any moment, so that the service worker, the content scripts and the popup always compute the same signal.

#### Acceptance Criteria

1. THE Settler SHALL take a Stored_State and a clock reading, and SHALL return a new Stored_State whose `settledAtMs` equals the Effective_Time.
2. THE Settler SHALL divide the interval from the input `settledAtMs` to the Effective_Time at every moment where the Combined_Context changes and at the Session_End of a running session, and SHALL apply `advanceSignal` once per part in order, with that part's Combined_Context converted to a `ViewingContext`, the part's length as `elapsedMs`, `settings.demoMode` as `demoMode` and the Active_Config.
3. WHEN the Effective_Time equals the input `settledAtMs`, THE Settler SHALL return a Stored_State equal to the input, apart from the removal of Tab_Entries under criterion 4 and the late completion of Requirement 6.8.
4. THE Settler SHALL remove every Tab_Entry whose `lastReportMs + Stale_Limit` is at or before the Effective_Time, and SHALL keep the others unchanged.
5. THE Settler SHALL leave `settings` unchanged.
6. THE Settler SHALL return a Stored_State whose `signal` is a finite number from 0 to 100.
7. FOR ALL valid Stored_States S and finite clock readings t1 ≤ t2, settling S to t1 and then the result to t2 SHALL give a Stored_State whose every field other than `signal` exactly equals the same field of S settled to t2, and WHEN the input `settledAtMs`, every Tab_Entry's `lastReportMs + Stale_Limit`, the end (`startedAtMs + lengthMs`) of the focus session, if there is one, t1 and t2 all lie in the Exact_Clock_Range, the two `signal` values SHALL be equal within the Tolerance. Outside the Exact_Clock_Range the two `signal` values agree only approximately, and agreement within the Tolerance is not guaranteed.
8. THE Settler SHALL compute its result from its arguments only, SHALL keep no state between calls, and SHALL use no Chrome API, DOM, storage, timer or clock.
9. THE Settler SHALL never throw for any valid Stored_State and any number, including NaN and infinities, as the clock reading.

### Requirement 4: Viewing tabs and the combined context

**User Story:** As a user with several tabs open, I want the worst kind of viewing to decide the drain, so that keeping a deliberate video open does not excuse a feed in another tab.

#### Acceptance Criteria

1. WHILE at least one Tab_Entry's Viewing_Window contains a moment and one of those Tab_Entries is `passive`, THE Settler SHALL use context `passive` for that moment.
2. WHILE at least one Tab_Entry's Viewing_Window contains a moment and none of those Tab_Entries is `passive`, THE Settler SHALL use context `intentional` for that moment.
3. WHILE no Tab_Entry's Viewing_Window contains a moment, THE Settler SHALL use context `away` for that moment.
4. WHEN the Stored_State has no Tab_Entries, THE Settler SHALL return a `signal` greater than or equal to the input `signal`.
5. FOR ALL valid Stored_States S and clock readings t, adding one `passive` Tab_Entry to S (for a tab id S does not already have, with any `lastReportMs` no greater than `settledAtMs`) SHALL give a settled `signal` less than or equal to the settled `signal` of S without that Tab_Entry plus the Tolerance, WHEN the `settledAtMs` of S, every Tab_Entry's `lastReportMs + Stale_Limit` (including the added one), the end (`startedAtMs + lengthMs`) of the focus session, if there is one, and t (if finite) all lie in the Exact_Clock_Range. Outside the Exact_Clock_Range the comparison holds only approximately, and holding within the Tolerance is not guaranteed.
6. FOR ALL valid Stored_States, the Settler SHALL give the same result whatever the order in which the Tab_Entries are listed.

### Requirement 5: Stale tabs

**User Story:** As a user whose browser crashed or whose laptop slept on a feed, I want draining to stop shortly after my tab went silent, so that I do not come back to a dead signal I did not earn.

#### Acceptance Criteria

1. THE Settler SHALL count a Tab_Entry as viewing only within its Viewing_Window, which ends no later than `lastReportMs + Stale_Limit`.
2. WHEN the Effective_Time is later than `lastReportMs + Stale_Limit` for every Tab_Entry, THE Settler SHALL apply context `away` from the latest Viewing_Window end to the Effective_Time.
3. FOR ALL valid Stored_States whose only Tab_Entry has `lastReportMs` L, and every Effective_Time T, the total time the Settler applies a viewing context SHALL equal max(0, min(T, L + Stale_Limit) − `settledAtMs`), however large T is.
4. THE Stale_Limit and the Heartbeat_Interval SHALL be real time and SHALL NOT be scaled by demo mode.

### Requirement 6: Focus sessions in the extension

**User Story:** As a user, I want a finished focus session to restore my signal exactly once and any return to a tracked site during it to cancel the bonus, so that the reward is earned.

#### Acceptance Criteria

1. WHEN a `start-focus` Control_Message is handled and `focus` is not a running session, THE Event_Reducer SHALL settle the state and store a running session from `startFocusSession` at the Effective_Time.
2. WHERE demo mode is on when a session starts, THE Event_Reducer SHALL give the session a `lengthMs` equal to the Active_Config's `focusSessionMinutes` × 60000 divided by its `demoMultiplier`.
3. WHERE demo mode is off when a session starts, THE Event_Reducer SHALL give the session a `lengthMs` equal to the Active_Config's `focusSessionMinutes` × 60000.
4. IF a `start-focus` Control_Message is handled while `focus` is a running session, THEN THE Event_Reducer SHALL leave `focus` unchanged.
5. WHEN a `cancel-focus` Control_Message is handled while `focus` is a running session, THE Event_Reducer SHALL settle the state and replace `focus` with the result of `abandonFocusSession`, leaving the signal as settled.
6. WHEN a Viewing report is handled while `focus` is still a running session after settling, THE Event_Reducer SHALL replace `focus` with the result of `abandonFocusSession`, and no bonus SHALL be applied for that session.
7. WHEN the Settler settles across a Session_End of a running session, THE Settler SHALL apply the steps before the Session_End, then replace `focus` and `signal` with the result of `completeFocusSession` at the Session_End with the Active_Config, then apply the steps after it.
8. IF a running session's Session_End is before the input `settledAtMs`, THEN THE Settler SHALL complete the session at the input `settledAtMs`.
9. THE Extension SHALL apply the focus bonus at most once per session, whichever of the Focus_Alarm, the Tick_Alarm, a Page_Report or a Control_Message is handled first after the Session_End.
10. FOR ALL Event sequences, a session for which a Viewing report was handled between its start and its Session_End SHALL end `abandoned` and SHALL add no bonus.
11. WHILE `focus` is a running session, THE Service_Worker SHALL keep a Focus_Alarm set for its Session_End.
12. WHILE `focus` is not a running session, THE Service_Worker SHALL clear the Focus_Alarm.

### Requirement 7: Handling events without memory

**User Story:** As a user, I want the signal to stay correct however often Chrome stops the service worker, so that nothing depends on the worker staying alive.

#### Acceptance Criteria

1. WHEN the Service_Worker receives an Event, THE Service_Worker SHALL read `state` from `chrome.storage.local`, repair it with the State_Repairer, pass it to the Event_Reducer with the current clock reading, write the result to `chrome.storage.local` under `state`, and then send the response.
2. THE Event_Reducer SHALL settle the Stored_State to the Effective_Time before applying the Event.
3. THE Service_Worker SHALL hold no Stored_State, signal, tab or session value in memory between Events.
4. WHILE one Event is being handled, THE Service_Worker SHALL queue later Events and handle them one at a time in the order received, so that no write is lost.
5. THE Service_Worker SHALL register its `runtime.onMessage`, `alarms.onAlarm`, `runtime.onInstalled` and `runtime.onStartup` listeners synchronously when the worker script first runs.
6. THE Event_Reducer SHALL compute its result from its arguments only and SHALL use no Chrome API, DOM, storage, timer or clock.
7. FOR ALL valid Stored_States, Event sequences and non-decreasing clock readings, replaying the same Events with the same readings from the same Stored_State SHALL give the same final Stored_State.
8. FOR ALL Event sequences from any valid Stored_State, every Stored_State the Event_Reducer returns SHALL have a `signal` from 0 to 100 and SHALL satisfy Requirement 1.
9. IF reading or writing `chrome.storage.local` fails, THEN THE Service_Worker SHALL drop that Event, respond `{ ok: false }` where a response is expected, and continue handling later Events.

### Requirement 8: Install, startup and the periodic tick

**User Story:** As a user, I want the stored signal to stay fresh and the first install to start clear, so that what I see is never far behind what I did.

#### Acceptance Criteria

1. WHEN the Extension is installed and no `state` is stored, THE Service_Worker SHALL write the fresh Stored_State of Requirement 2.1.
2. WHEN the Extension is updated or Chrome starts and a `state` is stored, THE Service_Worker SHALL repair and settle it and keep its signal, tabs, focus and settings.
3. WHEN the Service_Worker handles `runtime.onInstalled` or `runtime.onStartup`, THE Service_Worker SHALL create the Tick_Alarm with a period of 0.5 minutes if it does not exist.
4. WHEN the Tick_Alarm fires, THE Service_Worker SHALL handle it as an Event that only settles the Stored_State.
5. WHEN the Focus_Alarm fires, THE Service_Worker SHALL handle it as an Event that only settles the Stored_State.
6. IF an alarm with any other name fires, THEN THE Service_Worker SHALL ignore it.

### Requirement 9: Message validation

**User Story:** As a user, I want the extension to ignore anything it does not expect, so that a broken page or a stray message cannot change my signal.

#### Acceptance Criteria

1. THE Message_Validator SHALL accept a Page_Report only when the sender has a tab whose id is a safe integer of 0 or more, the sender's `frameId` is a safe integer of 0 or more, and either the sender's `frameId` is 0 and its Document_Lifecycle is `active`, or the sender is a Departing_Document (with any `frameId`).
2. THE Message_Validator SHALL accept a Control_Message only when the sender's `id` equals the Extension's id and the sender has no tab.
3. THE Message_Validator SHALL accept a message only when it is a plain object whose `type` is one of `report`, `get-state`, `start-focus`, `cancel-focus`, `update-settings` or `set-signal`, and whose other fields are exactly the fields that type defines, with values of the defined types. The Phone_Window_Request (`phone-window`) is validated by its own function under the same rules of strictness (device-frame Requirement 13).
4. THE Message_Validator SHALL accept `update-settings` only when `settings` is a plain object holding one or more of `demoMode`, `calmEffects`, `muteEffectsSound` and `phoneWindow` as booleans and `rateOverrides` as a plain object of `EngineConfig` fields with finite numbers.
5. THE Message_Validator SHALL accept `set-signal` only when `signal` is a finite number from 0 to 100.
6. IF a message is rejected by the Message_Validator, THEN THE Service_Worker SHALL leave the Stored_State unchanged and respond `{ ok: false }`.
7. THE Message_Validator SHALL never throw for any message value and any sender value.
8. WHEN a message is accepted, THE Service_Worker SHALL respond `{ ok: true, state }` with the Stored_State after the Event.
9. WHEN the Message_Validator accepts a Page_Report from a Departing_Document, THE Message_Validator SHALL produce the report Event with `visible` false, whatever `visible` value the message holds.
10. IF a Page_Report's sender has a non-zero `frameId` and a Document_Lifecycle of `active`, has a Document_Lifecycle of `prerender`, or has a `documentLifecycle` field that is present and is not one of the strings `prerender`, `active`, `cached` or `pending_deletion`, THEN THE Message_Validator SHALL reject the Page_Report.

### Requirement 10: Page reports

**User Story:** As a user, I want only the tab I am actually looking at to count, so that a tracked site in a background tab or minimised window does not drain my signal.

#### Acceptance Criteria

1. WHEN a Viewing report is handled, THE Event_Reducer SHALL set the sender tab's Tab_Entry to the report's intent as context and the Effective_Time as `lastReportMs`.
2. WHEN a Page_Report with `visible` false or `intent` `untracked` is handled, THE Event_Reducer SHALL remove the sender tab's Tab_Entry if there is one.
3. THE Event_Reducer SHALL change only the sender tab's Tab_Entry when handling a Page_Report, apart from the pruning of Requirement 3.4 and the focus abandonment of Requirement 6.6.
4. FOR ALL valid Stored_States and later clock readings t, handling a Page_Report with `visible` false and then settling to t SHALL give a `signal` greater than or equal to settling the same Stored_State to t without that report minus the Tolerance, WHEN `settledAtMs`, the report's Effective_Time, t, every Tab_Entry's `lastReportMs` and `lastReportMs + Stale_Limit`, and the `startedAtMs` and end (`startedAtMs + lengthMs`) of the focus session, if there is one, all lie in the Exact_Clock_Range. Outside the Exact_Clock_Range the comparison holds only approximately, and holding within the Tolerance is not guaranteed.
5. WHEN the Service_Worker handles a Page_Report accepted from a Departing_Document, THE Service_Worker SHALL remove the sender tab's Tab_Entry if there is one, and SHALL add or refresh no Tab_Entry.

### Requirement 10A: The weekly reception report (task 20)

**User Story:** As the user, I want to see how the week went, kept on this computer only.

#### Acceptance Criteria

1. THE Stored_State SHALL hold `week`: one record per local calendar day (`day` as `YYYY-MM-DD`, `passiveSeconds`, `intentionalSeconds`, `zeroCount`, `focusCount`), in date order, at most 7 days; `freshState` gives an empty one and `repairState` gives an empty one when it is missing or not a list, drops bad days, keeps at most 7 and changes no other field.
2. THE Settler SHALL add, for each part of the settled interval, the real time of a viewing part (also in demo mode) to the passive or intentional seconds of each local day it covers, split at local midnights, so every moment is counted once; add one to `zeroCount` when a part takes the signal from above 0 to 0; add one to `focusCount` when a running session completes; and drop days older than today and the six days before it. It SHALL use no new alarm, message or permission, and splitting a settle at any moment SHALL add the same totals as settling whole.
3. NO total in a surviving day SHALL ever go down as time passes.

### Requirement 11: Popup commands and settings

**User Story:** As the popup author, I want a small fixed set of commands, so that the popup can show and change the state without touching storage itself.

#### Acceptance Criteria

1. WHEN a `get-state` Control_Message is handled, THE Event_Reducer SHALL settle the Stored_State and make no other change.
2. WHEN an `update-settings` Control_Message is handled, THE Event_Reducer SHALL settle the Stored_State with the old settings first and then set each settings field the message holds, keeping the fields it does not hold.
3. WHEN an `update-settings` Control_Message holds `rateOverrides`, THE Event_Reducer SHALL replace the stored `rateOverrides` with the message's value as a whole.
4. IF the `rateOverrides` in an `update-settings` Control_Message give an `EngineConfig` that fails `validateConfig` after `createConfig`, THEN THE Event_Reducer SHALL leave the Stored_State as settled and apply none of the message's settings.
5. WHERE demo mode is on, WHEN a `set-signal` Control_Message is handled, THE Event_Reducer SHALL settle the Stored_State and then set `signal` to the message's value.
6. IF a `set-signal` Control_Message is handled while demo mode is off, THEN THE Event_Reducer SHALL leave the Stored_State as settled with its signal unchanged.
7. WHEN a setting changes, THE Event_Reducer SHALL leave a running session's `lengthMs` unchanged.

### Requirement 12: Content script reporting

**User Story:** As a user, I want the extension to know what kind of page I am on as I move around these single-page sites, so that drift drains fast and deliberate viewing drains slowly.

#### Acceptance Criteria

1. THE Content_Script SHALL keep a `TabState` from `initialTabState` and feed it each URL the top-level document shows with `reduceTab`.
2. THE Content_Script SHALL compute `visible` from `document.visibilityState` being `visible`, and SHALL NOT use window focus, so that opening the popup does not count as leaving.
3. WHEN the Content_Script starts, THE Content_Script SHALL send a Page_Report with the current Classification's intent and `visible`.
4. WHEN the top-level document's URL changes without a page load, THE Content_Script SHALL update its `TabState` and send a Page_Report within 1000 ms while the document is visible.
5. WHEN `document.visibilityState` changes, THE Content_Script SHALL check the URL, update its `TabState` and send a Page_Report.
6. WHEN the page fires `pagehide`, THE Content_Script SHALL send a Page_Report with `visible` false.
7. WHEN the page fires `pageshow` after being restored from the back-forward cache, THE Content_Script SHALL send a Page_Report with the current intent and `visible`.
8. WHILE the document is visible, THE Content_Script SHALL send a Page_Report every Heartbeat_Interval.
9. WHILE the document is hidden, THE Content_Script SHALL send no heartbeat.
10. IF sending a message fails because the extension context is invalid, THEN THE Content_Script SHALL stop all its timers and listeners, call the cleanup function returned by the Effects_Hook, and raise no uncaught error.
11. IF sending a message fails for any other reason, THEN THE Content_Script SHALL drop that report and continue.

### Requirement 13: Live signal reading for effects

**User Story:** As an effects author, I want a smooth live reading that always matches the stored signal, so that the screen and the popup never disagree.

#### Acceptance Criteria

1. THE Content_Script SHALL read `state` directly from `chrome.storage.local` when it starts and WHEN `chrome.storage.onChanged` reports a change to `state` in the `local` area, and SHALL repair the value with the State_Repairer.
2. THE Content_Script SHALL compute the Signal_Reading signal as the `signal` of the Settler applied to the last read Stored_State and the current clock reading.
3. FOR ALL valid Stored_States and clock readings, the Signal_Reading signal SHALL equal the `signal` the Service_Worker would store if it settled the same Stored_State at the same clock reading.
4. WHILE the document is visible, THE Reading_Source SHALL recompute the Signal_Reading every 250 ms and notify subscribers.
5. WHILE the document is hidden, THE Reading_Source SHALL stop its timer and recompute once WHEN the document becomes visible.
6. THE Signal_Reading SHALL hold `signal`, `stage` equal to `stageForSignal(signal)`, and `stageProgress`.
7. THE Signal_Reading's `stageProgress` SHALL equal (upper − signal) / (upper − lower), where upper and lower are the stage's bounds from `STAGE_THRESHOLDS` (100 and 80 for stage 0, 20 and 0 for stage 4), and SHALL be 0 for stage 5.
8. THE Signal_Reading's `stageProgress` SHALL be a number from 0 to 1 that does not decrease as the signal falls within one stage.
9. THE function that builds a Signal_Reading from a Stored_State and a clock reading SHALL be pure and SHALL live in `src/content/shared/`.
10. THE Service_Worker SHALL send no messages to tabs.

### Requirement 14: Content script entries and the effects hook

**User Story:** As the effects-spec author, I want a ready entry point in each content script, so that adding TV and phone mode needs no change to tracking.

#### Acceptance Criteria

1. THE Extension SHALL have one Content_Script entry for the YouTube hosts in `TRACKED_HOSTS` and one for the x.com, twitter.com and instagram.com hosts.
2. WHEN a Content_Script starts, THE Content_Script SHALL call its Effects_Hook once with the Mode (`tv` or `phone`) and the Reading_Source.
3. THE Reading_Source SHALL give the Effects_Hook the current Signal_Reading, the current Classification, the `calmEffects` and `muteEffectsSound` settings, and a subscribe function that returns an unsubscribe function.
4. THE Effects_Hook in this spec SHALL add no DOM nodes, styles or listeners to the page and SHALL return a cleanup function that does nothing.
5. THE Content_Script SHALL leave the host page's DOM, styles and behaviour unchanged.

### Requirement 15: Platform adapters and fakes

**User Story:** As a developer, I want all Chrome access behind small interfaces with in-memory fakes, so that the background and content logic can be tested in plain Vitest.

#### Acceptance Criteria

1. THE Platform_Adapters SHALL wrap exactly the Chrome APIs the Extension uses: `chrome.storage.local` get, set and `onChanged`; `chrome.alarms` create, get, clear and `onAlarm`; and `chrome.runtime` `id`, `sendMessage`, `onMessage`, `onInstalled` and `onStartup`; and, since device-frame Requirement 13, `chrome.windows` `get` and `create`; and, since Requirement 20, `chrome.action` `setBadgeText`, `setBadgeBackgroundColor` and `setTitle`.
2. THE Extension SHALL provide a Fake for each Platform_Adapter interface, holding its data in memory.
3. WHEN a value is set in the storage Fake, THE storage Fake SHALL notify `onChanged` listeners with the old and new values, as `chrome.storage.onChanged` does.
4. THE alarms Fake SHALL let a test fire an alarm by name.
5. THE runtime Fake SHALL let a test deliver a message with a given sender and receive the response.
6. THE storage Fake SHALL let a test make the next read or write fail.
7. THE Service_Worker and Content_Script logic SHALL receive the Platform_Adapters as arguments, so that tests can run the same code with the Fakes in a Node environment without a DOM or Chrome.
8. THE lint step SHALL fail if any module outside `src/platform/` uses the `chrome` global.

### Requirement 16: Manifest and permissions

**User Story:** As a user, I want the extension to ask for as little as possible, so that I can trust it with my browsing.

#### Acceptance Criteria

1. THE `public/manifest.json` SHALL declare `manifest_version` 3, the name "Bad Reception", the version from `package.json`, and `minimum_chrome_version` "120".
2. THE manifest SHALL declare the permissions `storage` and `alarms` and no other permission, no `host_permissions`, no `optional_permissions` and no `optional_host_permissions`.
3. THE manifest SHALL declare the Service_Worker as `background.service_worker` with `type` `module`.
4. THE manifest SHALL declare the two Content_Script entries with `matches` of `*://<host>/*` for exactly the hosts in `TRACKED_HOSTS` that belong to each entry, `all_frames` false and `run_at` `document_idle`.
5. THE manifest SHALL declare icons and `action.default_icon` at 16, 32, 48 and 128 pixels, and an `action.default_title` of "Bad Reception".
6. THE manifest SHALL declare no `externally_connectable`, no `web_accessible_resources` and no `content_security_policy` that loosens the Manifest V3 default.
7. THE Extension SHALL make no network requests and SHALL contain no remotely hosted code, `eval` or `new Function`.

### Requirement 17: Build

**User Story:** As the operator, I want one command that produces a folder Chrome loads, so that building and releasing are repeatable.

#### Acceptance Criteria

1. WHEN `npm run build` is run, THE Build SHALL use Vite to write `dist/` holding `manifest.json`, the Service_Worker bundle, the two Content_Script bundles and the icons, such that Chrome 120 loads `dist/` through "Load unpacked" without errors.
2. THE Build SHALL produce the Service_Worker as one ES module file.
3. THE Build SHALL produce each Content_Script as one self-contained classic script with no `import` or `export` statements and no dynamic `import()`.
4. WHEN `npm run dev` is run, THE Build SHALL rebuild `dist/` on every source change.
5. WHEN `npm run zip` is run, THE Zip_Script SHALL write `release/bad-reception-<version>.zip` holding the contents of `dist/` at the archive root, using only Node built-in modules.
6. WHEN the Build has written `dist/`, THE Dist_Check SHALL fail the Build if a Content_Script bundle contains an `import` or `export` statement or `import(`, if any bundle contains `eval(`, `new Function`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource` or `sendBeacon`, if a file named in the manifest is missing, or if the manifest's permissions differ from Requirement 16.2.
7. THE Build SHALL keep `npm test` and `npm run lint` working, with the Vitest Node environment unchanged.
8. THE shipped Extension SHALL have no runtime dependencies; every added package SHALL be a dev dependency.

### Requirement 18: Icons

**User Story:** As a user, I want a recognisable icon of our own, so that I can find the extension in the toolbar.

#### Acceptance Criteria

1. WHEN the Icon_Script is run with Node, THE Icon_Script SHALL write `icon-16.png`, `icon-32.png`, `icon-48.png` and `icon-128.png` into `public/icons/`, each a valid RGBA PNG of that exact square size.
2. THE Icon_Script SHALL use only `node:zlib` and `node:fs` (and `node:path` or `node:url` to find the output folder).
3. THE icons SHALL show reception bars of rising height on a transparent background, with no text and no third-party marks.
4. THE Icon_Script SHALL write byte-identical files every time it runs.
5. THE Extension SHALL provide an `npm run icons` script that runs the Icon_Script.

### Requirement 19: Purity and portability

**User Story:** As a maintainer, I want the logic that decides the signal to run anywhere, so that tests, the service worker, the content scripts and the popup share one implementation.

#### Acceptance Criteria

1. THE Settler and the State_Repairer SHALL live in `src/engine/` and SHALL obey the existing `src/engine/` lint rules and Requirement 10 of the signal-engine spec.
2. THE Event_Reducer and the Message_Validator SHALL import nothing from `src/platform/` and SHALL use no `chrome`, DOM, timer or clock.
3. THE lint step SHALL fail if the Event_Reducer or Message_Validator modules import from `src/platform/`, `src/content/` or `src/popup/`, use the globals `chrome`, `window`, `document`, `setTimeout`, `setInterval` or `performance`, or call `Date.now`.
4. THE modules added by this spec SHALL use named exports only, SHALL have no `any` type, and SHALL have a doc comment on every public function that states its invariants.
5. THE Settler, the State_Repairer, the Event_Reducer, the Message_Validator and the Signal_Reading builder SHALL be importable in a plain Node Vitest environment without a DOM or Chrome.

### Requirement 20: Signal on the toolbar icon (amendment)

**User Story:** As a user, I want to see my signal on the toolbar icon, so that I know where I stand without opening the popup.

#### Acceptance Criteria

1. THE Toolbar_Badge SHALL be computed by a pure function from a settled Stored_State, using no Chrome API, DOM, timer, clock or storage.
2. THE Toolbar_Badge text SHALL be "OFF" exactly when the `signal` is 0, and otherwise the popup's Displayed_Signal (popup Requirement 6.1) written in base-10 digits, from 1 to 3 characters ("100" at full signal).
3. THE Toolbar_Badge colour SHALL depend only on the Stage of the Displayed_Signal: phosphor green for stages 0 to 2, amber for stages 3 and 4, and a dark red-brown for stage 5 that is not a Saturated_Red (HSL hue 330° to 30° with saturation above 0.6).
4. THE Toolbar_Badge title SHALL read "Bad Reception: signal N of 100, <Stage_Name>", with N the same number the badge shows (0 when it shows "OFF") and the popup's Stage_Name.
5. WHEN the Service_Worker has written the Stored_State, including on the Tick_Alarm, THE Service_Worker SHALL set the toolbar icon's badge text, badge colour and title from the Toolbar_Badge of the state it wrote.
6. IF the action API fails, THEN THE Service_Worker SHALL ignore the error and SHALL still respond and handle later Events as before.
7. THE Extension SHALL request no new permission for the Toolbar_Badge.
