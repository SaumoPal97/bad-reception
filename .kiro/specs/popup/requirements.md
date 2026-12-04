# Requirements Document

## Introduction

The popup is the one place where Bad Reception talks to the user in words. It opens from the toolbar button and shows the shared signal as a reception meter, says in plain words what is happening to the signal now, runs the focus session, and holds the three settings. This spec covers, all in `src/popup/` unless stated:

- The pure View_Builder: a function from the last read Stored_State and a clock reading to a plain View_Model (bar count, texts, which controls are offered and their states), and the pure helpers it uses (text formatting, the Announcer throttle, the Popup_Palette).
- The Popup_Page (`popup.html`, its stylesheet and its script) and the Popup_Controller that reads storage through the Platform_Adapters, refreshes the view, nudges the Service_Worker and sends the Control_Messages.
- The Bitmap_Meter and the bitmap title, drawn with the shared Bitmap_Font.
- The build and manifest changes that make Chrome open the popup.
- One small change to the extension-shell state model (Requirement 18), so the popup can say why a focus session was abandoned.

Existing behaviour this spec builds on, by name: `repairState`, `settle`, `effectiveTime`, `combinedContextAt`, `activeConfig`, `freshState`, `StoredState`, `Settings`, `FocusSession`, `DEFAULT_CONFIG` (`focusSessionMinutes` 25, `focusBonus` 40, `demoMultiplier` 60) and `stageForSignal` from `src/engine/`; `STAGE_THRESHOLDS` and `Stage` from `src/content/shared/stages.ts`; `textBitmap`, `GLYPHS` and `GLYPH_HEIGHT` from `src/content/shared/bitmap-font.ts`; `calmFlag` from `src/content/shared/calm.ts`; `chromeStorageLocal`, `chromeRuntime`, `systemClock`, `FakeStorage`, `FakeRuntime` and `FakeClock` from `src/platform/`; the Control_Messages `get-state`, `start-focus`, `cancel-focus`, `update-settings` and `set-signal`, the Event_Reducer (`reduceEvent`) and the Message_Validator (`validateMessage`) from `src/background/`; the Build (`scripts/build.mjs`) and the Dist_Check (`scripts/dist-check.mjs`).

Out of scope: the try-it page itself and `npm run demo`, any change to the on-page Effects, and any new Chrome permission. (The earlier exclusion of a `rateOverrides` setting is lifted by Requirement 23.)

Decisions taken where the notes were silent (reviewable):

