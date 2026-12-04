# Requirements Document

## Introduction

The product owner tried the extension on real YouTube and Instagram and changed the direction (see `product.md`, `effects-style.md` and `accessibility.md`). Two things change:

1. A device is drawn on every page of a tracked site, at every stage including full signal: an old television cabinet around the whole browser window on YouTube, and on Instagram and X a phone-sized handset over the site's main column, with the rest of the window covered by a dark backdrop. Since tasks 37 to 41 the Instagram and X tab is moved into its own phone-sized window, where a slim handset frames it. The effects now cover the whole screen of the device, not parts of the page.
2. At signal 0 the site is off the air and blocked: the screen is opaque, the site gets no input, its media is paused, until signal returns or an antenna or raise-phone burst runs.

This spec changes the Effects_Hook (`src/content/shared/mount.ts`) and adds the Device module beside it. The renderers from the `reception-effects` spec are reused as they are, with one new option on the Phone_Renderer. The try-it page mounts the renderers directly and is not affected. The rules in `reception-effects` that said nothing is ever blocked, that overlays never take pointer events, that the page's navigation and controls are never covered and that audio is never stopped are amended where they stand, pointing here.

## Glossary

- **Device**: the TV_Cabinet or the Handset, drawn by `src/content/shared/device.ts`.
- **TV_Cabinet**: the old television drawn around the window on YouTube.
- **Handset**: the old, phone-sized candy-bar mobile phone drawn over the Main_Column on Instagram and X (Requirement 11). Before task 30 it was drawn around the whole window.
- **Frame_Strips**: the four parts of the Device around the Screen: top, bottom, left and right. On the Handset they are the part of the body above the Screen, the Keypad_Deck below it, and the two sides.
- **Screen**: the area inside the Frame_Strips, from `frameLayout` (TV) or `handsetFrame` (Handset). The site shows through it at its normal size. On the Handset it is a phone-sized window over the Main_Column.
- **Frame_Layout**: the pure function `frameLayout(kind, viewport)` in `src/content/shared/frame-layout.ts`. It lays out the TV_Cabinet.
- **Handset_Layout**: the pure function `handsetFrame(viewport, column, limits, badge)` in the same module: the Handset's body, Screen, Frame_Strips, parts and Backdrop.
- **Main_Column**: the box of the site's main content column, from `findMainColumn` in the Selector_Module (Requirement 12).
- **Backdrop**: the plain, very dark, opaque cover over every part of the window outside the Handset's body.
- **Keypad_Deck**: the Handset's bottom strip: the full deck (two soft keys, a D-pad, a 4 × 3 keypad and the Raise_Phone_Control) or, on a short window, the Deck_Strip of task 28 (soft keys, D-pad, one row of twelve keys and the control).
- **Column_Settle**: the pure reducer `settleColumn` in `src/content/shared/column-settle.ts` that decides when the Handset follows a moved Main_Column.
- **Whole_Screen_Treatment**: the TV_Renderer's Viewport_Screen treatment, or the Phone_Renderer's feed layers, fitted to the whole Screen.
- **Displayed_Signal**: the signal of the Displayed_Reading from `modelFrame` (reception-effects).
- **Burst**: an antenna or raise-phone burst; running while `modelFrame`'s phase is `burst`.
- **Blocked**: the off-air state of Requirement 6.
- **Off_Air_Cover**: our opaque element over the Screen while Blocked.
- **Own_Control**: an element we inject that takes input: the Antenna_Control and Raise_Phone_Control on the Device.
- **Input_Filter**: the capture-phase listeners on the window that stop input while Blocked.
- **Pause_Ledger**: the set of media elements the Device paused during the current block.
- **Lamp_Level**: the brightness of the TV_Cabinet's power lamp, 0..1.
- **Device_Options**: `{ windowFrame, offAirBlock }`, given to `createEffectsHook`.
- **Phone_Window**: a `popup`-type Chrome window about 430 px wide holding one Instagram or X tab, so the site lays itself out for a phone (tasks 37 to 41).
- **Phone_Window_Request**: the message `{ type: 'phone-window', availHeight }` a phone-mode content script sends to ask for its tab to be moved into a Phone_Window.
- **Phone_Window_Setting**: the stored setting `phoneWindow`, on by default: "Phone window", "Open Instagram and X in a phone-sized window."
- **Slim_Handset**: the Handset drawn when the window is 600 px wide or less: a 44 px top strip, 6 px sides and a 10 px chin, with no keypad (Requirement 15).

