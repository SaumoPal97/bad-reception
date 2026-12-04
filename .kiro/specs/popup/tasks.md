# Implementation Plan

## Overview

Build the popup in the design's order. Lint rules come first. Next is the one cross-spec change: the Stored_State gains `focusAbandonedBy`, with its repair, settling and reducer rules, and the existing tests that list the stored fields are updated. Then the pure popup modules in `src/popup/`: the text helpers, the View_Builder, the Announcer, the Popup_Palette and the `TRY_IT_URL` constant, each followed by its property tests. Then the DOM side: the Bitmap_Meter, the page builder, `popup.html` and `popup.css`, and the Popup_Controller, tested against the Fakes. Last comes the wiring: the popup entry, the manifest's `action.default_popup`, the Dist_Check's popup checks, the fourth Build pass and the source scans. Each property test sits directly after the code it tests. The last tasks are left for the operator to confirm.

## Tasks

- [x] 1. Add lint rules for the popup modules
  - In `eslint.config.js`, after the existing blocks, add a block for `src/popup/**/*.ts` that forbids `innerHTML`, `outerHTML`, `insertAdjacentHTML` and `document.write` (`no-restricted-properties` for the members, `no-restricted-syntax` for assignments to them), and `eval` and `new Function` (`no-restricted-globals` for `eval`, `no-restricted-syntax` for `NewExpression[callee.name='Function']`). Keep `chrome` in its `no-restricted-globals` list, so the rule the existing `src/**` block gives is not dropped for these files.
  - Add a later block for the pure popup modules `src/popup/view-model.ts`, `src/popup/text.ts`, `src/popup/announcer.ts` and `src/popup/palette.ts`. It sets `no-restricted-globals` for `chrome`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance` and `eval`; `no-restricted-properties` for `Date.now`, `performance.now` and `Math.random`, plus the HTML members of the block above; and `@typescript-eslint/no-restricted-imports` forbidding `**/platform`, `**/platform/**` and the DOM-using popup modules (`**/popup/controller`, `**/popup/page`, `**/popup/meter`, `**/popup/main`). Because flat config lets the later block's rule replace the earlier one for files matching both, the pure block repeats the first block's restrictions.
  - Do not change any existing block.
  - _Requirements: 20.4, 22.2_

- [x] 2. Record why a focus session was abandoned (cross-spec change to extension-shell)

- [x] 2.1 Add `focusAbandonedBy` to the Stored_State, its repair and the Settler
  - In `src/engine/state.ts`, add `readonly focusAbandonedBy: 'cancel' | 'tracked-site' | null` to `StoredState` and export the `FocusAbandonedBy` type. `freshState` sets it to `null`. `repairState` keeps `cancel` or `tracked-site` only when the repaired `focus` is an abandoned session, and uses `null` when the field is missing, has any other value, or `focus` is not abandoned. `version` stays 1 (`STATE_VERSION` unchanged). Update the doc comments of `StoredState`, `freshState` and `repairState` to state the new invariant.
  - In `src/engine/settle.ts`, carry `focusAbandonedBy` through unchanged in the returned state (a session the Settler completes is `completed`, so the field is already `null` by the repair rule). Update the `settle` doc comment.
  - Re-export `FocusAbandonedBy` from `src/engine/index.ts`.
  - Update the existing tests that list the stored fields: add `focusAbandonedBy` to `STATE_KEYS` in `tests/background/events.property.test.ts` and `tests/background/messages.property.test.ts`; add `focusAbandonedBy: null` to the fresh-state and `VALID` expectations in `tests/engine/state.test.ts`; fix any other test that builds a `StoredState` literal so it type-checks. Do not weaken any expectation.
  - Extend `storedStateArb` in `tests/engine/arbitraries.ts` with `focusAbandonedBy`: `cancel`, `tracked-site` or `null` when `focus` is abandoned, and `null` otherwise, so every generated state is valid.
  - Add example tests in `tests/engine/state.test.ts`: a state with no `focusAbandonedBy` field repairs to `null`; `'cancel'` with an abandoned session is kept; `'cancel'` with a running, completed or `null` focus becomes `null`; `'other'`, `1` and `true` become `null`; a repaired state with `'tracked-site'` survives `structuredClone` and a JSON round trip unchanged.
  - _Requirements: 18.1, 18.5, 18.6, 18.8, 22.5_

- [x] 2.2 Write property test for the amended state (Property 15)
  - Create `tests/popup/focus-abandoned-by.property.test.ts` and add this property. Draw values from `junkValueArb` and `storedStateArb` (with the field set to every value against every focus kind) and clocks from `clockArb`.
  - **Property 15: The amended state repairs, round-trips and stays idempotent**
  - **Validates: Requirements 18.1, 18.6, 18.8**

- [x] 2.3 Write property test for settling (Property 14)
  - Add to `tests/popup/focus-abandoned-by.property.test.ts`.
  - **Property 14: Settling preserves the abandonment reason**
  - **Validates: Requirements 18.5**

- [x] 2.4 Set `focusAbandonedBy` in the Event_Reducer
  - In `src/background/events.ts`, set `focusAbandonedBy` to `cancel` when a `cancel-focus` abandons a running session, to `tracked-site` when a Viewing report abandons one, and to `null` when `start-focus` starts a session. Every other event leaves the settled value. Every returned state has `focusAbandonedBy` `null` unless `focus` is abandoned. Update the `reduceEvent` doc comment.
  - Add example tests in `tests/background/events.test.ts`: `cancel-focus` during a session gives `cancel`; a Viewing report during a session gives `tracked-site`; a hidden or untracked report during a session leaves it running and the field `null`; `start-focus` after an abandoned session gives `null`; `cancel-focus` with no running session changes nothing.
  - _Requirements: 18.2, 18.3, 18.4, 18.7_

- [x] 2.5 Write property test for the reducer (Property 13)
  - Add to `tests/popup/focus-abandoned-by.property.test.ts`, using `eventSequenceArb` from `tests/background/arbitraries.ts`.
  - **Property 13: The reducer records why, and only while abandoned**
  - **Validates: Requirements 18.2, 18.3, 18.4, 18.7**

- [x] 3. Implement the text helpers and the popup test arbitraries
  - Create `src/popup/text.ts` with `displayedSignal`, `signalText`, `stageName`, `announceText`, `Activity`, `activityText`, `countdownSeconds`, `countdownText`, `sessionLengthText`, `outcomeText`, `focusHint` and `demoLabel`, exactly as in the design. `displayedSignal` clamps to 0..100 with NaN as 100, then gives 0 at exactly 0, 1 above 0 and below 1, and `Math.floor` otherwise. `countdownSeconds` is `ceil(clamp(startedAtMs + lengthMs − settledAtMs, 0, lengthMs) / 1000)`, with non-finite inputs giving a finite result. `demoLabel` writes the multiplier with `String(n)` so it has no trailing zeros. Stage bounds come only from `stageForSignal` and `STAGE_THRESHOLDS`. Pure and total; no DOM, Chrome, timer, clock or random source.
  - Create `tests/popup/arbitraries.ts`: re-export `PROPERTY_RUNS`, `storedStateArb`, `junkValueArb` and `clockArb` from `tests/engine/arbitraries.ts`; add `popupSignalArb` (0, 1e-9, 1, 20, 40, 60, 80, 100, values 1e-9 either side of each threshold and of a few integers, and any double in 0..100), `runningStateArb` (valid states whose `focus` is running), `announcerSequenceArb` (pairs of wanted text and non-decreasing clock, with repeats, flips inside 5000 ms and gaps beyond it) and `configArb` (demo on and off, `focusSessionMinutes`, `demoMultiplier` and `focusBonus` over valid ranges, as `rateOverrides`-free settings).
  - Add example tests in `tests/popup/text.test.ts`: the six Stage_Names; the five Activity sentences; `displayedSignal` of 0, 0.4, 1, 79.6 and 100 is 0, 1, 1, 79 and 100; `sessionLengthText(1_500_000)` is "25-minute" and `sessionLengthText(25_000)` is "25-second"; `countdownText` of a 25 000 ms session is "0:25 left" at the start and "0:01 left" 24 500 ms in; a 1 500 000 ms session 401 s in is "18:19 left"; the four outcome sentences; the three focus hints, including "Demo mode: a 25-minute session runs in 25 seconds."; `demoLabel(true, 60)` and `demoLabel(true, 2.5)`.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 6.1, 6.4, 7.1, 7.2, 7.3, 7.4, 7.5, 8.3, 8.4, 8.8, 8.9, 8.10, 9.1, 9.3, 9.6, 10.1, 10.2, 10.3, 10.4, 10.5, 12.1, 22.4, 22.5_

- [x] 4. View_Builder

- [x] 4.1 Implement the View_Builder
  - Create `src/popup/view-model.ts` with `FocusAction`, `ViewModel` and `buildView(state, nowMs)`, following the design's nine steps: the not-loaded View_Model for `undefined` ("Tuning in…", `controlsDisabled` true, `focusAction` `start`, `countdown`, `outcome`, `demoLabel` and `demoSliderValue` `null`, `displayedSignal` and `barCount` 0); otherwise project with `settle`, take the Active_Config with `activeConfig`, compute the Displayed_Signal, Displayed_Stage, Bar_Count (`5 − stage`), texts, Activity (`combinedContextAt(projected.tabs, projected.settledAtMs)`), the Focus_Action, label and hint, the Countdown from the running session's own `startedAtMs` and `lengthMs`, the Outcome_Text from `projected.focusAbandonedBy` and the Active_Config `focusBonus`, the Demo_Label and Demo_Slider value, and the switch states. The start label uses `focusSessionMinutes × 60000`, divided by `demoMultiplier` while demo mode is on.
  - Never mutate the input and return only plain data.
  - Add example tests in `tests/popup/view-model.test.ts`: a fresh state at signal 100 gives 5 bars, "Signal 100 of 100", "Clear" and "Full signal. Nothing is draining."; a state at 79.6 gives "Signal 79 of 100", 4 bars and "Weak"; signal 0 with a passive tab gives "Off-air", 0 bars and the no-signal-left sentence; a default demo session at its start gives "0:25 left" and "Cancel focus session"; a running session whose Session_End has passed at `nowMs` gives the completed Outcome_Text and the `start` action (Requirement 10.7); a `demoMultiplier` change during a session does not change the Countdown; demo mode on gives the Demo_Label and a slider value equal to the Displayed_Signal.
  - Doc comment on `buildView` stating its invariants, as in the design.
  - _Requirements: 2.6, 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 6.1, 6.2, 6.3, 6.4, 7.6, 8.1, 8.2, 8.3, 8.4, 9.1, 9.2, 9.5, 9.6, 10.6, 10.7, 11.1, 12.1, 12.2, 12.4, 15.7, 19.1, 22.4, 22.5_

- [x] 4.2 Write property test for a total, pure, plain View_Builder (Property 1)
  - Create `tests/popup/view-model.property.test.ts` and add this property.
  - **Property 1: The View_Builder is total, pure and plain**
  - **Validates: Requirements 4.2, 4.3, 4.4**

- [x] 4.3 Write property test for the not-loaded view (Property 2)
  - **Property 2: Before the first read, the view is not loaded and locked**
  - **Validates: Requirements 4.5, 15.7, 19.1**

- [x] 4.4 Write property test for the bars (Property 3)
  - **Property 3: The bars read the stage, fall with the signal, and bound the ends**
  - **Validates: Requirements 5.1, 5.2, 5.3, 5.4**

- [x] 4.5 Write property test for the number shown (Property 4)
  - **Property 4: The number shown is the whole number the bars are drawn from**
  - **Validates: Requirements 2.6, 6.1, 6.2, 6.3, 6.4**

- [x] 4.6 Write property test for the activity sentence (Property 5)
  - **Property 5: The activity sentence matches the projected context and signal**
  - **Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6**

- [x] 4.7 Write property test for the focus action (Property 6)
  - **Property 6: Exactly one focus action, with the right label and hint**
  - **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.8, 8.9, 8.10**

- [x] 4.8 Write property test for the countdown (Property 7)
  - **Property 7: The countdown is present only while running, bounded and non-increasing**
  - **Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6**

- [x] 4.9 Write property test for the outcome sentence (Property 8)
  - **Property 8: The outcome sentence matches how the last session ended**
  - **Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6**

- [x] 4.10 Write property test for the switches (Property 9)
  - **Property 9: The switches mirror the stored settings**
  - **Validates: Requirements 11.1**

- [x] 4.11 Write property test for the demo label and slider (Property 10)
  - **Property 10: The demo label and slider appear exactly in demo mode**
  - **Validates: Requirements 12.1, 12.2, 12.4**

- [x] 5. Announcer

- [x] 5.1 Implement the Announcer
  - Create `src/popup/announcer.ts` with `ANNOUNCE_INTERVAL_MS` (5000), `AnnouncerState`, `startAnnouncer()` (`text` "" and `changedAtMs` −Infinity) and `announce(state, want, nowMs)`, as in the design: a change exactly when `want !== state.text` and `nowMs − state.changedAtMs >= ANNOUNCE_INTERVAL_MS`. A NaN `nowMs` never changes the text (the comparison is false), except on the first call; document this in the doc comment.
  - Add example tests in `tests/popup/announcer.test.ts`: the first call changes; the same text never changes; a new text 4999 ms after the last change is held and goes through at 5000 ms.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 16.2, 16.3, 16.6, 22.5_

- [x] 5.2 Write property test for the Announcer (Property 11)
  - Create `tests/popup/announcer.property.test.ts`, using `announcerSequenceArb`.
  - **Property 11: The Announcer throttles and eventually settles**
  - **Validates: Requirements 16.3, 16.4, 16.5, 16.6**

- [x] 6. Popup_Palette

- [x] 6.1 Implement the Popup_Palette
  - Create `src/popup/palette.ts` with `POPUP_PALETTE` (tube-glass background, a slightly lighter panel, phosphor green, dim green for empty-bar outlines and descriptions, amber, focus ring and focus ring outer), `POPUP_COLOURS` (every colour as a flat list), `POPUP_TEXT_PAIRS` (every text-on-background pair the popup uses, by palette name) and `POPUP_FOCUS_PAIRS` (each focus-ring colour against each background it is drawn on). Colours are `Rgb` from `src/content/shared/colour.ts`. Add `paletteCssVariables()`, a pure function returning `[name, value]` pairs such as `['--br-green', '#…']` for the page to set on the root element.
  - Add example tests in `tests/popup/palette.test.ts`: every focus pair has a WCAG 2 contrast ratio of at least 3:1 (Requirement 15.4); `POPUP_COLOURS` holds every `POPUP_PALETTE` value; `paletteCssVariables()` has one entry per palette colour.
  - Doc comment on every public function and constant stating its invariants.
  - _Requirements: 14.1, 14.4, 14.5, 15.4, 22.5_

- [x] 6.2 Write property test for the palette (Property 12)
  - Create `tests/popup/palette.property.test.ts`. The colours are a finite list, so the property runs over `fc.constantFrom` of the colours and the pairs.
  - **Property 12: No popup colour is saturated red and every text pair is legible**
  - **Validates: Requirements 14.4, 14.5**

- [x] 7. Add the try-it link address
  - Create `src/popup/try-it.ts` with `export const TRY_IT_URL = '';` and a doc comment saying the try-it-page spec sets it to an `https:` address.
  - Add `tests/popup/try-it.test.ts`: `TRY_IT_URL` is `''` or parses with `new URL` to protocol `https:`.
  - _Requirements: 13.2, 13.3_

- [x] 8. Check purity and portability of the pure popup modules
  - Add `tests/popup/purity.test.ts` that imports `view-model.ts`, `text.ts`, `announcer.ts` and `palette.ts` in the Node environment with no DOM or Chrome and calls one function from each.
  - In the same file, scan each of the four modules (with `stripComments` from `tests/source-scan.ts`) and fail on `chrome.`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance`, `Date.now`, `Math.random`, `export default`, the word `any` as a type, an import from `platform/`, or a threshold number literal (20, 40, 60, 80) in `view-model.ts` or `text.ts`.
  - _Requirements: 4.2, 16.6, 22.1, 22.2, 22.4, 22.5_