- **No new message.** The popup reuses the extension-shell Control_Messages. The once-a-second nudge is a `get-state` Control_Message, which already settles and writes the Stored_State, so a demo-mode focus session completes in storage within about one second of its Session_End. The demo slider uses the existing `set-signal`, which the Event_Reducer already accepts only while demo mode is on.
- **One state change (dependency on extension-shell).** The Stored_State gains one field, `focusAbandonedBy` (`cancel`, `tracked-site` or `null`), set by the Event_Reducer when it abandons a session (Requirement 18). Without it the popup cannot say why a session was abandoned. `version` stays 1: a state written before this change has no such field, and the State_Repairer gives it `null`, so no migration is needed. Extension-shell Requirement 1.1 ("exactly these fields") is amended by Requirement 18.1.
- **Manifest change (dependency on extension-shell).** The manifest gains `action.default_popup` `popup.html`, as the extension-shell spec planned. Permissions stay exactly `storage` and `alarms`; the popup needs no `tabs` permission because the Try_It_Link is an ordinary link.
- **Displayed_Signal.** The whole number shown is the settled signal rounded down, except that a signal above 0 and below 1 shows as 1. Rounding to nearest would show "80" with 4 bars at signal 79.6; rounding down keeps the number inside the same stage as the signal, and the special case keeps "0" for exactly 0 (Off-air). The bars and the stage name are computed from the Displayed_Signal, so they always agree with the number.
- **Bar count.** Bar_Count is 5 minus the Stage, the same mapping as the phone Reception_Indicator (5, 4, 3, 2, 1, 0 for stages 0 to 5).
- **Stage names.** Clear, Weak, Poor, Bad, Failing and Off-air, from `effects-style.md`.
- **Activity.** The Activity comes from `combinedContextAt` of the projected Stored_State's tabs at its `settledAtMs`, which is the context the Settler drains with at that moment. Opening the popup does not change it, because the content scripts use document visibility, not window focus.
- **Countdown rounding.** The Countdown shows whole seconds rounded up (25:00 at the start, 0:01 in the last second), from a remaining time clamped to 0 to the session's `lengthMs`. "Never more than the session length" therefore holds in whole seconds: at most `lengthMs` / 1000 rounded up, which equals the session length whenever `lengthMs` is a whole number of seconds (true for the defaults: 1 500 000 ms, and 25 000 ms in demo mode).
- **Session length text.** A length that is a whole number of minutes is written in minutes ("25-minute"); any other length is written in whole seconds rounded up ("25-second"). Before a session starts, the length shown is the one `start-focus` would use now (Active_Config `focusSessionMinutes`, divided by `demoMultiplier` while demo mode is on). While a session runs, the length shown is the running session's own `lengthMs`.
- **What a completed session restored.** The Stored_State does not record the gain, which can be less than the bonus when the signal was already near 100. The Outcome_Text therefore states the Active_Config `focusBonus` together with the 100 cap ("added up to 40 signal"), which is true in every case.
- **One focus button.** Start and cancel are one button whose label and action change, so keyboard focus stays on it when a session starts or ends and the View_Model offers exactly one of the two.
- **Live region.** One visually hidden polite live region holds "Signal N of 100, <Stage_Name>". The Announcer changes it only when the text differs and at least 5000 ms (the Announce_Interval) have passed since its last change. The visible signal text is not a live region.
- **Refresh and nudge.** The view is rebuilt every 250 ms (the Refresh_Interval, the same as the content scripts' Reading_Source) and the nudge is sent every 1000 ms (the Nudge_Interval), both only while the popup is open. Chrome destroys the popup document when it closes, which stops both.
- **Before the first read.** Until the first storage read succeeds the popup shows "Tuning in…" in place of the meter and disables every control, instead of showing the fresh state's 100, which could be wrong. A failed read is retried every Nudge_Interval.
- **Slider and live values.** While the user is using the Demo_Slider (it has focus and its value changed in the last 1000 ms, or a pointer is pressed on it) the Popup_Controller does not move the slider to the projected value. The slider sends `set-signal` at most once every 100 ms while it moves and always once with the final value.
- **Try-it link address.** The try-it page's public address is not decided yet. It lives in one constant, `TRY_IT_URL`, which the try-it-page spec sets to an `https:` address. While the constant is empty the popup shows no Try_It_Link.
- **Calm_Flag in the popup.** The popup uses the same Calm_Flag as the Effects (`prefers-reduced-motion: reduce` or the `calmEffects` setting). While it is true the popup runs no transition or animation.
- **Message failures.** When a Control_Message gets no `{ ok: true }` response, the popup shows "No answer from the extension. Try again." in a status line until the next successful response. The view still follows storage.
- **Purity lint.** The View_Builder, the Announcer, the formatting helpers and the Popup_Palette get the same lint restrictions as the pure effects modules (no `chrome`, DOM, timer, clock or random source).
- **Rates (amendment).** The popup edits the four user-facing `rateOverrides` fields in a collapsed "Rates" drawer (Requirement 23), through the existing `update-settings` message, which replaces the stored overrides as a whole. Overrides the popup does not edit (`focusSessionMinutes`, `demoMultiplier`) are kept on save and cleared by "Reset to defaults". The drawer is saved explicitly with a button, so a half-typed number is never sent. Requirement 1.3 is amended: the 320 × 600 limit applies with the drawer closed; opened, the popup may scroll.

## Glossary

- **Popup**: the extension's action popup: the Popup_Page and everything it shows.
- **Popup_Page**: `popup.html` in `dist/`, with its stylesheet and its one script, opened by Chrome when the user clicks the toolbar button.
- **Popup_Controller**: the module in `src/popup/` that reads storage, rebuilds the View_Model, updates the DOM, sends Control_Messages and runs the refresh and nudge timers.
- **View_Builder**: the pure function in `src/popup/` that takes the last read Stored_State (or nothing, before the first read) and a clock reading and returns the View_Model.
- **View_Model**: the plain-data record the View_Builder returns: everything the Popup_Controller writes to the DOM, as listed in Requirement 4.
- **Projected_State**: the Settler's result for the last read Stored_State and the current clock reading.
- **Displayed_Signal**: the integer shown in the Popup: 0 when the Projected_State's `signal` is exactly 0, 1 when it is above 0 and below 1, and the signal rounded down otherwise.
- **Stage**: an integer from 0 to 5 given by `stageForSignal`.
- **Displayed_Stage**: `stageForSignal(Displayed_Signal)`.
- **Bar_Count**: 5 minus the Displayed_Stage.
- **Stage_Name**: the name of the Displayed_Stage: Clear (0), Weak (1), Poor (2), Bad (3), Failing (4) and Off-air (5).
- **Signal_Text**: the text "Signal N of 100", where N is the Displayed_Signal written in base-10 digits.
- **Announce_Text**: the text "Signal N of 100, <Stage_Name>".
- **Activity**: `combinedContextAt(Projected_State.tabs, Projected_State.settledAtMs)`: `passive`, `intentional` or `away`.
- **Activity_Text**: the one plain sentence that says what is happening to the signal now (Requirement 7).
- **Session_Length_Text**: the length of a focus session in words: "N-minute" when the length is a whole number of minutes, otherwise "N-second" with N the length in seconds rounded up.
- **Focus_Control**: the one button in the Popup that starts or cancels a focus session.
- **Focus_Action**: the View_Model's single choice for the Focus_Control: `start` or `cancel`.
- **Countdown**: the time left in a running focus session, shown as minutes and two-digit seconds ("M:SS").
- **Countdown_Seconds**: the remaining time of a running session, Session_End minus the Projected_State's `settledAtMs`, clamped to 0 to `lengthMs`, divided by 1000 and rounded up.
- **Session_End**: `startedAtMs + lengthMs` of a focus session.
- **Outcome_Text**: the sentence that states the result of the most recent focus session that is not running.
- **Demo_Label**: the text that says demo mode is on and how much faster time runs.
- **Demo_Slider**: the range input that sets the signal directly while demo mode is on.
- **Settings_Switches**: the three switches Calm effects, Mute effects sound and Demo mode.
- **Try_It_Link**: the link from the Popup to the try-it page.
- **TRY_IT_URL**: the one constant in `src/popup/` holding the try-it page's address, or the empty string while there is none.
- **Status_Line**: the line of text in the Popup that reports a Control_Message that got no `{ ok: true }` response.
- **Live_Region**: the visually hidden element in the Popup with `aria-live="polite"` and `aria-atomic="true"` that holds the Announce_Text.
- **Announcer**: the pure function in `src/popup/` that decides, from the last text put in the Live_Region, when it was put there, the current Announce_Text and the current clock reading, whether to change the Live_Region now.
- **Announce_Interval**: 5000 milliseconds.
- **Refresh_Interval**: 250 milliseconds.
- **Nudge_Interval**: 1000 milliseconds.
- **Nudge**: a `get-state` Control_Message sent by the Popup_Controller only to make the Service_Worker settle and write the Stored_State.
- **Bitmap_Font**: the shared glyph table and `textBitmap` in `src/content/shared/bitmap-font.ts`.
- **Bitmap_Meter**: the drawing of five reception bars and the Displayed_Signal in the Bitmap_Font at the top of the Popup.
- **Popup_Palette**: the list of every colour the Popup defines, in one module in `src/popup/`.
- **Saturated_Red**: a colour whose hue is from 330° to 30° and whose HSL saturation is above 0.6 (as in the reception-effects spec).
- **Calm_Flag**: true when `prefers-reduced-motion: reduce` matches or the stored `calmEffects` setting is true; otherwise false (`calmFlag`).
- **Stored_State**: the one object kept in `chrome.storage.local` under the key `state` (extension-shell spec), extended by Requirement 18.
- **Settler**: `settle` from `src/engine/`.
- **State_Repairer**: `repairState` from `src/engine/`.
- **Active_Config**: `activeConfig(settings)` from `src/engine/`.
- **Control_Message**: one of the messages `get-state`, `start-focus`, `cancel-focus`, `update-settings` and `set-signal` defined by the extension-shell spec.
- **Service_Worker**: the extension's background service worker, `src/background/`.
- **Event_Reducer**: `reduceEvent` from `src/background/events.ts`.
- **Platform_Adapter**: a module in `src/platform/` that wraps one `chrome.*` API.
- **Build**: `npm run build`, producing `dist/`.
- **Dist_Check**: the dependency-free Node script that inspects `dist/` at the end of the Build.

## Requirements

### Requirement 1: Opening the popup

**User Story:** As a user, I want a small window from the toolbar button, so that I can check my signal and start a focus session without leaving the page.

#### Acceptance Criteria

1. THE `public/manifest.json` SHALL declare `action.default_popup` as `popup.html`, and SHALL keep every other field required by the extension-shell spec, including the permissions `storage` and `alarms` and no other permission.
2. WHEN the user clicks the extension's toolbar button, THE Popup_Page SHALL open with a layout width of 320 CSS pixels.
3. THE Popup SHALL fit all its content within 320 × 600 CSS pixels at 100% zoom while the Rates section (Requirement 23) is closed, so that the Popup_Page needs no scrolling; with the Rates section open the Popup_Page may scroll.
4. THE Popup SHALL show, from top to bottom: the bitmap title, the Bitmap_Meter with the Signal_Text and the Stage_Name, the Activity_Text, the Demo_Label while demo mode is on, the focus section, the Demo_Slider while demo mode is on, the Settings_Switches, the Status_Line while it holds text, and the Try_It_Link while TRY_IT_URL is not empty.

### Requirement 2: Reading and projecting the state

**User Story:** As a user, I want the popup to show exactly the signal the extension is using, so that the popup, the TV and the phone never disagree.

#### Acceptance Criteria

1. WHEN the Popup_Page opens, THE Popup_Controller SHALL read `state` from `chrome.storage.local` through the storage Platform_Adapter and repair the value with the State_Repairer.
2. WHEN the storage adapter's `onChanged` reports a change to `state` in the `local` area, THE Popup_Controller SHALL read `state` again and repair the value with the State_Repairer.
3. WHEN two reads overlap, THE Popup_Controller SHALL apply a read's result only if no later-issued read has already been applied.
4. WHILE the Popup_Page is open, THE Popup_Controller SHALL rebuild the View_Model with the View_Builder from the last read Stored_State and the current clock reading every Refresh_Interval, and SHALL update the DOM to match the View_Model.
5. WHEN a read is applied, THE Popup_Controller SHALL rebuild the View_Model and update the DOM within one Refresh_Interval.
6. THE View_Builder SHALL compute the Projected_State with the Settler, so that FOR ALL valid Stored_States and clock readings the View_Model's Displayed_Signal is computed from the same `signal` the Service_Worker would store if it settled the same Stored_State at the same clock reading.
7. THE Popup_Controller SHALL change the Stored_State only by sending Control_Messages to the Service_Worker, and SHALL write nothing to `chrome.storage.local` itself.
8. THE Popup_Controller SHALL take its clock reading only from the clock Platform_Adapter.

### Requirement 3: Nudging the service worker

**User Story:** As a presenter in demo mode, I want a 25-second focus session to finish on time while the popup is open, so that the demonstration does not stall waiting for a 30-second alarm.

#### Acceptance Criteria

1. WHEN the Popup_Page opens, THE Popup_Controller SHALL send one Nudge.
2. WHILE the Popup_Page is open, THE Popup_Controller SHALL send one Nudge every Nudge_Interval.
3. THE Popup_Controller SHALL send at most one Nudge per Nudge_Interval, apart from the Nudge of criterion 1.
4. FOR ALL Stored_States with a running session whose Session_End has passed, WHEN the Service_Worker handles a Nudge, THE Service_Worker SHALL store the completed session and its bonus, by the existing `get-state` handling of the extension-shell spec.
5. IF a Nudge is rejected or gets no response, THEN THE Popup_Controller SHALL drop it and send the next Nudge on schedule.
6. THE Popup_Controller SHALL send Nudges only while the Popup_Page is open, and SHALL send no Nudge from any other page or script.

### Requirement 4: The view model

**User Story:** As a maintainer, I want everything the popup shows to come from one pure function, so that every rule about the popup can be tested without a browser.

#### Acceptance Criteria

1. THE View_Builder SHALL take the last read Stored_State, or nothing before the first read, and a clock reading, and SHALL return a View_Model holding: whether the state is loaded, the Displayed_Signal, the Bar_Count, the Signal_Text, the Stage_Name, the Announce_Text, the Activity_Text, the Focus_Action, the Focus_Control label, the Countdown text or none, the Outcome_Text or none, the focus hint text, the Demo_Label or none, the Demo_Slider value or none, and the checked state of each Settings_Switch.
2. THE View_Builder SHALL compute its result from its arguments only, SHALL keep no state between calls, and SHALL use no Chrome API, DOM, storage, timer, clock or random number source.
3. THE View_Builder SHALL never throw for any valid Stored_State and any number, including NaN and infinities, as the clock reading.
4. THE View_Model SHALL contain only plain objects, strings, finite numbers, booleans and `null`.
5. WHEN the View_Builder is given no Stored_State, THE View_Builder SHALL return a View_Model marked not loaded, with the text "Tuning in…" in place of the Signal_Text and every control disabled.
6. THE Popup_Controller SHALL take every text, number and control state it writes to the DOM from the View_Model.

### Requirement 5: Signal meter

**User Story:** As a user, I want five reception bars like an old phone, so that I can read my signal at a glance.

#### Acceptance Criteria

1. THE View_Builder SHALL set the Bar_Count to 5 minus the Displayed_Stage.
2. FOR ALL signals a and b with `stageForSignal(a)` equal to `stageForSignal(b)`, THE View_Builder SHALL give the same Bar_Count for a and b.
3. FOR ALL signals a and b from 0 to 100 with a > b, THE Bar_Count for b SHALL be less than or equal to the Bar_Count for a.
4. FOR ALL signals from 0 to 100, THE Bar_Count SHALL be 5 exactly when the signal is in stage 0, and SHALL be 0 exactly when the signal is 0.
5. THE Bitmap_Meter SHALL draw five bars of rising height with hard edges, filled bars in phosphor green from the Popup_Palette and empty bars as outlines, with the first Bar_Count bars from the left filled.
6. THE Bitmap_Meter SHALL draw the Displayed_Signal with the Bitmap_Font at a whole-number scale, with every font pixel drawn as a hard-edged square.
7. THE Bitmap_Meter SHALL be hidden from assistive technology, because the Signal_Text and the Stage_Name carry the same information as text.

### Requirement 6: Signal text and stage name

**User Story:** As a user, including a screen-reader user, I want the signal as a number and a stage name, so that I do not have to count bars.

#### Acceptance Criteria

1. THE View_Builder SHALL set the Displayed_Signal to 0 when the Projected_State's `signal` is 0, to 1 when the signal is above 0 and below 1, and to the signal rounded down otherwise.
2. FOR ALL valid Stored_States and clock readings, the Displayed_Signal SHALL be an integer from 0 to 100, and `stageForSignal(Displayed_Signal)` SHALL equal `stageForSignal` of the Projected_State's `signal`.
3. FOR ALL valid Stored_States and clock readings, the Signal_Text SHALL be exactly "Signal N of 100" with N the Displayed_Signal, and the Bar_Count SHALL equal 5 minus `stageForSignal(N)`.
4. THE View_Builder SHALL set the Stage_Name to Clear, Weak, Poor, Bad, Failing or Off-air for Displayed_Stage 0, 1, 2, 3, 4 or 5.
5. THE Popup SHALL show the Signal_Text and the Stage_Name as text in the system font, next to the Bitmap_Meter.

### Requirement 7: What is happening now

**User Story:** As a user, I want one plain sentence saying whether my signal is draining or refilling and why, so that I understand what my browsing is costing.

#### Acceptance Criteria

1. WHEN the Activity is `passive` and the Displayed_Signal is above 0, THE View_Builder SHALL set the Activity_Text to "Draining fast: a feed, Short or autoplay is on screen."
2. WHEN the Activity is `intentional` and the Displayed_Signal is above 0, THE View_Builder SHALL set the Activity_Text to "Draining slowly: a video you chose is on screen."
3. WHEN the Activity is `passive` or `intentional` and the Displayed_Signal is 0, THE View_Builder SHALL set the Activity_Text to "No signal left: the site is off the air and blocked until signal returns. It refills while you are away from tracked sites."
4. WHEN the Activity is `away` and the Projected_State's `signal` is below 100, THE View_Builder SHALL set the Activity_Text to "Refilling while you are away from tracked sites."
5. WHEN the Activity is `away` and the Projected_State's `signal` is 100, THE View_Builder SHALL set the Activity_Text to "Full signal. Nothing is draining."
6. THE View_Builder SHALL compute the Activity with `combinedContextAt` from the Projected_State's `tabs` at its `settledAtMs`.

### Requirement 8: Focus session control

**User Story:** As a user, I want one button to start a focus session and to cancel it, so that earning signal back is one click away.

#### Acceptance Criteria

1. THE View_Builder SHALL set the Focus_Action to exactly one of `start` and `cancel`: `cancel` while the Projected_State's `focus` is a running session, and `start` otherwise.
2. FOR ALL valid Stored_States and clock readings, THE View_Model SHALL offer exactly one Focus_Action, so that start and cancel are never offered together.
3. WHILE the Focus_Action is `start`, THE View_Builder SHALL set the Focus_Control label to "Start <Session_Length_Text> focus session", using the length a `start-focus` Control_Message would give now: the Active_Config `focusSessionMinutes` × 60000 ms, divided by its `demoMultiplier` while demo mode is on.
4. WHILE the Focus_Action is `cancel`, THE View_Builder SHALL set the Focus_Control label to "Cancel focus session".
5. WHEN the Focus_Control is activated while the Focus_Action is `start`, THE Popup_Controller SHALL send one `start-focus` Control_Message.
6. WHEN the Focus_Control is activated while the Focus_Action is `cancel`, THE Popup_Controller SHALL send one `cancel-focus` Control_Message.
7. THE Popup SHALL show the Focus_Control as one button element whose label and action change in place, so that keyboard focus stays on the Focus_Control when the Focus_Action changes.
8. WHERE demo mode is on, WHILE the Focus_Action is `start`, THE View_Builder SHALL set the focus hint text to "Demo mode: a M-minute session runs in S seconds.", where M is the Active_Config `focusSessionMinutes` and S is the demo-mode length in seconds rounded up (for the defaults, "Demo mode: a 25-minute session runs in 25 seconds.").
9. WHERE demo mode is off, WHILE the Focus_Action is `start`, THE View_Builder SHALL set the focus hint text to "Stay away from tracked sites until the session ends to get signal back."
10. WHILE the Focus_Action is `cancel`, THE View_Builder SHALL set the focus hint text to "Opening a tracked site before the session ends abandons it."

### Requirement 9: Countdown

**User Story:** As a user in a focus session, I want to see how long is left, so that I know when my signal comes back.

#### Acceptance Criteria

1. WHILE the Projected_State's `focus` is a running session, THE View_Builder SHALL set the Countdown text to Countdown_Seconds written as minutes, a colon and two-digit seconds, followed by " left" (for example "18:42 left").
2. WHILE the Projected_State's `focus` is not a running session, THE View_Builder SHALL set no Countdown.
3. FOR ALL valid Stored_States with a running session and all clock readings, the Countdown_Seconds SHALL be an integer of at least 0 and at most the session's `lengthMs` / 1000 rounded up.
4. FOR ALL valid Stored_States with a running session and clock readings t1 ≤ t2, the Countdown_Seconds at t2 SHALL be less than or equal to the Countdown_Seconds at t1.
5. THE View_Builder SHALL compute the Countdown from the running session's own `startedAtMs` and `lengthMs`, so that a settings change during the session does not change the Countdown.
6. WHERE demo mode was on when the session started, THE View_Builder SHALL show the Countdown in the session's shortened real time (for example "0:25 left" at the start of a default demo session).

### Requirement 10: Last outcome

**User Story:** As a user, I want a plain statement of how my last focus session ended, so that I know whether it counted and, if not, why.

#### Acceptance Criteria

1. WHEN the Projected_State's `focus` is `null`, THE View_Builder SHALL set the Outcome_Text to "No focus session yet."
2. WHEN the Projected_State's `focus` is completed, THE View_Builder SHALL set the Outcome_Text to "Last session completed and added up to <focusBonus> signal (the maximum is 100).", with `focusBonus` from the Active_Config.
3. WHEN the Projected_State's `focus` is abandoned and `focusAbandonedBy` is `cancel`, THE View_Builder SHALL set the Outcome_Text to "Last session abandoned: you cancelled it. No signal was added."
4. WHEN the Projected_State's `focus` is abandoned and `focusAbandonedBy` is `tracked-site`, THE View_Builder SHALL set the Outcome_Text to "Last session abandoned: you opened a tracked site during it. No signal was added."
5. WHEN the Projected_State's `focus` is abandoned and `focusAbandonedBy` is `null`, THE View_Builder SHALL set the Outcome_Text to "Last session abandoned. No signal was added."
6. WHILE the Projected_State's `focus` is a running session, THE View_Builder SHALL set no Outcome_Text.
7. WHEN a running session's Session_End passes while the Popup_Page is open, THE Popup SHALL show the completed Outcome_Text within one Refresh_Interval, because the View_Builder completes the session through the Settler.

### Requirement 11: Settings

**User Story:** As a user, I want three simple switches, so that I can calm the effects, silence the hiss or turn on demo mode.

#### Acceptance Criteria

1. THE Popup SHALL show three switches labelled "Calm effects", "Mute effects sound" and "Demo mode", each checked exactly when the Projected_State's `calmEffects`, `muteEffectsSound` or `demoMode` setting is true.
2. WHEN a Settings_Switch is toggled, THE Popup_Controller SHALL send one `update-settings` Control_Message holding only that switch's setting with the switch's new value.
3. WHEN a read is applied after a Settings_Switch was toggled, THE Popup_Controller SHALL set the switch to the stored value, so that a rejected change shows the stored setting again.
4. THE Popup SHALL show a one-line description under each Settings_Switch: "Still effects with no motion or flicker." for Calm effects, "No hiss from the TV." for Mute effects sound, and "Time runs faster, for demonstrations." for Demo mode.

### Requirement 12: Demo mode label and slider

**User Story:** As a presenter, I want it to be obvious when demo mode is on and to set the signal directly, so that I can show every stage in seconds without misleading anyone.

#### Acceptance Criteria

1. WHILE the Projected_State's `demoMode` setting is true, THE View_Builder SHALL set the Demo_Label to "Demo mode is on: time runs <demoMultiplier> times faster.", with `demoMultiplier` from the Active_Config written without trailing zeros.
2. FOR ALL valid Stored_States and clock readings, THE View_Model SHALL hold a Demo_Label exactly when the `demoMode` setting is true.
3. THE Popup SHALL show the Demo_Label in amber from the Popup_Palette, directly below the Activity_Text.
4. WHILE the `demoMode` setting is true, THE View_Builder SHALL set the Demo_Slider value to the Displayed_Signal; WHILE the `demoMode` setting is false, THE View_Builder SHALL set no Demo_Slider value and THE Popup SHALL hide the Demo_Slider.
5. THE Demo_Slider SHALL be a range input from 0 to 100 in steps of 1, labelled "Set signal (demo)", with `aria-valuetext` equal to the Signal_Text of its value.
6. WHILE the Demo_Slider value changes, THE Popup_Controller SHALL send a `set-signal` Control_Message with the slider value at most once every 100 ms, and WHEN the Demo_Slider fires `change`, THE Popup_Controller SHALL send one `set-signal` Control_Message with the final value.
7. WHILE the Demo_Slider has focus and its value changed in the last 1000 ms, or a pointer is pressed on the Demo_Slider, THE Popup_Controller SHALL leave the Demo_Slider value as the user set it.

### Requirement 13: Try-it link

**User Story:** As a user, I want a link to the try-it page, so that I can show a friend both modes without installing anything.

#### Acceptance Criteria

1. WHERE TRY_IT_URL is not empty, THE Popup SHALL show a link with the text "Open the try-it page" whose `href` is TRY_IT_URL, opening in a new tab with `rel="noopener noreferrer"`.
2. WHERE TRY_IT_URL is empty, THE Popup SHALL show no Try_It_Link.
3. THE TRY_IT_URL constant SHALL be either the empty string or an absolute URL whose scheme is `https:`.
4. THE Popup SHALL make no network request; the Try_It_Link opens a page only when the user activates it.

### Requirement 14: Look

**User Story:** As a user, I want the popup to look like part of the same old hardware, so that it feels of a piece with the TV and the phone.

#### Acceptance Criteria

1. THE Popup SHALL use a dark tube-glass background, phosphor green for the meter and primary text, and amber for the Demo_Label and warnings, with every colour taken from the Popup_Palette.
2. THE Popup SHALL draw the title "BAD RECEPTION" and the Displayed_Signal in the Bitmap_Font, and SHALL show every other text in the system font stack (`system-ui`).
3. THE Popup SHALL load no font file and no web font.
4. FOR ALL text in the Popup and its background, the contrast ratio SHALL be at least 4.5:1 (WCAG 2 AA).
5. THE Popup_Palette SHALL contain no Saturated_Red.
6. THE Popup SHALL use only artwork and lettering of our own, with no real broadcaster, phone maker or network marks.

### Requirement 15: Keyboard and screen readers

**User Story:** As a keyboard or screen-reader user, I want every control reachable, named and clearly focused, so that I can use the popup without a mouse.

#### Acceptance Criteria

1. THE Popup SHALL build every control from a native element: the Focus_Control as `button`, each Settings_Switch as `input type="checkbox"` with `role="switch"`, the Demo_Slider as `input type="range"` and the Try_It_Link as `a`.
2. THE Popup SHALL give every control an accessible name equal to its visible label, through a `label` element or the element's own text.
3. THE Popup SHALL put every control in the Tab order in the order they are shown, with no positive `tabindex`.
4. WHILE a control has keyboard focus, THE Popup SHALL draw a focus outline at least 2 CSS pixels wide with a contrast ratio of at least 3:1 against the background.
5. WHEN the Focus_Control, a Settings_Switch or the Demo_Slider has keyboard focus, THE Popup SHALL let the user operate the control with the keys the native element supports (Enter or Space for the button and switches, arrow keys, Home and End for the slider).
6. THE Popup SHALL expose the title as a level-1 heading with the accessible name "Bad Reception".
7. WHILE the View_Model is not loaded, THE Popup SHALL mark every control disabled.

### Requirement 16: Live announcements

**User Story:** As a screen-reader user, I want the signal announced now and then as it changes, so that I hear what is happening without being interrupted every second.

#### Acceptance Criteria

1. THE Popup SHALL hold the Announce_Text in the Live_Region, and SHALL make no other element a live region except the Status_Line.
2. WHEN the first read is applied, THE Popup_Controller SHALL put the Announce_Text in the Live_Region.
3. THE Announcer SHALL decide to change the Live_Region exactly when the current Announce_Text differs from the text last put in the Live_Region and at least the Announce_Interval has passed since that text was put there.
4. FOR ALL sequences of Announce_Texts and non-decreasing clock readings, the times at which the Announcer changes the Live_Region SHALL be at least the Announce_Interval apart.
5. FOR ALL sequences of Announce_Texts and non-decreasing clock readings, WHEN the Announce_Text is the same text T at every reading from t onward, and c is the time of the last Live_Region change before t, the Live_Region SHALL hold T at every reading from the later of t and c + Announce_Interval onward.
6. THE Announcer SHALL be pure and SHALL use no DOM, timer, clock or random number source.
7. THE Status_Line SHALL be a polite live region.

### Requirement 17: Motion and flash safety

**User Story:** As a user who is sensitive to motion or flicker, I want the popup to stay still and calm, so that checking my signal is safe.

#### Acceptance Criteria

1. WHILE the Calm_Flag is true, THE Popup SHALL run no CSS transition and no CSS or script animation.
2. WHEN the `prefers-reduced-motion` match or the `calmEffects` setting changes while the Popup_Page is open, THE Popup SHALL apply the new Calm_Flag within one Refresh_Interval.
3. THE Popup SHALL make no element blink or flash, and SHALL change no element between light and dark more than 3 times in any 1000 ms window, apart from changes the user causes with the Demo_Slider.
4. THE Popup SHALL play no sound.

### Requirement 18: Recording why a session was abandoned

**User Story:** As a user, I want the extension to remember why my last session was abandoned, so that the popup can tell me.

#### Acceptance Criteria

1. THE Stored_State SHALL hold, in addition to the fields of extension-shell Requirement 1.1, the field `focusAbandonedBy`, whose value is `cancel`, `tracked-site` or `null`, and `version` SHALL stay 1.
2. WHEN the Event_Reducer abandons a running session because of a `cancel-focus` Control_Message, THE Event_Reducer SHALL set `focusAbandonedBy` to `cancel`.
3. WHEN the Event_Reducer abandons a running session because of a Viewing report, THE Event_Reducer SHALL set `focusAbandonedBy` to `tracked-site`.
4. WHEN the Event_Reducer starts a session, THE Event_Reducer SHALL set `focusAbandonedBy` to `null`.
5. THE Settler SHALL leave `focusAbandonedBy` unchanged.
6. IF the stored `focusAbandonedBy` is missing, is not `cancel` or `tracked-site`, or `focus` is not an abandoned session, THEN THE State_Repairer SHALL use `null`.
7. FOR ALL valid Stored_States and Event sequences, every Stored_State the Event_Reducer returns SHALL have `focusAbandonedBy` `null` unless `focus` is an abandoned session.
8. THE Stored_State with `focusAbandonedBy` SHALL still survive `structuredClone` and a `JSON.stringify` and `JSON.parse` round trip unchanged, and repair SHALL stay idempotent.

### Requirement 19: Errors and loading

**User Story:** As a user, I want the popup to stay calm and honest when something goes wrong, so that it never shows a wrong signal or throws.

#### Acceptance Criteria

1. WHILE no read has been applied, THE Popup SHALL show the not-loaded View_Model of Requirement 4.5.
2. IF a storage read fails, THEN THE Popup_Controller SHALL keep the last applied Stored_State, and WHILE no read has been applied THE Popup_Controller SHALL read again every Nudge_Interval.
3. IF a Control_Message other than a Nudge is rejected, gets no response or gets a response other than `{ ok: true, state }`, THEN THE Popup_Controller SHALL show "No answer from the extension. Try again." in the Status_Line.
4. WHEN a Control_Message other than a Nudge gets a `{ ok: true, state }` response, THE Popup_Controller SHALL clear the Status_Line.
5. THE Popup_Controller SHALL raise no uncaught error and leave no unhandled promise rejection for any storage value, message response or adapter failure.

### Requirement 20: Page security and DOM building

**User Story:** As a user, I want the popup to follow Chrome's extension security rules, so that it cannot run injected code.

#### Acceptance Criteria

1. THE Popup_Page SHALL load its script only through a `script` element with a `src` attribute naming a file in `dist/`, and SHALL contain no inline script and no inline event handler attribute.
2. THE Popup_Page SHALL load its styles only from a stylesheet file in `dist/`.
3. THE Popup_Controller SHALL build every element with `createElement` (or `createElementNS`), set text only through `textContent`, and attach listeners only with `addEventListener`.
4. THE lint step SHALL fail if any module in `src/popup/` uses `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` or `new Function`, or uses the `chrome` global.
5. THE Popup SHALL reach Chrome only through the Platform_Adapters in `src/platform/`.

### Requirement 21: Build

**User Story:** As the operator, I want the popup built and checked with the rest of the extension, so that a broken popup fails the build instead of failing in Chrome.

#### Acceptance Criteria

1. WHEN `npm run build` is run, THE Build SHALL write `popup.html`, the popup script and the popup stylesheet into `dist/`, next to the existing bundles.
2. THE Build SHALL produce the popup script as one file with no import of another file at run time.
3. WHEN the Build has written `dist/`, THE Dist_Check SHALL also fail the Build if `action.default_popup` names a missing file, if `popup.html` contains a `script` element without a `src` attribute or an attribute whose name starts with `on`, or if the popup script contains `eval(`, `new Function`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource` or `sendBeacon`.
4. WHEN `npm run dev` is run, THE Build SHALL rebuild the popup files on every source change.
5. THE Build SHALL keep `npm test` and `npm run lint` working, and SHALL add no runtime dependency.

### Requirement 22: Purity and portability

**User Story:** As a maintainer, I want the popup's decisions to run in plain tests, so that the meter, the texts and the countdown can be property-tested.

#### Acceptance Criteria

1. THE View_Builder, the Announcer, the text-formatting helpers and the Popup_Palette SHALL be importable in a plain Node Vitest environment without a DOM or Chrome.
2. THE lint step SHALL fail if the modules of criterion 1 import from `src/platform/`, or use the globals `chrome`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance` or `Math.random`, or call `Date.now`.
3. THE Popup_Controller SHALL receive the Platform_Adapters and the page environment as arguments, so that tests can run it with the Fakes.
4. THE View_Builder SHALL take stage thresholds only from `stageForSignal` and `STAGE_THRESHOLDS` in `src/content/shared/stages.ts`.
5. THE modules added by this spec SHALL use named exports only, SHALL have no `any` type, and SHALL have a doc comment on every public function that states its invariants.

### Requirement 22A: The weekly report section (task 24)

**User Story:** As the user, I want to see how the week went without leaving the popup.

#### Acceptance Criteria

1. THE Popup SHALL show a collapsed native `details` element named "This week" in the Settings panel, so it is reachable and operable by keyboard and named for screen readers; it adds no control that sends a message.
2. WHEN the state is loaded, THE section SHALL hold five lines in plain words and whole minutes, computed from the projected state's weekly record: "Time on feeds: N minutes" (passive), "Time on chosen videos: N minutes" (intentional), "Times off the air: N", "Focus sessions completed: N" and "Busiest day: <weekday>" ("none yet" with no viewing time); minutes are the week's total seconds divided by 60 and rounded down, with "1 minute" for one.
3. A missing record SHALL read as an empty one; nothing in the section SHALL be shown before the first read.

### Requirement 23: Drain and refill rates (amendment)

**User Story:** As a user, I want to set how fast my signal drains and refills, so that the friction matches my own limits.

#### Acceptance Criteria

1. THE Popup SHALL show, at the end of the Settings_Switches panel, a native `details` element with the summary "Rates", collapsed when the popup opens.
2. THE Rates section SHALL hold four labelled number inputs: "Passive drain per minute", "Intentional drain per minute", "Refill while away per minute" and "Focus bonus", each with the `DEFAULT_CONFIG` value as its placeholder, and each starting with the stored `rateOverrides` value for its field, or empty when there is none.
3. THE Rates section SHALL accept, for each field on its own, an empty field (the default) or a decimal number in the range `validateConfig` accepts: 0 or more for the three rates and 0 to 100 for the focus bonus.
4. THE Rates section SHALL require the passive drain to be greater than the intentional drain, each taken as its typed value or, when empty, its default.
5. IF a field breaks criterion 3 or 4, THEN THE Popup SHALL mark that field with `aria-invalid="true"` and a short plain message linked by `aria-describedby`, and SHALL send nothing when the user saves, showing "Rates not saved: fix the marked fields." in the Status_Line.
6. WHEN the user saves (the "Save rates" button or Enter in a field) and every field passes criteria 3 and 4, THE Popup_Controller SHALL send one `update-settings` Control_Message whose `settings` holds only `rateOverrides`: the stored overrides without the four fields, plus each non-empty field's number.
7. WHEN the user activates "Reset to defaults", THE Popup_Controller SHALL send one `update-settings` Control_Message with `rateOverrides` `{}`.
8. THE decision of criteria 2 to 7 SHALL be made by a pure function from the stored overrides and the typed texts to each field's state and the overrides to send, using no DOM, Chrome API, timer, clock or random source.
9. FOR ALL stored overrides and typed texts, nothing SHALL be sent unless every field is empty or valid and the passive drain is greater than the intentional drain; resetting SHALL always produce empty overrides; and a valid set of overrides, written into the fields, sent and stored, SHALL read back unchanged.
10. THE Rates section SHALL be fully usable by keyboard (the summary, each input and both buttons are native controls in source order) and SHALL be disabled until the first read is applied (Requirement 15.7).