## Decisions

- **The Device lives in the hook layer, not in the renderers.** The renderers keep their contracts; the try-it page, which mounts them directly, keeps working unchanged and never shows a window frame or a block.
- **Our own antenna and raise-phone controls.** The Device draws its own Antenna_Control (on the cabinet's control strip) and Raise_Phone_Control (on the handset's bottom strip). The hook passes `showControl: false` to the renderers while the Device is on, so their own in-picture controls stay hidden.
- **Uses at stage 0 are ignored.** The controls are always drawn, but a use counts only when the model's `showControl` is true (live stage 1 or above, or a Burst or ease running), so fiddling at full signal does not spend the shrinking bursts. While a use would not count the control carries `aria-disabled="true"`.
- **Three hosts, fixed stacking.** The Device's frame host is at z-index 2147483647, the Whole_Screen_Treatment at 2147483646 and the Off_Air_Cover at 2147483645, all on `document.documentElement`. The cover sits under the treatment, so the renderer's sign-off, test card and No Service panel are what the user sees, and the cover guarantees that nothing of the site shows through, whatever the renderer draws.
- **The off-air line is drawn by the Device.** "BACK ON AIR AFTER A BREAK" (TV) and "NO SERVICE - TRY AGAIN LATER" (phone) are drawn in the Bitmap_Font on a plate in the frame host, over the lower part of the Screen, only while Blocked. The test card and panel code are not changed.
- **Fail open.** If the hook or the Device throws, every renderer, the Device and the block are torn down, so an error can never leave the site stuck behind a cover.
- **Two TV renderers on watch and Shorts pages.** The Whole_Screen_Treatment covers the whole Screen on every YouTube page; on watch and Shorts pages the player renderer stays underneath, drawing the degraded picture inside the player (also in fullscreen).
- **Keys.** While Blocked, key events that do not come from an Own_Control are stopped in the capture phase. Their default is prevented only for keys that would act on the page (Enter, Space, arrows, Page Up and Down, Home, End, Backspace and printable characters) and only with no Ctrl, Alt or Meta held. Tab, Escape and function keys keep their defaults, so focus can reach our controls and browser shortcuts are untouched.
- **Frame and screen strip sizes.** TV: 16 px top and sides, 56 px bottom. On a window smaller than the strips allow, the strips shrink so the Screen keeps at least half of each dimension. The Handset's sizes are in Requirement 11 (task 30); its old window-wide strips (10 px sides, 28 px top, 56 px bottom) survive only as the 56 px Deck_Strip.
- **The Handset goes to the content (task 30).** The page is never rescaled or restyled, so the Handset is placed over the Main_Column, which the operator measured on the real sites at 1512 × 758: Instagram home posts (`main article`) 470 px wide at x = 330, Instagram Reels' visible `main video` 406 × 726 centred, and X's `[data-testid="primaryColumn"]` 600 px wide at x = 399. Only the column's horizontal extent is used: the Screen is as tall as the window allows.
- **Settling (task 30).** The Main_Column is measured again on resize, on in-page navigation (a changed `location.href` or `popstate`) and at most every 250 ms while the page's DOM changes. The Handset moves only after the column has moved more than 8 px and then stayed within 8 px of its new place for 300 ms, so it never jitters. A move is a jump, never an animation.
- **The phone window (tasks 37 to 41).** An extension cannot change the width a page sees inside a wide tab, and instagram.com refuses to be framed (X-Frame-Options: DENY), so the only way to the sites' real mobile layout is a phone-sized window. The content script asks once per page load; the worker moves the tab only out of a `normal` window, so a tab already in a `popup` window (ours, or one the user has made wide again) is never moved, which also rules out a loop. Moving a tab keeps its document, so nothing reloads; the Device relayouts on `resize`. The request carries the screen's available height and the worker limits it to 600..900 px. Any failure leaves the tab where it is.
- **Which Handset (tasks 37 to 41).** The pure `phoneFrame` chooses: 600 px wide or less gives the Slim_Handset, wider gives the phone-sized Handset of Requirement 11 unchanged. 600 px is also the width above which the page asks for a Phone_Window, so a page asks exactly when it would get the wide fallback.
- **The chin (tasks 37 to 41).** The Slim_Handset's 10 px chin is the only part along the bottom. These sites put their own navigation bar there on a phone (about 50 px tall), so the chin covers at most its lowest 10 px and never its icons; nothing else is drawn below the Screen.