- [x] 9. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Popup page

- [x] 10.1 Implement the Bitmap_Meter and the bitmap title
  - Create `src/popup/meter.ts` with the pure `meterPlan(barCount, displayed, scale)` and `titlePlan(scale)`, returning the canvas size and a list of whole-pixel rectangles with a palette name each: five bars of rising height, the first `barCount` filled in phosphor green and the rest drawn as 1-scale-pixel outlines; the Displayed_Signal and the title "BAD RECEPTION" from `textBitmap`, each font pixel a square of `scale` px. Add `drawMeter(canvas, barCount, displayed)` and `drawTitle(canvas)`, which size the canvas, clear it and fill the plan's rectangles with `fillRect` only. The canvases are shown with `image-rendering: pixelated`. No font file is loaded.
  - Add example tests in `tests/popup/meter.test.ts` for the pure plans: `barCount` 0 to 5 gives that many filled bars from the left; bar heights strictly rise; every rectangle has whole-number coordinates and lies inside the canvas; the digits of 42 come from `GLYPHS['4']` and `GLYPHS['2']`; `barCount` outside 0..5 or NaN is clamped without throwing.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 5.5, 5.6, 14.2, 14.3, 22.5_

- [x] 10.2 Implement the page builder
  - Create `src/popup/page.ts` with `BoundPage`, `PageHandlers`, `buildPage(root, tryItUrl)` and the pure `pageUpdate(model)`, which returns, for every node the controller writes, its text, `hidden`, `disabled`, `checked`, `value` and `aria-valuetext`. `buildPage` creates every node once with `createElement`/`createElementNS`, sets text only through `textContent`, attaches listeners only with `addEventListener`, sets the palette CSS variables from `paletteCssVariables()` on the root, and `apply` writes `pageUpdate(model)` and redraws the meter only when `barCount` or `displayedSignal` changed.
  - The tree, top to bottom (Requirement 1.4): an `h1` holding the `aria-hidden` title canvas and a visually hidden "Bad Reception" text; the `aria-hidden` meter canvas next to the Signal_Text and Stage_Name in the system font; the Activity_Text; the Demo_Label; the focus section (one Focus_Control `button`, the Countdown, the focus hint, the Outcome_Text); the Demo_Slider (`input type="range"` 0..100 step 1 with a `label` "Set signal (demo)" and `aria-valuetext` equal to `signalText` of its value); the three Settings_Switches (`input type="checkbox" role="switch"` with `label`s "Calm effects", "Mute effects sound" and "Demo mode" and the three descriptions of Requirement 11.4, linked with `aria-describedby`); the Status_Line (`role="status"`, `aria-live="polite"`); the Try_It_Link (`a` with `href` `tryItUrl`, `target="_blank"`, `rel="noopener noreferrer"`, text "Open the try-it page"), created only when `tryItUrl` is not empty; and the visually hidden Live_Region (`aria-live="polite"`, `aria-atomic="true"`). No positive `tabindex`; no other live region.
  - Export the pure `PAGE_ORDER` list of node ids in display order, which `buildPage` follows.
  - Add example tests in `tests/popup/page.test.ts` for the pure parts: `PAGE_ORDER` matches Requirement 1.4; `pageUpdate` of the not-loaded model disables every control and shows "Tuning in…"; it hides the Demo_Label, Demo_Slider, Countdown and Outcome_Text when they are `null`; the Focus_Control text equals the model's `focusLabel`; the slider's `aria-valuetext` is "Signal 42 of 100" for value 42.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 1.4, 4.6, 5.7, 6.5, 8.7, 11.1, 11.4, 12.3, 12.4, 12.5, 13.1, 13.2, 15.1, 15.2, 15.3, 15.5, 15.6, 15.7, 16.1, 16.7, 20.3, 22.5_

