# Implementation Plan

## Overview

Pure modules first (Frame_Layout, the off-air logic) with their property tests, then the Device DOM module, the Phone_Renderer option and the hook wiring, then the scans, the fixture, the changes to other specs and the small items. The operator tasks at the end stay open for the operator.

## Tasks

- [x] 1. Implement the Frame_Layout
  - Create `src/content/shared/frame-layout.ts` with `DeviceKind`, `StripSizes`, `FRAME_STRIPS`, `MIN_FULL_FRAME`, `MIN_SCREEN_SHARE_FULL`, `MIN_SCREEN_SHARE_EDGE`, `FrameLayout`, `frameLayout` and `bareLayout`, as in the design. Doc comment with invariants on every export.
  - Example tests in `tests/content/shared/frame-layout.test.ts`: 1280 × 800 TV gives the Screen `{16, 16, 1248, 728}`; 480 × 360 phone gives `{10, 28, 460, 276}`; a 100 × 60 TV window shrinks the strips; a NaN viewport counts as 1 × 1.
  - _Requirements: 1.1 to 1.6_

- [x] 2. Write property test for the Frame_Layout (Property 1)
  - Create `tests/content/shared/frame-layout.property.test.ts`.
  - **Property 1: The Screen fits the window**
  - **Validates: Requirements 1.1 to 1.6**

- [x] 3. Implement the off-air logic
  - Create `src/content/shared/off-air.ts` with `LAMP_MIN`, `lampLevel`, `isBlocked`, `DeviceInput`, `DeviceView`, `deviceView`, `FILTERED_EVENTS`, `swallowsEvent`, `preventsEvent`, `KeyFacts`, `preventsKey`, `MediaFacts`, `isPlaying`, `planPause` and `planResume`, as in the design.
  - Example tests in `tests/content/shared/off-air.test.ts`.
  - _Requirements: 2.3, 3.2, 6.1 to 6.4, 7.1, 7.2, 8.1 to 8.3_

- [x] 4. Write property test for the block decision (Property 2)
  - In `tests/content/shared/off-air.property.test.ts`.
  - **Property 2: Blocked exactly at a displayed zero with no Burst**
  - **Validates: Requirements 6.1, 6.3, 6.4, 10.1**

- [x] 5. Write property test for the cover and the Input_Filter (Property 3)
  - **Property 3: The cover and the Input_Filter follow the block**
  - **Validates: Requirements 6.2, 7.1 to 7.4**

- [x] 6. Write property test for media pausing (Property 4)
  - **Property 4: Pausing and resuming media is exact**
  - **Validates: Requirements 8.1 to 8.3**

- [x] 7. Write property test for the frame and its lamp (Property 5)
  - **Property 5: The frame is always there and its lamp dims with the signal**
  - **Validates: Requirements 2.3, 3.2, 4.1**

- [x] 8. Add the off-air Messages
  - In `src/content/shared/messages.ts` add `MAKER_BADGE` ("BAD RECEPTION"), `OFF_AIR_TV_LINE` ("BACK ON AIR AFTER A BREAK"), `OFF_AIR_PHONE_LINE` ("NO SERVICE - TRY AGAIN LATER") and `OFF_AIR_ANNOUNCEMENT`, and list them in `MESSAGES` so the Bitmap_Font property covers them.
  - _Requirements: 9.1, 9.2_

- [x] 9. Implement the Device frame host with the TV_Cabinet and the Handset
  - Create `src/content/shared/device.ts` with `DeviceOptions`, `DeviceHandle` and `mountDevice`: the frame host, the strips placed from `frameLayout` (or `bareLayout`), the rounded corner pieces, the TV_Cabinet and Handset drawings, the badge, the lamp, the bars and both Own_Controls with their use rules.
  - _Requirements: 2.1 to 2.5, 3.1 to 3.4, 4.1 to 4.5_

- [x] 10. Add the Off_Air_Cover, the off-air line and the announcement
  - In `device.ts`: the cover host under the treatment, the Bitmap_Font line plate and the once-per-block live region.
  - _Requirements: 6.2, 9.1 to 9.3_

- [x] 11. Add the Input_Filter, media pausing and fullscreen exit
  - In `device.ts`: capture listeners from `FILTERED_EVENTS`, `planPause`/`planResume`, the capture `play` listener, `exitFullscreen`, and teardown that lifts the block.
  - _Requirements: 7.1 to 7.4, 8.1 to 8.4, 9.4_