## Requirements

### Requirement 1: Frame layout

**User Story:** As a viewer, I want the device to frame the window without swallowing it, so that the site stays usable on any window size.

#### Acceptance Criteria

Since task 30 this requirement lays out the TV_Cabinet only; `frameLayout('phone', …)` is kept for its 56 px bottom strip, which is the Deck_Strip. The Handset is laid out by Requirement 11.

1. THE Frame_Layout SHALL be a pure, total function of the Device kind and the viewport box, with no DOM, clock or Chrome access.
2. THE Frame_Layout SHALL return the Screen and the four Frame_Strips, all inside the viewport, with the Screen of positive width and height for any viewport whose width and height are at least 1 px; a non-finite or smaller size SHALL count as 1 px.
3. THE Frame_Strips SHALL NOT overlap the Screen, and together with the Screen SHALL cover the viewport.
4. THE Frame_Layout SHALL use the full strip sizes of the Decisions whenever the viewport is at least `MIN_FULL_FRAME` (480 × 360 px), and the Screen SHALL then keep at least `MIN_SCREEN_SHARE_FULL` (0.7) of the viewport's area.
5. WHEN the viewport is smaller, THE Frame_Layout SHALL shrink the strips so that the Screen keeps at least `MIN_SCREEN_SHARE_EDGE` (0.5) of the viewport's width and of its height.
6. THE Frame_Layout SHALL give every edge in whole CSS pixels when the viewport's size is in whole pixels, and SHALL never give −0.

### Requirement 2: TV cabinet

**User Story:** As a YouTube viewer, I want the window to look like an old television, so that the decay reads as hardware.

#### Acceptance Criteria

1. ON every YouTube page the content script runs on, THE Device SHALL draw the TV_Cabinet: a bezel along the top and sides, rounded inner screen corners, and a control strip along the bottom.
2. THE control strip SHALL hold the maker's badge "BAD RECEPTION" in the Bitmap_Font, two knobs, a speaker grille, a power lamp, screws, and the Antenna_Control: a native button named "Adjust antenna" drawn as a rabbit-ears antenna standing on the cabinet.
3. THE power lamp's brightness SHALL be the Lamp_Level of the Displayed_Signal, which never rises as the signal falls, and never flashes.
4. THE Antenna_Control SHALL count one use per drag of at least 12 CSS px, and one use per keyboard activation (Enter or Space), and SHALL pass the event's time to the Effects_Model.
5. THE TV_Cabinet SHALL be drawn with CSS and SVG built through `createElement` and `createElementNS` only, with bevels, a highlight and screws, using no real maker's marks.

### Requirement 3: Handset

**User Story:** As an Instagram or X user, I want the window to look like an old mobile phone, so that the decay reads as a phone losing its network.

#### Acceptance Criteria

1. ON every Instagram and X page the content script runs on, THE Device SHALL draw the Handset: in a window 600 px wide or less, the Slim_Handset of Requirement 15 (tasks 37 to 41); in a wider window, over the Main_Column as Requirements 11 and 12 say: an upright, phone-sized candy-bar body with, above the Screen, the reception bars, the maker's badge and an earpiece grille, and below it the Keypad_Deck with two soft keys, a D-pad, a 4 × 3 keypad with Bitmap_Font digits and the Raise_Phone_Control, drawn in the style of the try-it page's handset (amended by task 30).
2. THE reception bars SHALL show `5 − stage` of the Displayed_Reading, hard-edged, with no gradient.
3. THE Raise_Phone_Control SHALL be a native button named "Raise phone"; each activation (click, tap, Enter or Space) SHALL count one use.
4. THE Handset SHALL be drawn with CSS and SVG built through `createElement` and `createElementNS` only, with seams and a highlight, using no real maker's marks.