- [x] 10.3 Write `popup.html` and `popup.css`
  - Create `src/popup/popup.html`: `<!doctype html>`, `lang="en"`, a `meta charset`, the title "Bad Reception", one `link rel="stylesheet" href="popup.css"`, an empty `main` root, and one `script src="popup.js" defer`. No inline script, no `style` element and no attribute whose name starts with `on`.
  - Create `src/popup/popup.css`: `body` width 320 px and no margin; content laid out to fit 320 × 600 CSS px with no scrolling; the system font stack (`system-ui, sans-serif`) for all text; every colour as a `var(--br-…)` from the Popup_Palette, with no colour literal; amber for the Demo_Label and Status_Line; a `:focus-visible` outline of 2 px in the focus-ring colour with an outer ring; `image-rendering: pixelated` on the two canvases; a `.visually-hidden` class; a `.calm` class on the root that sets `transition: none` and `animation: none` on every element; no blinking, no `@font-face`, no `url(`.
  - Add `tests/popup/static-files.test.ts`: `popup.html` has exactly one `script` element, with `src="popup.js"`, no attribute starting with `on`, no `style` element and one stylesheet link; `popup.css` has no hex, `rgb(` or `hsl(` colour literal, no `@font-face` and no `url(`, sets `width: 320px` on `body`, has a `:focus-visible` rule with an outline width of at least 2 px, and has a `.calm` rule turning off transitions and animations; every `var(--br-…)` it uses is a name `paletteCssVariables()` returns.
  - _Requirements: 1.2, 1.3, 14.1, 14.2, 14.3, 15.4, 17.1, 17.3, 20.1, 20.2_