- [x] 12. Add the `screen` option to the Phone_Renderer
  - `PhoneRendererOptions.screen` in `renderer-types.ts`; use it in the read phase of `src/content/phone/renderer.ts`.
  - _Requirements: 5.3, 5.4_

- [x] 13. Wire the Device into the Effects_Hook
  - In `src/content/shared/mount.ts`: `createEffectsHook(options)`, `mountEffects`, the Device per Mode, the Whole_Screen_Treatment on every YouTube page plus the player renderer on watch and Shorts, the phone renderer over the Screen with no avoid boxes, `showControl: false` while the frame is on, Device updates from frames and notifications, and fail-open teardown.
  - _Requirements: 4.1, 5.1 to 5.3, 6.3, 10.1_

- [x] 14. Update the source scans and lint lists
  - Add the new files to `tests/content/effects-scan.test.ts`, allow `.pause(`, `.play(` and event cancelling in `device.ts` only (besides the two renderer controls), and add the two pure modules to the pure-module ESLint block and `tests/content/purity.test.ts`.
  - _Requirements: 4.2, 4.5, 9.4_

- [x] 15. Add `view=window` to the browser-check fixture
  - `tests/browser/fixture/params.ts`, `fixture.ts` and `tests/browser/params.test.ts`.
  - _Requirements: 10.3_

- [x] 16. Amend the reception-effects spec and its tests
  - Change, where they stand, the requirements, design text and tests that state the old rules, pointing to this spec.
  - _Requirements: 10.5_

- [x] 17. Change the popup and try-it wording and the try-it spec
  - The popup's zero-signal Activity_Text, its requirement and test; the try-it spec's wording about blocking, its reader as a visitor, the footer line, and the note that the page mounts the renderers directly (any hook use passes both Device options as false).
  - _Requirements: 10.2, 10.4_

- [x] 18. Describe the project as a product in its own right everywhere
  - Across `.kiro/`, `src/`, `tests/`, `scripts/` and the try-it page.
  - _Requirements: 10.8_

- [x] 19. Make Property 14 cheaper without weakening it
  - `tests/content/shared/effects-model.property.test.ts`.
  - _Requirements: 10.7_

- [x] 20. Keep the popup's height free
  - Check `src/popup/popup.css` and add `tests/popup/popup-css.test.ts`.
  - _Requirements: 10.6_

- [x] 21. Checkpoint - Static review of the device-frame changes
  - Re-read every changed file for imports, strict types, the scans and lint rules. Record the result in `docs/build-log.md`.

- [x] 22. Operator verification: `npm test` passes
- [x] 23. Operator verification: `npm run lint` passes
- [x] 24. Operator verification: `npm run build` passes, with the dist check
- [x] 25. Operator verification: `npm run build:demo` passes, or reports only what the try-it page's own open tasks leave missing
- [x] 26. Operator verification: screenshots of the frame at each stage on the fixture
  - `npm run fixture:serve`, then `?mode=tv&view=window&signal=S` and `?mode=phone&view=window&signal=S` for S = 90, 70, 50, 30, 10, 0, plus `calm=1` at 50 and 0. Check: the frame at every stage, the page untouched inside the Screen at 90, the effects over the whole Screen, the lamp dimming, the bars, the opaque test card and No Service at 0 with the off-air line, and that the page under the cover takes no clicks, wheel or keys while the antenna and raise-phone controls still work.
- [x] 27. Operator verification: real YouTube and Instagram
  - Load `dist/` in Chrome. On YouTube home, watch (also fullscreen) and Shorts, and on a logged-in Instagram feed: the frame at full signal, the whole-screen effects, and at signal 0 (demo mode slider) the block: no clicks, scrolling or keys reach the site, the video pauses and resumes after a burst or when signal returns, fullscreen is left, and closing the tab and browser shortcuts work.