### Requirement 4: The device is always there

**User Story:** As a viewer, I want the frame present at every stage, so that the device is part of the site rather than a warning.

#### Acceptance Criteria

1. THE Device SHALL be present at every signal from 0 to 100, including full signal, and on every page of a tracked site, while the Classification is tracked; it SHALL be removed when the page is untracked or the content script stops.
2. THE Device SHALL be one fixed host on `document.documentElement` with an open shadow root, above the page; every injected node SHALL be inside that shadow root.
3. THE Frame_Strips SHALL take pointer events, so nothing under them can be clicked; the Screen area of the frame host SHALL take none. On the Handset the Backdrop SHALL take pointer events too, and a wheel or touch scroll that starts on the Backdrop or the Handset's body SHALL NOT scroll the page (task 30).
4. AT stage 0 with no Burst, THE page inside the Screen SHALL be untouched: no treatment host is attached and the frame draws nothing inside the Screen.
5. THE Device SHALL never remove, move or rewrite a node of the page, and SHALL never navigate or reload it.

### Requirement 5: Whole-screen effects

**User Story:** As a viewer, I want the effects to cover the whole screen, so that no part of the site escapes the decay.

#### Acceptance Criteria

1. IN Mode `tv`, from stage 1 THE Whole_Screen_Treatment SHALL cover the entire Screen on every YouTube page, with no gap for the masthead or side guide.
2. ON watch and Shorts pages THE player renderer SHALL keep drawing the degraded picture inside the player, underneath the Whole_Screen_Treatment.
3. IN Mode `phone`, THE LCD treatment, the image reveal, the Searching_Panel and the No_Service_Panel SHALL cover the entire Screen; no navigation is left uncovered. Since task 30 the Screen is the Handset's phone-sized screen, so every phone treatment and the Off_Air_Cover stay inside it and nothing of them is drawn on the Backdrop.
4. THE Phone_Renderer SHALL accept an optional `screen` box getter that, when given, replaces the Feed_Region's box as the area its feed layers cover; with it left out the renderer behaves as before.

### Requirement 6: Off-air block

**User Story:** As someone limiting my time, I want the site to stop working at zero, so that the decay has an end.

#### Acceptance Criteria

1. THE page SHALL be Blocked exactly when the off-air block is on, the Displayed_Signal is exactly 0 and no Burst is running, in normal and in calm mode.
2. WHILE Blocked, THE Off_Air_Cover SHALL be fully opaque (opacity 1) over the whole Screen and take pointer events, so nothing of the site can be seen or clicked; the TV shows the sign-off then the test card and the phone shows No Service above it.
3. THE block SHALL lift on the first frame or reading where the Displayed_Signal is above 0 or a Burst is running; during a Burst the site SHALL be fully usable for the Burst's length.
4. WHILE Blocked in calm mode, THE block SHALL apply in the same way, with no motion added.

### Requirement 7: Input while blocked

**User Story:** As someone limiting my time, I want no input to reach the site while it is off the air, while my browser and the device's own controls still work.

#### Acceptance Criteria

1. WHILE Blocked, THE Input_Filter SHALL stop, in the capture phase on the window, every pointer, mouse, click, touch, wheel and key event whose composed path holds no Own_Control.
2. WHILE Blocked, THE Input_Filter SHALL prevent the default of wheel, touch-move, mouse-down and click events that it stops, and of key events as the Decisions state; it SHALL never prevent the default of a key event with Ctrl, Alt or Meta held, or of Tab, Escape or a function key.
3. THE Own_Controls SHALL stay reachable and usable with Tab, Enter and Space, and by pointer, while Blocked.
4. WHILE not Blocked, THE Input_Filter SHALL stop and prevent nothing.

### Requirement 8: Media and fullscreen while blocked

**User Story:** As someone limiting my time, I want the site's sound and video to stop at zero and come back where they were.

#### Acceptance Criteria