- [x] 11. Popup_Controller

- [x] 11.1 Let the fake runtime answer messages
  - In `src/platform/runtime.ts`, add `FakeRuntime.respondWith(responder)`, where `responder(message)` returns the response `sendMessage` resolves with (or a promise of it). With no responder set, `sendMessage` keeps resolving with `undefined`; a set rejection still wins. Update the class doc comment.
  - Add example tests in `tests/platform/runtime.test.ts`: with a responder, `sendMessage` resolves with its result and still records the message; with none it resolves with `undefined`; a rejection set with `rejectSendMessage` still rejects.
  - _Requirements: 22.3_

- [x] 11.2 Implement the read, project, render and nudge loop
  - Create `src/popup/controller.ts` with `PageEnv`, `PopupController` and `startController(platform, env)`, as in the design. On start: read `state` and repair it with `repairState` at `platform.clock.now()`; send one Nudge (`{ type: 'get-state' }`); start a Refresh_Interval (250 ms) timer that runs `buildView(lastRead, platform.clock.now())`, `env.page.apply(model)` and the Announcer (writing to the Live_Region through `env.page.announce` only when it changes, starting from the first applied read); start a Nudge_Interval (1000 ms) timer that sends one Nudge and, while no read has been applied, reads again. Read again on every `storage.onChanged` for `state` in `local`, and apply a read only if no later-issued read has been applied (a sequence number). Rebuild the view right after a read is applied.
  - Keep the last applied Stored_State when a read fails. Drop a rejected or unanswered Nudge. Compute the Calm_Flag with `calmFlag(env.prefersReducedMotion(), settings.calmEffects)` on every refresh and call `env.page.setCalm` when it changes; listen with `env.onReducedMotionChange`. `stop()` clears both timers and removes every listener it can. Catch every promise; no uncaught error or unhandled rejection. Write nothing to storage.
  - Add tests in `tests/popup/controller.test.ts` with `fakePlatform()`, Vitest fake timers, a fake `PageEnv` and a spy `BoundPage`: the first applied model is not loaded until the read resolves; one Nudge on start, then one per 1000 ms and no more; a rebuild every 250 ms; a change to `state` in `local` is read and one in another key or area is ignored; of two overlapping reads (a storage stub with deferred promises) resolving out of order, the later-issued one wins; a failed first read keeps the model not loaded and is retried each Nudge_Interval; the Live_Region gets the Announce_Text on the first applied read and then at most once per 5000 ms; a session whose Session_End passes while open shows the completed Outcome_Text within 250 ms; the Calm_Flag follows the media query and the setting within 250 ms; `FakeStorage` is never written; junk stored values, forced read failures and rejecting Nudges raise no error and no unhandled rejection.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.7, 2.8, 3.1, 3.2, 3.3, 3.5, 3.6, 4.6, 10.7, 16.2, 17.2, 19.1, 19.2, 19.5, 22.3, 22.5_

