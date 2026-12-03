# Requirements Document

## Introduction

The product owner tried the extension on real YouTube and Instagram and changed the direction (see `product.md`, `effects-style.md` and `accessibility.md`). Two things change:

1. A device is drawn around the whole browser window on every page of a tracked site, at every stage including full signal: an old television cabinet on YouTube, an old handset on Instagram and X. The effects now cover the whole area inside it, not parts of the page.
2. At signal 0 the site is off the air and blocked: the screen is opaque, the site gets no input, its media is paused, until signal returns or an antenna or raise-phone burst runs.

This spec changes the Effects_Hook (`src/content/shared/mount.ts`) and adds the Device module beside it. The renderers from the `reception-effects` spec are reused as they are, with one new option on the Phone_Renderer. The try-it page mounts the renderers directly and is not affected. The rules in `reception-effects` that said nothing is ever blocked, that overlays never take pointer events, that the page's navigation and controls are never covered and that audio is never stopped are amended where they stand, pointing here.

## Glossary

- **Device**: the TV_Cabinet or the Handset, drawn by `src/content/shared/device.ts`.
- **TV_Cabinet**: the old television drawn around the window on YouTube.
- **Handset**: the old mobile phone drawn around the window on Instagram and X.
- **Frame_Strips**: the four parts of the Device around the Screen: top, bottom, left and right.
- **Screen**: the area of the viewport inside the Frame_Strips, from `frameLayout`. The site shows through it at its normal size.
- **Frame_Layout**: the pure function `frameLayout(kind, viewport)` in `src/content/shared/frame-layout.ts`.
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

## Decisions

- **The Device lives in the hook layer, not in the renderers.** The renderers keep their contracts; the try-it page, which mounts them directly, keeps working unchanged and never shows a window frame or a block.
- **Our own antenna and raise-phone controls.** The Device draws its own Antenna_Control (on the cabinet's control strip) and Raise_Phone_Control (on the handset's bottom strip). The hook passes `showControl: false` to the renderers while the Device is on, so their own in-picture controls stay hidden.
- **Uses at stage 0 are ignored.** The controls are always drawn, but a use counts only when the model's `showControl` is true (live stage 1 or above, or a Burst or ease running), so fiddling at full signal does not spend the shrinking bursts. While a use would not count the control carries `aria-disabled="true"`.
- **Three hosts, fixed stacking.** The Device's frame host is at z-index 2147483647, the Whole_Screen_Treatment at 2147483646 and the Off_Air_Cover at 2147483645, all on `document.documentElement`. The cover sits under the treatment, so the renderer's sign-off, test card and No Service panel are what the user sees, and the cover guarantees that nothing of the site shows through, whatever the renderer draws.
- **The off-air line is drawn by the Device.** "BACK ON AIR AFTER A BREAK" (TV) and "NO SERVICE - TRY AGAIN LATER" (phone) are drawn in the Bitmap_Font on a plate in the frame host, over the lower part of the Screen, only while Blocked. The test card and panel code are not changed.
- **Fail open.** If the hook or the Device throws, every renderer, the Device and the block are torn down, so an error can never leave the site stuck behind a cover.
- **Two TV renderers on watch and Shorts pages.** The Whole_Screen_Treatment covers the whole Screen on every YouTube page; on watch and Shorts pages the player renderer stays underneath, drawing the degraded picture inside the player (also in fullscreen).
- **Keys.** While Blocked, key events that do not come from an Own_Control are stopped in the capture phase. Their default is prevented only for keys that would act on the page (Enter, Space, arrows, Page Up and Down, Home, End, Backspace and printable characters) and only with no Ctrl, Alt or Meta held. Tab, Escape and function keys keep their defaults, so focus can reach our controls and browser shortcuts are untouched.
- **Frame and screen strip sizes.** TV: 16 px top and sides, 56 px bottom. Handset: 10 px sides, 28 px top, 56 px bottom. On a window smaller than the strips allow, the strips shrink so the Screen keeps at least half of each dimension.

## Requirements

### Requirement 1: Frame layout

**User Story:** As a viewer, I want the device to frame the window without swallowing it, so that the site stays usable on any window size.

#### Acceptance Criteria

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

1. ON every Instagram and X page the content script runs on, THE Device SHALL draw the Handset: a body edge along the sides, a top strip with an earpiece slot and the reception bars, and a bottom strip with two soft-key shapes, the maker's badge and the Raise_Phone_Control.
2. THE reception bars SHALL show `5 − stage` of the Displayed_Reading, hard-edged, with no gradient.
3. THE Raise_Phone_Control SHALL be a native button named "Raise phone"; each activation (click, tap, Enter or Space) SHALL count one use.
4. THE Handset SHALL be drawn with CSS and SVG built through `createElement` and `createElementNS` only, with seams and a highlight, using no real maker's marks.

### Requirement 4: The device is always there

**User Story:** As a viewer, I want the frame present at every stage, so that the device is part of the site rather than a warning.

#### Acceptance Criteria

1. THE Device SHALL be present at every signal from 0 to 100, including full signal, and on every page of a tracked site, while the Classification is tracked; it SHALL be removed when the page is untracked or the content script stops.
2. THE Device SHALL be one fixed host on `document.documentElement` with an open shadow root, above the page; every injected node SHALL be inside that shadow root.
3. THE Frame_Strips SHALL take pointer events, so nothing under them can be clicked; the Screen area of the frame host SHALL take none.
4. AT stage 0 with no Burst, THE page inside the Screen SHALL be untouched: no treatment host is attached and the frame draws nothing inside the Screen.
5. THE Device SHALL never remove, move or rewrite a node of the page, and SHALL never navigate or reload it.

### Requirement 5: Whole-screen effects

**User Story:** As a viewer, I want the effects to cover the whole screen, so that no part of the site escapes the decay.

#### Acceptance Criteria

1. IN Mode `tv`, from stage 1 THE Whole_Screen_Treatment SHALL cover the entire Screen on every YouTube page, with no gap for the masthead or side guide.
2. ON watch and Shorts pages THE player renderer SHALL keep drawing the degraded picture inside the player, underneath the Whole_Screen_Treatment.
3. IN Mode `phone`, THE LCD treatment, the image reveal, the Searching_Panel and the No_Service_Panel SHALL cover the entire Screen; no navigation is left uncovered.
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
3. THE browser-check fixture SHALL accept `view=window` in both modes, which mounts the Device with the Whole_Screen_Treatment over the fixture page, block included.
4. THE popup and the try-it page SHALL NOT say that nothing is ever blocked; where they describe zero they SHALL say the site is off the air and blocked until signal returns.
5. THE `reception-effects` requirements, design and tests that state the old rules (nothing blocked, overlays never take pointer events, the page's controls and navigation never covered, audio never stopped) SHALL be amended where they stand, pointing to this spec.
6. THE popup stylesheet SHALL NOT fix the height of `html` or `body`, so Chrome can grow the popup when a session's outcome text appears.
7. THE Property 14 test in `tests/content/shared/effects-model.property.test.ts` SHALL run well under its 5 second timeout without weakening what it checks.
8. THE specs, code, comments and try-it page SHALL contain no mention of a contest, a hackathon or the event's name, judges or a submission; the try-it page addresses a visitor.