1. WHEN the page becomes Blocked, THE Device SHALL pause every video and audio element in the document that is playing (not paused and not ended), and add it to the Pause_Ledger.
2. WHILE Blocked, any media element that starts playing SHALL be paused again and added to the Pause_Ledger once.
3. WHEN the block lifts, THE Device SHALL resume exactly the elements in the Pause_Ledger that are still connected and still paused, each once, and clear the Pause_Ledger; an element the Device did not pause SHALL never be resumed.
4. WHEN the page becomes Blocked while the document is in fullscreen, or enters fullscreen while Blocked, THE Device SHALL leave fullscreen.

### Requirement 9: Off-air words and limits

**User Story:** As a viewer at zero, I want to know in the device's own voice that the picture comes back, and I want my browser left alone.

#### Acceptance Criteria

1. WHILE Blocked, THE Device SHALL draw one line in the Bitmap_Font over the Screen: "BACK ON AIR AFTER A BREAK" on the TV and "NO SERVICE - TRY AGAIN LATER" on the phone.
2. WHEN the page becomes Blocked, THE Device SHALL announce once, through a polite live region in its shadow root, "Off the air. This site is blocked until signal returns. Time away from tracked sites brings it back."
3. THE Antenna_Control or Raise_Phone_Control SHALL stay visible and usable while Blocked.
4. THE Device SHALL never call `preventDefault` on `beforeunload`, never navigate, reload or rewrite the page, and never interfere with closing the tab or any browser control.

### Requirement 10: Options, tools and related wording

**User Story:** As a maintainer, I want the frame and the block to be switchable, testable on the fixture, and the rest of the project to agree with the new rules.

#### Acceptance Criteria

1. THE module `src/content/shared/mount.ts` SHALL export `createEffectsHook(options)` with Device_Options `windowFrame` and `offAirBlock` (both default true), and `mountEffects` SHALL equal the hook with the defaults. With `windowFrame` false the Screen is the whole viewport and the renderers show their own controls; with `offAirBlock` false the page is never Blocked.
2. THE try-it page SHALL keep mounting the renderers directly, so it shows no window frame and no block; its spec SHALL say that any use of the hook there passes both options as false.
3. THE browser-check fixture SHALL accept `view=window` in both modes, which mounts the Device with the Whole_Screen_Treatment over the fixture page, block included. In phone mode the Handset is placed over the fixture feed's column.
4. THE popup and the try-it page SHALL NOT say that nothing is ever blocked; where they describe zero they SHALL say the site is off the air and blocked until signal returns.
5. THE `reception-effects` requirements, design and tests that state the old rules (nothing blocked, overlays never take pointer events, the page's controls and navigation never covered, audio never stopped) SHALL be amended where they stand, pointing to this spec.
6. THE popup stylesheet SHALL NOT fix the height of `html` or `body`, so Chrome can grow the popup when a session's outcome text appears.
7. THE Property 14 test in `tests/content/shared/effects-model.property.test.ts` SHALL run well under its 5 second timeout without weakening what it checks.
8. THE specs, code, comments and try-it page SHALL describe Bad Reception as a product in its own right; the try-it page addresses a visitor.

### Requirement 11: The phone-sized Handset (task 30)

**User Story:** As an Instagram or X user on a wide window, I want the handset to be the size and shape of a phone, so that it reads as a phone and not as a frame stretched around the window.

#### Acceptance Criteria

1. THE Handset_Layout SHALL be a pure, total function of the viewport box, the Main_Column box (or null), the Screen width limits and the badge size, with no DOM, clock or Chrome access; sizes that are not finite or below 1 count as 1 and non-finite offsets as 0, as in Requirement 1.
2. THE Screen width SHALL be the Main_Column's width rounded to a whole pixel and limited to 360 to 480 px on Instagram and 360 to 600 px on X; with no Main_Column it SHALL be 420 px. The body SHALL be the Screen width plus a 12 px side either side.
3. THE body SHALL stand 12 px below the window's top and end 12 px above its bottom; above the Screen it has a 44 px part with the earpiece grille centred and, under it, the reception bars' LCD window at the left and the maker's badge centred; below the Screen it has the full Keypad_Deck (162 px) whenever that leaves the Screen at least 320 px tall, and the 56 px Deck_Strip otherwise.
4. WHEN the window is too short even for the Deck_Strip, THE margins, the top part and the Deck_Strip SHALL shrink together so that the Screen keeps at least half the window's height.
5. WHEN the window is narrower than the body, THE body SHALL take the whole window (no margins) and the sides shrink to at most a quarter of the width each, so that no Backdrop is left.
6. THE Screen SHALL lie inside the body and the body inside the window, both with positive width and height, and the Backdrop pieces together with the body SHALL cover the window exactly, without overlapping each other or the body.
7. THE Screen's centre SHALL be the Main_Column's centre (within half a pixel of rounding) whenever the body fits there inside the window, and otherwise the nearest position that keeps the body inside the window; with no Main_Column it SHALL be the window's centre.
8. THE parts SHALL not overlap one another; the full Keypad_Deck places two soft keys and a D-pad in one row with the Raise_Phone_Control at the right, and the 4 × 3 keypad under them; any part except the LCD window and the control that does not fit is left out, and from a 48 px wide window whose parts are at full size every part lies inside its strip.
9. THE Backdrop SHALL be a plain, very dark, opaque colour, above the page and under the body, taking pointer events, hidden from screen readers, with no gradient, motion or text.

### Requirement 12: Following the Main_Column (task 30)

**User Story:** As an Instagram or X user, I want the handset to sit over the posts wherever the site puts them, and to stay still while the page shifts a little.

#### Acceptance Criteria

1. THE Selector_Module SHALL export `findMainColumn(doc, site)`: on Instagram the box of the first `main article` in the viewport, else the box of the largest visible `main video`, else null; on X the box of the first visible `[data-testid="primaryColumn"]`, else null. It reads the page only, never throws and logs nothing. The choice SHALL be made by a pure `pickMainColumn` tested in Node.
2. THE Device SHALL measure the Main_Column when it is mounted, on `resize`, on in-page navigation (`popstate`, or a changed `location.href` seen by a later measurement request), when the document becomes visible, and at most every 250 ms while a MutationObserver on the document reports changes; it SHALL measure nothing while the document is hidden.
3. THE Column_Settle SHALL place the first measurement at once; after that it SHALL never move the Handset for a measured column within 8 px of the placed one (left and right edges, a missing column counting as far from any box); a column more than 8 px away SHALL be placed once it has stayed within 8 px of where that run began for at least 300 ms, and the Device SHALL measure again when that time is due so it always catches up.
4. THE Handset SHALL be laid out from the placed column only, so a column that moves and comes back within 300 ms never moves it.

## Notes for task 30

- The Screen is taller than it is wide where the window allows: at the operator's 1512 × 758 window the Instagram Screen is 470 × 528. X's 600 px column gives a 600 × 528 Screen; the owner's width rule (take the column's width, up to 600 px) comes first.