- [x] 11.3 Wire the controls, the Status_Line and the Demo_Slider guard
  - In `src/popup/controller.ts`, register `PageHandlers` with `env.page.on`: the Focus_Control sends `start-focus` when the current model's `focusAction` is `start` and `cancel-focus` when it is `cancel`; a Settings_Switch sends one `update-settings` holding only its setting and new value; the Demo_Slider sends `set-signal` with its value at most once every 100 ms while it moves (a trailing send for the last value) and once on `change`. While the controls are disabled, the handlers send nothing.
  - For every Control_Message other than a Nudge: a response that is not `{ ok: true, state }` (rejection, `undefined`, `{ ok: false }` or anything else) sets the Status_Line to "No answer from the extension. Try again."; a `{ ok: true, state }` response clears it. The view still follows storage only.
  - Slider guard: track focus, the last input time (from `platform.clock`) and pointer-down/up on the slider; while it has focus and its value changed in the last 1000 ms, or a pointer is pressed on it, `apply` is given a flag (or the model is adjusted before `apply`) so the slider value is left as the user set it. A switch always shows the stored value after the next applied read.
  - Add tests to `tests/popup/controller.test.ts`, with `FakeRuntime.respondWith`: the Focus_Control sends `start-focus` then, after a read with a running session, `cancel-focus`; toggling Mute sends `{ type: 'update-settings', settings: { muteEffectsSound: true } }` only; a rejected toggle shows the stored value after the next read; slider input every 10 ms for 300 ms sends at most 4 `set-signal` messages and `change` sends one with the final value; the slider is not moved while in use and is moved 1000 ms after the last input once it loses focus; a `{ ok: false }` response sets the Status_Line and a later `{ ok: true, state }` clears it; a rejected Nudge never sets the Status_Line.
  - _Requirements: 8.5, 8.6, 11.2, 11.3, 12.6, 12.7, 19.3, 19.4, 19.5_