- [x] 28. Follow-up: make the Handset read as an old candy-bar phone
  - Operator finding: the handset drawn around the window (`src/content/shared/device.ts`, phone kind) is two flat grey strips, too plain next to the television cabinet.
  - Keep the strip sizes from `frameLayout`. Add the pure `handsetLayout(top, bottom, badge)`, `HANDSET_PARTS` and `HANDSET_KEY_CAPS` to `src/content/shared/frame-layout.ts`. Top strip: the reception bars' LCD window, the maker's badge beside it and a centred earpiece grille. Bottom strip, centred: a D-pad between the two soft keys and under them one row of twelve small keys (1 to 9, *, 0, #) with Bitmap_Font digits, all clear of the Raise_Phone_Control at the right end. On narrow windows the keys are dropped first, then the soft keys and D-pad, and the badge before the earpiece, so nothing overlaps. The body is two-tone: a lit slate shell on the top and sides with a parting seam, and a darker keypad deck under a seam.
  - The keys are decoration: in one `aria-hidden` layer, with no pointer events and no listeners.
  - Example tests in `tests/content/shared/handset-layout.test.ts` and a property test in `handset-layout.property.test.ts`. The Frame_Layout properties are unchanged.
  - _Requirements: 2.1 to 2.5, 3.1 to 3.4_

- [x] 29. Follow-up: fix the two operator failures after tasks 26.1, 26.2 and 28
  - `tests/content/phone/confine.test.ts`: the example with a 26 px visible part expected a plate that cannot fit (8 px margin + 20 px plate = 28 px), so `confineIndicator` was right to hide it. Replace it with a 40 px example, add the 28 px exact fit, the 26 px too-small case and the dropped step-up case as their own examples.
  - `src/content/shared/device.ts`: declare `handset` with `let`, as the phone branch assigns it (TS2588).
  - _Requirements: 2.1 to 2.5, 3.1 to 3.4_

- [x] 30. Follow-up: lay out a phone-sized Handset (pure)
  - Product owner finding: on a real wide window the handset stretched around a 1500 px window looks wrong; it must be the size and shape of a phone, with the site showing only inside a phone-sized screen.
  - In `src/content/shared/frame-layout.ts` add `HandsetSite`, `ScreenLimits`, `HANDSET_SCREEN_LIMITS`, `HANDSET_DEFAULT_SCREEN_WIDTH`, `HANDSET_MIN_KEYPAD_SCREEN`, `HANDSET_BODY`, `HANDSET_DECK`, `DeckKind`, `HandsetPartBoxes`, `HandsetFrame` and `handsetFrame`, as in the design. `frameLayout`, `bareLayout` and `handsetLayout` are unchanged.
  - Example tests in `tests/content/shared/handset-frame.test.ts` (the operator's three measured columns at 1512 × 758, no column, a short window, a narrow window, a 1 × 1 window); Properties 6 and 7 in `handset-frame.property.test.ts`.
  - _Requirements: 11.1 to 11.8_

- [x] 31. Follow-up: add the Column_Settle reducer (pure)
  - Create `src/content/shared/column-settle.ts` as in the design; add it to the effects scan, the purity test and the pure-module ESLint block.
  - Example tests in `tests/content/shared/column-settle.test.ts`; Property 8 in `column-settle.property.test.ts`.
  - _Requirements: 12.3, 12.4_

- [x] 32. Follow-up: add the Main_Column finder
  - `pickMainColumn` and `findMainColumn` in `src/content/shared/selectors.ts`, with example tests for `pickMainColumn` in `tests/content/shared/main-column.test.ts`.
  - _Requirements: 12.1_

- [x] 33. Follow-up: draw the phone-sized Handset with its Backdrop
  - In `src/content/shared/device.ts`: `DeviceOptions.handset`, the layout from `handsetFrame`, the Backdrop pieces, the rounded shell, the full Keypad_Deck and the Deck_Strip from one set of part elements, the wheel and touch guard, `screen()` from the current layout, and the measuring and settling of the Main_Column with its timer, MutationObserver and listeners, all removed on teardown. The TV_Cabinet is unchanged.
  - _Requirements: 3.1, 4.3, 5.3, 11.9, 12.2 to 12.4_

- [x] 34. Follow-up: wire the Main_Column into the hook and the fixture
  - `src/content/shared/mount.ts` passes `handset` with the site's limits and `findMainColumn` to the phone Device. The fixture's `mode=phone&view=window` passes the X limits and the feed column's box.
  - _Requirements: 10.3, 12.1, 12.2_

- [ ] 35. Operator verification: the phone-sized Handset in a browser
  - `?mode=phone&view=window&signal=S` on the fixture for S = 100, 50, 10 and 0, at 1512 × 758, 1280 × 800, 800 × 500 and 360 × 740; then logged-in instagram.com home and /reels and x.com home at 1512 × 758. Check: the Handset over the column at its measured width, the Backdrop opaque and inert (no clicks or wheel scrolling from it), the site usable inside the Screen above zero, every phone treatment and the No Service cover inside the Screen, the Handset staying still while the feed loads and moving once after navigation, the Deck_Strip on a short window, and no overlap at any size.

- [x] 36. Follow-up: fix the two operator failures after tasks 30 to 34
  - `npm run lint`: `src/content/shared/device.ts(1043,5)` TS2588, the Column_Settle state was declared `const` and reassigned in `measureColumn`. At run time the throw made the hook fail open, so the fixture at 1512 × 758 showed no Handset and no Backdrop. Declare it with `let`.
  - `npm test`: Property 7, seed -545710340, a window 10.509 px wide at x = 6 with no usable column. The body takes the whole window, but the right Backdrop piece's width was computed as `(x + w) − (x + w)` in absolute coordinates and came out as about 4e-15, a sliver the filter kept. The layout is wrong and the property is right (Requirement 11.5: no Backdrop when the body does not fit). Compute the gaps either side of the body relative to the window, so a body that takes the whole window leaves gaps of exactly 0.
  - _Requirements: 11.5, 11.6, 12.2_

- [x] 37. Follow-up: add the Phone_Window_Setting
  - Product owner change: Instagram and X get their real mobile layout in a phone-sized window, and a setting turns that off. `product.md` feature 4 and `effects-style.md` "The device" are already updated; this spec (glossary, Decisions, 3.1, Requirements 13 to 15, the design's "Phone window" and "Slim_Handset" sections, Properties 9 to 12) and `extension-shell` (Decisions, 1.3, 2.1, 2.8, 9.3, 9.4, 15.1 and the design's `Settings` and adapters) are amended in place.
  - `phoneWindow` in `Settings`, `freshState` (true), `repairState` (true unless a boolean), `PartialSettingsMessage`, the reducer and the validator's flags. The popup's switch after Demo mode: `SettingKey`, `SWITCHES`, `pageUpdate` and the View_Model's `settings`.
  - Change only the tests whose rule changed: the settings shape (`settingsArb`, the popup's `configArb`, `tests/engine/state.test.ts`, the popup's view-model and page tests).
  - Property 12 in `tests/engine/phone-window-setting.property.test.ts`, with example tests.
  - _Requirements: 14.1 to 14.3_

- [x] 38. Follow-up: the windows adapter and the Phone_Window_Request in the worker
  - `src/platform/windows.ts` (`Windows`, `chromeWindows`, `FakeWindows`), `Platform.windows`; `src/background/phone-window.ts` (pure plan); `validatePhoneWindowRequest` in `src/background/messages.ts`; the worker path. The manifest's permissions are unchanged.
  - Example tests in `tests/platform/windows.test.ts` and `tests/background/phone-window.test.ts`; Property 10 in `tests/background/phone-window.property.test.ts`.
  - _Requirements: 13.3 to 13.6_

- [x] 39. Follow-up: ask for the phone window from the page
  - `src/content/shared/phone-window.ts` (`shouldAskForPhoneWindow`, `askForPhoneWindow`), `browserWindowFacts` in `page.ts`, and one call in the phone entry.
  - Example tests in `tests/content/shared/phone-window.test.ts`; Property 9 in `phone-window.property.test.ts`.
  - _Requirements: 13.1, 13.2_

- [x] 40. Follow-up: lay out the Slim_Handset (pure)
  - `HANDSET_SLIM_MAX_WIDTH`, `HANDSET_SLIM`, `slimHandsetFrame` and `phoneFrame` in `src/content/shared/frame-layout.ts`; `DeckKind` gains `slim`. `handsetFrame` is unchanged.
  - Example tests in `tests/content/shared/slim-handset.test.ts`; Property 11 in `slim-handset.property.test.ts`.
  - _Requirements: 15.1 to 15.4_

- [x] 41. Follow-up: draw the Slim_Handset
  - In `src/content/shared/device.ts`: lay the phone kind out with `phoneFrame`, the `br-deck-slim` look, and the Raise_Phone_Control placed in the frame from `parts.control`. The TV_Cabinet and the wide Handset are unchanged.
  - _Requirements: 3.1, 15.5_

- [ ] 42. Operator verification: the phone window in a browser
  - Load `dist/` in Chrome. Open instagram.com and x.com in a normal window wider than 600 px: each tab moves into a 430 px popup window as tall as the screen allows (600 to 900 px) and shows the site's mobile layout with the Slim_Handset; the site's bottom navigation is visible and usable above the chin; the bars, badge, grille and raise-phone control sit on the top strip; every stage and the No Service block show inside the Screen. Widen the popup window past 600 px: the wide Handset appears and the tab is not moved again, also after a reload. Turn "Phone window" off in the popup and open a new Instagram tab: it stays in the normal window. YouTube and the try-it page are unchanged.

- [x] 43. Follow-up: fix the engine portability scan after tasks 36 to 41
  - Operator finding: `npm test` had one failure, `tests/engine/index.test.ts > engine portability > "state.ts has no forbidden API or any type"`: `state.ts contains window`. The match was the words "phone-sized window" in the doc comment of `Settings.phoneWindow`, not the identifier (`\bwindow\b` does not match inside `phoneWindow`). The engine uses no browser global. The operator also ran the feature in a real Chromium window: a stand-in instagram.com page in a 1200 px normal window moved into a 430 x 884 popup window, saw an inner width of 430, showed its bottom navigation above the Slim_Handset's chin, was not moved again by a reload, and stayed in the normal window with the setting off.
  - In `tests/engine/index.test.ts`: scan the code with comments removed, and match every forbidden name only as a whole identifier, so `phoneWindow` is not `window`. The setting is not renamed and no engine source changes. Add examples for both cases: longer names not flagged, the global flagged, including beside `phoneWindow`, and comments ignored.
  - _Requirements: 14.1_

- [x] 44. Follow-up: map the Handset keys to actions (pure)
  - Product owner change: the wide Handset's keys operate the site. Requirement 16 is added.
  - `src/content/shared/handset-keys.ts`: `siteForHost`, `keyAction`, `keyLabel`, `scrollDelta`, `scrollBehaviour`; listed in the effects scan.
  - Example tests in `tests/content/shared/handset-keys.test.ts`; Property 13 in `handset-keys.property.test.ts` (total; every path starts with "/" and stays on the origin; unmapped keys give nothing; nothing while blocked).
  - _Requirements: 16.1 to 16.3_

- [x] 45. Follow-up: make the Handset keys real buttons
  - In `src/content/shared/device.ts`: the soft keys, the D-pad's up, centre and down, and the twelve keypad keys are named buttons and Own_Controls, with a pressed state, a focus ring and `aria-disabled` while Blocked; a press runs `keyAction` and performs back, a same-origin `location.assign` or `scrollBy`. `DeviceOptions.calm` is passed by `mount.ts`. The Slim_Handset is unchanged (it has no keys).
  - _Requirements: 16.2 to 16.6_

- [ ] 46. Operator verification: the Handset keys in a browser
  - Widen an Instagram or X window past 600 px. Tab through the keys (names read as in Requirement 16.4), press each with Enter, Space and the mouse: back, home, scroll down and up by most of the screen (instant with Calm effects on), digits 1 to 4 open the four places, other keys do nothing. At signal 0 nothing happens; during an antenna or raise-phone burst the keys work. The Slim_Handset has no keys.
  - `npm run fixture:serve` is not needed; this task is pure logic only.

- [x] 47. Follow-up: fix the `scrollDelta` failure in Property 13
  - Operator finding: `npm test` had one failure, `handset-keys.property.test.ts > "scrolls by most of the height, never past it, and up is the mirror of down"`, seed 341621774, counterexample 0.5882352941176471: `scrollDelta` gave 1, more than the screen's height. `Math.round(0.85 × 0.588)` rounds up to 1. The function was wrong and the property right.
  - In `src/content/shared/handset-keys.ts`: cap the size at `floor(screenHeight)`, so a screen under 1 px tall gives 0. A height that is not finite or not positive gives 0, which is no scroll. In the property test: the "never past it" check covers every finite positive height, and a non-finite or non-positive height must give 0 in both directions.
  - _Requirements: 16.1 to 16.3_
## Notes

- Property tests use fast-check with `PROPERTY_RUNS` and the tag **Feature: device-frame, Property N**.
- Tasks 22 to 27, 35, 42 and 46 are for the operator and stay unticked until the operator has run them.