### Requirement 13: The phone window (tasks 37 to 41)

**User Story:** As an Instagram or X user, I want the site in a phone-sized window, so that it shows its real mobile layout inside the handset.

#### Acceptance Criteria

1. THE pure `shouldAskForPhoneWindow({ mode, innerWidth, topFrame, phoneWindow })` SHALL be true exactly when the mode is `phone`, the frame is the top frame, `innerWidth` is a number above 600 and the Phone_Window_Setting is on.
2. WHEN a phone-mode page loads and that function is true for the stored setting (repaired with the State_Repairer), THE content script SHALL send one Phone_Window_Request with the screen's available height; it SHALL catch every failure, send nothing else, and never navigate or reload the page.
3. THE Phone_Window_Request SHALL be accepted only as a plain object with exactly `type` `phone-window` and a finite number `availHeight`, from a sender that is a tab's active top document (`frameId` 0, Document_Lifecycle `active`), with a safe-integer tab id and window id of 0 or more and a `url` whose host is an Instagram or X host in `TRACKED_HOSTS`; never from an extension page, a sub-frame or a departing, cached or prerendered document. Validation SHALL never throw.
4. WHEN it accepts a Phone_Window_Request, THE Service_Worker SHALL look up the sender's window and, only when its type is `normal`, call `chrome.windows.create({ tabId, type: 'popup', width: 430, height, focused: true })` with `height` the request's `availHeight` rounded and limited to 600..900 px; a tab in any other window, or a window that cannot be read, SHALL be left alone.
5. THE Service_Worker SHALL make at most one move per accepted request, read and write no Stored_State for it, and swallow every error; the response is `{ ok: true, moved }`, or `{ ok: false }` when the request is rejected.
6. THE windows access SHALL go through a thin adapter in `src/platform/` with an in-memory Fake; the manifest's permissions SHALL stay `storage` and `alarms`.