- [x] 12. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. Wiring and build

- [x] 13.1 Create the popup entry
  - Create `src/popup/main.ts`: find the `main` root, call `buildPage(root, TRY_IT_URL)`, build a `PageEnv` over `window.setInterval`, `window.clearInterval` and `matchMedia('(prefers-reduced-motion: reduce)')` (with a `change` listener), and call `startController(chromePlatform(), env)`. Touch `chrome` only through `chromePlatform()`. No other logic. If the root is missing, do nothing and throw nothing.
  - _Requirements: 2.8, 20.3, 20.5, 22.3_

- [x] 13.2 Add `action.default_popup` to the manifest
  - In `public/manifest.json`, add `"default_popup": "popup.html"` to `action`, keeping `default_icon` and `default_title`. Change nothing else; permissions stay exactly `storage` and `alarms`.
  - In `tests/public/manifest.test.ts`, change "declares the service worker as an ES module and no popup" so it asserts `action.default_popup` is `popup.html`, and keep every other assertion, including the exact permissions and the forbidden keys.
  - _Requirements: 1.1_

- [x] 13.3 Add the popup checks to the Dist_Check
  - In `scripts/dist-check.mjs`, when the manifest has `action.default_popup`: report a problem if it names a file missing from `dist/`; read that HTML and report any `script` element without a `src`, any attribute whose name starts with `on`, and any `script src` naming a file missing from `dist/`; scan each script it loads with the existing `FORBIDDEN_CODE` list and report any `import`/`export` statement or `import(` in it. Update `scripts/dist-check.d.mts` if the exported types change.
  - In `tests/scripts/dist-check.test.ts`, add the popup files to the clean fixture and add cases: a missing `popup.html`; an inline `script`; an `onclick` attribute; a missing `popup.js`; `fetch(` and `eval(` in `popup.js`; an `import` in `popup.js`. The existing cases keep passing.
  - _Requirements: 1.1, 21.2, 21.3_

- [x] 13.4 Add the popup pass to the Build
  - In `scripts/build.mjs`, add a fourth pass from `passConfig` that builds `src/popup/main.ts` as an IIFE (`name` `BadReceptionPopup`) into `popup.js`, with `inlineDynamicImports`, and a small inline Vite plugin that reads `src/popup/popup.html` and `src/popup/popup.css`, calls `this.addWatchFile` on both, and emits them as `popup.html` and `popup.css` with `this.emitFile`. The pass does not empty `dist/` or copy `public/`. Watch mode runs it like the other passes, so `npm run dev` rebuilds the popup files on every change. Update the header comment to describe four passes.
  - Add no runtime dependency; keep `test` and `lint` unchanged.
  - _Requirements: 21.1, 21.2, 21.4, 21.5_

- [x] 13.5 Add the source scans for the popup
  - Create `tests/popup/popup-scan.test.ts` using `tests/source-scan.ts`, over every file in `src/popup/`: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` or `new Function`; no `chrome.` anywhere (Chrome only through `chromePlatform()` in `main.ts`); no `chromePlatform` import outside `main.ts`; text set only through `textContent` (no `innerText` or `.text =`); listeners only through `addEventListener` (no `.on…` property assignment); no `@font-face`, `FontFace` or `url(http`; no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, `AudioContext`, `Audio(` or `.play(`; no `storage.set` or `.set(` on the storage adapter; no positive `tabindex`; no `export default` and no `any` type.
  - Confirm `tests/platform/chrome-boundary.test.ts` already covers `src/popup/`; extend it only if it lists folders explicitly.
  - _Requirements: 2.7, 13.4, 14.3, 15.3, 17.4, 20.3, 20.4, 20.5, 22.5_

- [x] 14. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Reviewer check
  - Delegate to the reviewer agent: check the finished popup (`src/popup/`, `public/manifest.json`, the `focusAbandonedBy` change, `scripts/build.mjs` and `scripts/dist-check.mjs`) against `accessibility.md` (keyboard reach, names, focus outlines, the text signal level, no flashing, no sound), the Manifest V3 rules (no new permission, no remote code, no network request) and the product principles (local only, diegetic look, original artwork). Fix every finding the reviewer marks as a violation in this task, and record the rest in task 16.
  - _Requirements: 1.1, 13.4, 14.6, 15.1, 15.2, 15.3, 15.4, 15.5, 15.6, 17.1, 17.3, 17.4_

- [x] 16. Record the work
  - Append an entry to `docs/build-log.md` for the completed task groups, in the format of the existing entries: what was added; the `focusAbandonedBy` change to the extension-shell state and which existing tests were updated; the decisions this plan took beyond the design (the pure `pageUpdate`, `PAGE_ORDER`, `meterPlan` and `titlePlan` helpers, `POPUP_TEXT_PAIRS`, `POPUP_FOCUS_PAIRS` and `paletteCssVariables`, CSS colours as palette variables, `FakeRuntime.respondWith`, the emit plugin in the popup pass, Properties 13 to 15 placed in `tests/popup/`, and no automated test running the full Build); the reviewer's findings; any counterexamples fast-check found; and any other deviation from this spec.
  - _Requirements: 22.5_

- [x] 17. Operator verification: all tests pass
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does.
  - Run `npm test` and confirm it exits clean, including the updated extension-shell tests.
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 21.5_

- [x] 18. Operator verification: lint passes
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does.
  - Run `npm run lint` and confirm it exits clean.
  - Confirm the lint probes: a `Date.now()` or `Math.random()` call added to `src/popup/view-model.ts` is rejected; an `innerHTML` assignment added to `src/popup/page.ts` is rejected; an import from `../platform` added to `src/popup/text.ts` is rejected. Revert all three afterwards.
  - _Requirements: 20.4, 21.5, 22.2_

- [x] 19. Operator verification: the build and the dist check succeed
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does.
  - Run `npm run build` and confirm it exits clean, including "dist check passed". Confirm `dist/` holds `popup.html`, `popup.js` and `popup.css` next to the existing bundles, that `popup.js` has no `import` or `export` statement, and that `dist/manifest.json` has `action.default_popup` `popup.html` and permissions exactly `storage` and `alarms`.
  - Run `npm run dev`, edit `src/popup/popup.css`, and confirm `dist/popup.css` is rewritten. Stop the watcher afterwards.
  - _Requirements: 1.1, 21.1, 21.2, 21.3, 21.4_

- [x] 20. Operator verification: screenshots of the popup
  - Left for the operator to confirm. The implementing agent must not mark this task complete. The operator takes the screenshots and sends back what they show; the agent then records the findings in `docs/build-log.md` and fixes what they reveal in new tasks.
  - Load `dist/` unpacked in Chrome 120 (and current Chrome) and open the popup from the toolbar button. Screenshot:
    - Not loaded: open `dist/popup.html` as a plain file in a tab (no `chrome.storage`, so every read fails), showing "Tuning in…" with every control disabled. Loaded: the popup from the toolbar.
    - Each stage: with demo mode on, use the Demo_Slider to set 90, 70, 50, 30, 10 and 0. Report the bars (5 to 0), the number, the Stage_Name and the Activity_Text for each, and that the number, bars and name agree.
    - Focus running: start a session in demo mode ("0:25 left", "Cancel focus session", the abandon hint). Completed: keep the popup open until it ends and confirm the completed Outcome_Text appears within about a second. Abandoned: cancel one (the "you cancelled it" sentence), and start another then open a YouTube tab (the "you opened a tracked site" sentence).
    - Demo mode on: the amber Demo_Label "Demo mode is on: time runs 60 times faster." and the slider.
    - Calm mode: "Calm effects" on, and separately `prefers-reduced-motion: reduce` emulated in the DevTools Rendering panel; confirm nothing animates or transitions.
    - Keyboard focus rings: Tab through every control from the top; confirm the order matches the screen, each has a visible 2 px ring, Enter or Space works the button and switches, and arrows, Home and End move the slider.
  - Also report: the popup is 320 px wide and needs no scrolling; nothing blinks or flashes; no sound plays; with a screen reader (VoiceOver or ChromeVox) the heading is "Bad Reception", each control is named by its label, and the signal is announced as "Signal N of 100, <Stage_Name>" no more than once every 5 seconds.
  - _Requirements: 1.2, 1.3, 1.4, 3.4, 4.5, 5.5, 5.6, 6.5, 7.1, 7.4, 8.7, 8.8, 9.6, 10.2, 10.3, 10.4, 10.7, 12.3, 12.5, 14.1, 14.2, 14.6, 15.2, 15.3, 15.4, 15.5, 15.6, 16.1, 16.4, 17.1, 17.2, 17.3, 17.4_

- [x] 21. Follow-up: drain and refill rates
  - Add the pure `src/popup/rates.ts` (`RATE_FIELDS`, `rateTextsFor`, `planRates`, `resetRates`, the messages and `UNREADABLE_TEXT`).
  - In `src/popup/page.ts`, add the collapsed `details` "Rates" drawer to the switch panel, the optional `onRatesInput`, `onRatesSave` and `onRatesReset` handlers and the optional `applyRates`. Style it in `popup.css` with palette variables only.
  - In `src/popup/controller.ts`, write the drawer on every refresh, send `update-settings` with only `rateOverrides` on a valid save and `{}` on reset, and show `RATES_INVALID_TEXT` on an invalid save.
  - Tests: `tests/popup/rates.test.ts` (fields, messages, the passive rule with defaults, purity scan, the controller with the Fakes) and `tests/popup/rates.property.test.ts` (Properties 16 to 18).
  - _Requirements: 1.3, 15.7, 23.1, 23.2, 23.3, 23.4, 23.5, 23.6, 23.7, 23.8, 23.9, 23.10_

## Notes

- Property tests use fast-check with `numRuns: 200` (`PROPERTY_RUNS`) and are titled with the tag **Feature: popup, Property {number}: {property_text}**. They live in `tests/popup/` and end in `.property.test.ts`.
- Each property test task sits directly after the code task it tests. Properties 13 to 15 check the extension-shell change, so they come first (group 2), in `tests/popup/focus-abandoned-by.property.test.ts`. Properties 1 to 10 share `tests/popup/view-model.property.test.ts`.
- Property test tasks are not marked optional, to match the earlier plans.
- No DOM library is added to the tests. The page, meter and controller are tested through their pure plan helpers, the fake `PageEnv` and spy `BoundPage`, the source scans, the Dist_Check and the operator's screenshots.
- Requirement 3.4 (a Nudge completes a due session) is the existing `get-state` handling, already covered by the extension-shell worker tests; task 20 confirms it end to end.
- Tasks 17 to 20 are for the operator to run and confirm.

- [x] 24. Follow-up: show the weekly reception report in the popup
  - Product owner change: the popup gets a collapsed "This week" section (a native `details` element in the Settings panel, styled with the Rates classes) showing, in plain words and whole minutes: "Time on feeds: N minutes", "Time on chosen videos: N minutes", "Times off the air: N", "Focus sessions completed: N" and "Busiest day: <weekday>" (or "none yet").
  - `src/popup/week-text.ts` (pure: `weekView`, `minutesText`, `weekdayName`, `WEEK_SUMMARY`); `ViewModel.week` (optional, from `settle(state).week`); `page.ts` builds the section and `apply` writes its five lines. No new handler, message or permission.
  - Tests: `tests/popup/week-text.test.ts` (examples and Property 5: the minutes are `floor(total seconds / 60)` of the week's sums).
  - _Requirements: extension-shell 10A, popup 22A_

- [x] 25. Follow-up: unique ids in the popup page
  - Operator finding: the "This week" summary shares `br-rates__summary` with the Rates summary (a class; no id was repeated). In `src/popup/page.ts`, give the "This week" summary the id `br-week-summary` and its panel `br-week-panel` with `role="group"` and `aria-labelledby="br-week-summary"`, and keep the shared class names for styling.
  - Test: `tests/popup/page.test.ts` builds the page over a small fake DOM and asserts that no id occurs more than once, that the "This week" ids and classes are as above, and that every `aria-labelledby`, `aria-describedby` and `aria-controls` points at an existing id.
  - _Requirements: 15.3, 15.6_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.4", "3", "5.1", "6.1", "7"] },
    { "id": 3, "tasks": ["2.3", "4.1", "5.2", "6.2"] },
    { "id": 4, "tasks": ["2.5", "4.2"] },
    { "id": 5, "tasks": ["4.3"] },
    { "id": 6, "tasks": ["4.4"] },
    { "id": 7, "tasks": ["4.5"] },
    { "id": 8, "tasks": ["4.6"] },
    { "id": 9, "tasks": ["4.7"] },
    { "id": 10, "tasks": ["4.8"] },
    { "id": 11, "tasks": ["4.9"] },
    { "id": 12, "tasks": ["4.10"] },
    { "id": 13, "tasks": ["4.11", "8"] },
    { "id": 14, "tasks": ["9"] },
    { "id": 15, "tasks": ["10.1", "11.1"] },
    { "id": 16, "tasks": ["10.2"] },
    { "id": 17, "tasks": ["10.3", "11.2"] },
    { "id": 18, "tasks": ["11.3"] },
    { "id": 19, "tasks": ["12"] },
    { "id": 20, "tasks": ["13.1", "13.2", "13.3"] },
    { "id": 21, "tasks": ["13.4"] },
    { "id": 22, "tasks": ["13.5"] },
    { "id": 23, "tasks": ["14"] },
    { "id": 24, "tasks": ["15"] },
    { "id": 25, "tasks": ["16"] },
    { "id": 26, "tasks": ["17"] },
    { "id": 27, "tasks": ["18"] },
    { "id": 28, "tasks": ["19"] },
    { "id": 29, "tasks": ["20"] },
    { "id": 30, "tasks": ["21"] }
  ]
}
```