### Requirement 14: The Phone_Window_Setting (tasks 37 to 41)

**User Story:** As a user, I want to turn the phone window off, so that the sites stay in my normal window if I prefer.

#### Acceptance Criteria

1. THE stored settings SHALL hold `phoneWindow`, true in the fresh state and repaired to true when missing or not a boolean, with every other field of the state unchanged by that repair.
2. THE `update-settings` message SHALL accept `phoneWindow` as a boolean, like the other flags.
3. THE popup SHALL show a fourth Settings_Switch after Demo mode, labelled "Phone window" with the description "Open Instagram and X in a phone-sized window.", sending only `{ phoneWindow: value }` through `update-settings`.

### Requirement 15: The Slim_Handset (tasks 37 to 41)

**User Story:** As an Instagram or X user in a phone window, I want the handset to frame the window without hiding the site's own phone navigation.

#### Acceptance Criteria

1. THE pure `phoneFrame(viewport, column, limits, badge)` SHALL give the Slim_Handset when the sanitised viewport is 600 px wide or less and exactly `handsetFrame(viewport, column, limits, badge)` otherwise.
2. THE Slim_Handset SHALL take the whole window with no Backdrop: a top strip of 44 px, sides of 6 px and a chin of 10 px, shrunk only so the Screen keeps at least half of each side; the Screen is everything inside them.
3. FOR every window from 320 to 600 px wide and of any height from 120 px, the Screen SHALL have positive area, its bottom SHALL be exactly the chin's height (at most 10 px) above the window's bottom, and no strip SHALL overlap it.
4. THE top strip SHALL hold the LCD window with the reception bars at the left, the maker's badge, the earpiece grille and the Raise_Phone_Control at the right; the badge and the grille are each left out unless they keep 8 px across the strip from the LCD window and the control; from a 320 px wide window no two parts overlap and, at full strip size, every part lies in the top strip. There SHALL be no soft keys, D-pad or keypad.
5. THE Slim_Handset SHALL be drawn with the Handset's materials, with rounded upper corners and a chin with rounded lower corners; the Raise_Phone_Control keeps its name, its keyboard use and its use rules.

### Requirement 16: The Handset keys (tasks 44 and 45)

**User Story:** As an Instagram or X user in a wide window, I want the handset's keys to work, so that I use the site through the phone.

#### Acceptance Criteria

1. THE pure `keyAction(key, site, blocked)` SHALL be total and give: `back` for the left soft key; `go` to "/" for the right soft key (home); `scroll` up and down for the D-pad's up and down keys; nothing for the D-pad centre; on `instagram` the digits 1 to 4 `go` to "/", "/explore/", "/reels/" and "/direct/inbox/"; on `x` (x.com and twitter.com) to "/home", "/explore", "/notifications" and "/messages"; nothing for any other key or site; and nothing at all while `blocked` is true.
2. EVERY `go` path SHALL start with one "/" and contain no backslash, so it stays on the site the page is on; the Device SHALL navigate only to the page's own origin and not at all when the page is already on that path.
3. A scroll key SHALL scroll the page by 85% of the Screen's height, with `behavior: 'smooth'` unless calm mode is on and `'auto'` when it is.
4. EACH key on the wide Handset SHALL be a `button` with an accessible name from `keyLabel` ("Back", "Home", "Scroll up", "Scroll down", "Select", "Search, key 2", "Key 5"), reachable by Tab, with a visible pressed state and focus ring; keys the Handset hides (the Slim_Handset has none) are not focusable.
5. THE keys SHALL count as Own_Controls for the Input_Filter, and a press SHALL do nothing while the page is Blocked; during a Burst the block is lifted and the keys work. Keys carry `aria-disabled` while Blocked. A press stops at the key and is not seen by the site.
6. THE navigation is the user's own key press: the Effects never navigate, reload or rewrite the page on their own (Product principle "Block only at zero" is unchanged).
