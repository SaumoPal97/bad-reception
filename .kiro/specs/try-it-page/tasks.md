# Implementation Plan

## Overview

Build the try-it page in the design's three layers, in dependency order. Lint rules and the `.gitignore` entry come first. Next come the Pure_Demo_Modules in `src/demo/`: the Options_Parser and Options_Formatter, the Playback_Function and Playback_Clock, the Page_Model and `deviceFrame`, the Stage_Announcer, the Rule_Texts, the Page_Palette and shape types, the Scene_Model and the Broadcast draw gate, the Sample_Post data with the Avatar and Feed_Photo geometry, and the repository links with the popup's `TRY_IT_URL`. The one change to an existing script (`FORBIDDEN_CODE` exported from `scripts/dist-check.mjs`) and the Demo_Check sit with the links, because Property 11 checks both. Then the DOM side: the shape painter, `index.html` and `styles.css`, the page builder, the Broadcast, the Sample_Feed, the two renderers, the page controller and the entry module. Last come the Demo_Build and Demo_Server, the source scans and the Pages_Workflow. Each property test sits directly after the code task it tests. The final tasks are a brand-name check, the reviewer check, the build-log entry, setting REPO_URL once the operator names the repository, and the operator's verification runs.

## Tasks

- [x] 1. Add lint rules and ignores for the try-it page
  - In `eslint.config.js`, add `dist-demo/**` to the top-level `ignores`.
  - After the existing blocks, add a block for `src/demo/**/*.ts`: `@typescript-eslint/no-restricted-imports` forbidding `**/platform`, `**/platform/**`, `**/background`, `**/background/**`, `**/intent`, `**/intent/**`, `**/popup`, `**/popup/**` and `**/shared/selectors`; `no-restricted-globals` for `chrome` and `eval`; `no-restricted-properties` and `no-restricted-syntax` for `innerHTML`, `outerHTML`, `insertAdjacentHTML` and `document.write` (members and assignments), and `NewExpression[callee.name='Function']`.
  - Add a later block for the Pure_Demo_Modules (`src/demo/options.ts`, `playback.ts`, `page-model.ts`, `announcer.ts`, `device-frame.ts`, `rules.ts`, `scene.ts`, `draw-gate.ts`, `shapes.ts`, `feed-data.ts`, `avatar.ts`, `photo.ts`, `palette.ts`, `links.ts`). It repeats the first block's import list and adds the DOM-using content modules (`**/shared/dom`, `**/shared/mount`, `**/shared/noise-layer`, `**/content/tv/**` and `**/content/phone/**`; the pure modules need only `content/shared/` files such as `stages`, `reading`, `effects-model`, `calm`, `hiss-gain`, `bitmap-font`, `colour` and `layout`) and the DOM demo modules (`**/demo/painter`, `**/demo/broadcast`, `**/demo/feed`, `**/demo/page`, `**/demo/devices`, `**/demo/page-controller`, `**/demo/main`); `no-restricted-globals` for `chrome`, `eval`, `window`, `document`, `location`, `navigator`, `matchMedia`, `crypto`, `requestAnimationFrame`, `setTimeout`, `setInterval` and `performance`; `no-restricted-properties` for `Date.now`, `performance.now` and `Math.random` plus the HTML members of the block above. Flat config takes each rule from the last matching block, so this block repeats every restriction of the first.
  - Do not change any existing block.
  - In `.gitignore`, add `dist-demo/`.
  - _Requirements: 1.6, 21.2, 21.3, 21.4_

- [x] 2. Options_Parser and Options_Formatter

- [x] 2.1 Implement the page options and the demo test arbitraries
  - Create `src/demo/options.ts` with `DisplayMode`, `PageOptions`, `OPENING_SIGNAL` (45), `SIGNAL_GRAMMAR`, `parseOptions` and `formatOptions`, exactly as in the design: one leading `?` dropped, split on `&`, name and value split at the first `=`, each part decoded with `decodeURIComponent` inside `try`/`catch` (used as written when it fails), `+` kept as `+`, the first entry of each name counts, case-sensitive; `signal` clamped to 0..100 then `Math.floor(x + 0.5)` with −0 written as 0; `calm` true exactly for `1`; `mode` `tv` or `phone` exactly, else `both`. `formatOptions` writes `signal`, `calm`, `mode` in that order and sanitises a signal that is not a whole number 0..100 as the parser would (NaN as `null`). Pure and total; reads no `location`.
  - Create `tests/demo/arbitraries.ts`: re-export `PROPERTY_RUNS`, `validConfigArb` and `anySignalArb` from `tests/engine/arbitraries.ts` and `signalArb` from `tests/content/arbitraries.ts`; add `queryStringArb` (names `signal`, `calm`, `mode`, case variants, unknown and empty names; grammar values and near misses as listed in the design's Testing Strategy; joined with `&`, optional leading `?`; plus `fc.string()` and `fc.string({ unit: 'binary' })` junk) and `pageOptionsArb`.
  - Add example tests in `tests/demo/options.test.ts`: `?` and `''` give `{ signal: null, calm: false, mode: 'both' }`; `?signal=45` gives 45, `?signal=99.5` 100, `?signal=-3` 0, `?signal=1e2` and `?signal=%ZZ` `null`; `?Signal=30` is ignored; `?signal=30&signal=70` gives 30; `?signal=+5` gives 5; `OPENING_SIGNAL` is 45 and `stageForSignal(45)` is 2; the screenshot list (`formatOptions` for signals 90, 70, 50, 30, 10 and 0, in `tv` and `phone` mode, with and without `calm`) gives addresses such as `?signal=90&mode=tv` and `?signal=90&calm=1&mode=tv` that parse back to the intended options.
  - Doc comment on every public function and constant stating its invariants.
  - _Requirements: 3.5, 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 21.5_

- [x] 2.2 Write property test for URL option parsing (Property 1)
  - Create `tests/demo/options.property.test.ts`. Compare `parseOptions` with a reference model written in the test, over `queryStringArb`.
  - **Property 1: URL option parsing is total and bounded**
  - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7**

- [x] 2.3 Write property test for the options round trip (Property 2)
  - Add to `tests/demo/options.property.test.ts`, over `pageOptionsArb` and `queryStringArb`.
  - **Property 2: Formatting options round-trips**
  - **Validates: Requirements 6.8, 6.9, 6.10**

- [x] 3. Playback_Function and Playback_Clock

- [x] 3.1 Implement the playback
  - Create `src/demo/playback.ts` with `PlaybackPhase`, `HOLD_MS` (8000), `MAX_CLOCK_STEP_MS` (250), `PlaybackTimes`, `playbackTimes`, `PlaybackSample`, `playbackAt`, `PlaybackClock`, `startPlaybackClock` and `stepPlaybackClock`, as in the design. Durations are `(100 × 60000) / (rate × demoMultiplier)` in that order, with Infinity for a refill rate of 0 or an overflow. Every sample is one `advanceSignal` call from the start of its phase with `demoMode: true`; a negative or NaN reading counts as 0 and +Infinity as done. The clock adds nothing while hidden, on the first visible frame, after a hidden frame and for a non-finite or backwards time, and otherwise at most `MAX_CLOCK_STEP_MS`.
  - Extend `tests/demo/arbitraries.ts` with `clockArb` (negatives, NaN, ±Infinity, the exact phase boundaries for a generated configuration and values 1e-9 either side) and `frameSequenceArb` (time and visibility pairs with backwards jumps, repeats, NaN and gaps).
  - Add example tests in `tests/demo/playback.test.ts`: DEFAULT_CONFIG gives 25000, 33000 and 133000 ms; signal 100 at 0, 0 at 25000 ms, 0 and `hold` at 32999 ms, `refill` at 33000 ms, `done` and 100 at 133000 ms; a clock stepped 0 → 16 → 32 ms visible gives 16 ms; a hidden step then a visible one adds nothing; a 10 s gap adds 250 ms.
  - Doc comment on every public function and constant stating its invariants.
  - _Requirements: 8.1, 8.2, 8.3, 8.6, 8.7, 8.9, 8.11, 19.2, 19.3, 21.5_

- [x] 3.2 Write property test for the playback following the engine (Property 3)
  - Create `tests/demo/playback.property.test.ts`, over `validConfigArb` and `clockArb`.
  - **Property 3: Decay playback follows the engine and is total**
  - **Validates: Requirements 8.1, 8.2, 8.3, 8.6**

- [x] 3.3 Write property test for playback monotonicity (Property 4)
  - Add to `tests/demo/playback.property.test.ts`.
  - **Property 4: Decay playback never runs backwards and ends within its duration**
  - **Validates: Requirements 8.2, 8.4, 8.5, 8.8**

- [x] 3.4 Write property test for the Playback_Clock (Property 5)
  - Add to `tests/demo/playback.property.test.ts`, over `frameSequenceArb`.
  - **Property 5: The Playback_Clock counts only visible time**
  - **Validates: Requirements 8.11, 19.2, 19.3**

- [x] 4. Page_Model and device frames

- [x] 4.1 Implement the Page_Model
  - Create `src/demo/page-model.ts` with `STAGE_NAMES`, `PictureKind`, `PageState`, `PageView`, `shownSignal`, `stageName` and `pageModel`, as in the design. `shownSignal` sanitises with the engine's `sanitiseSignal`, then gives 0 at exactly 0, 1 above 0 and below 1, and `Math.floor` otherwise. Stages come only from `stageForSignal`, readings only from `readingForSignal`, the Calm_Flag only from `calmFlag`. The six fixed sentences (the four Playback_Status texts, the reduced-motion note and the canvas sound note) are constants in this module. Never mutate the input; return plain data.
  - Extend `tests/demo/arbitraries.ts` with `pageStateArb` (Demo_Signal from `anySignalArb`, phase or `null`, booleans, modes and picture kinds).
  - Add example tests in `tests/demo/page-model.test.ts`: Demo_Signal 45 gives slider 45, "Poor" and "Signal 45 of 100, Poor"; 0.4 gives 1 and "Failing"; 0 gives "Off-air"; NaN gives 100 and "Clear"; `pending` disables the Sound_Switch with no note; `phone` mode hides the TV and the Sound_Switch.
  - In the same file, a test that runs only when `src/popup/text.ts` exists (checked with `existsSync`, imported dynamically, `it.skipIf` otherwise): the popup's `displayedSignal` equals `shownSignal` on `signalArb` samples. This depends on popup task 3.
  - Doc comment on every public function and constant stating its invariants.
  - _Requirements: 7.3, 7.4, 7.5, 7.7, 7.9, 9.1, 9.5, 9.6, 9.7, 9.8, 12.5, 12.6, 14.4, 15.2, 15.6, 15.7, 21.5_

- [x] 4.2 Write property test for the Decay_Button and Playback_Status (Property 7)
  - Create `tests/demo/page-model.property.test.ts`, over `pageStateArb`.
  - **Property 7: The Decay_Button and the Playback_Status follow the Playback**
  - **Validates: Requirements 9.1, 9.5, 9.6, 9.7, 9.8**

- [x] 4.3 Write property test for the calm, sound and mode settings (Property 8)
  - Add to `tests/demo/page-model.property.test.ts`. The Hiss half calls `hissGain` from `src/content/shared/hiss-gain.ts` with volume 0.5 over any `hissLevel` and any flags.
  - **Property 8: Calm, sound and Display_Mode settings are applied as stated**
  - **Validates: Requirements 12.6, 14.4, 15.2, 15.5, 15.6, 15.7**

- [x] 4.4 Implement `deviceFrame`
  - Create `src/demo/device-frame.ts` with `deviceFrame(model, view, nowMs)`: `out = modelFrame(model, view.liveReading, nowMs)`, returning `out.model` and the FrameInput `{ reading, showControl, idle }` from `out` with `calm` and `muteSound` from the view. Never mutates its inputs.
  - Add example tests in `tests/demo/device-frame.test.ts`: two fresh models given one view get FrameInputs with equal `reading.stage`, `calm` and `muteSound`; the returned model is the one `modelFrame` returned.
  - Doc comment stating its invariants.
  - _Requirements: 7.6, 12.4, 21.5_

- [x] 4.5 Write property test for one shared reading (Property 6)
  - Add to `tests/demo/page-model.property.test.ts`, over `pageStateArb`, two Effects_Models (fresh, and after generated uses and frames) and frame times.
  - **Property 6: The slider, the stage name and both renderers' reading always agree**
  - **Validates: Requirements 7.3, 7.4, 7.5, 7.6, 7.7, 7.9, 12.4**

- [x] 5. Stage_Announcer

- [x] 5.1 Implement the Stage_Announcer
  - Create `src/demo/announcer.ts` with `STAGE_ANNOUNCE_INTERVAL_MS` (1000), `StageAnnouncerState`, `startStageAnnouncer()` (`text` "" and `changedAtMs` −Infinity) and `announceStage(state, want, nowMs)`, as in the design.
  - Extend `tests/demo/arbitraries.ts` with `announceSequenceArb` (wanted text and non-decreasing time pairs, with repeats, flips inside 1000 ms and gaps beyond it).
  - Add example tests in `tests/demo/announcer.test.ts`: the first call changes; the same text never changes; a new text 999 ms after the last change is held and goes through at 1000 ms; a NaN time never changes after the first call.
  - Doc comment on every public function and constant stating its invariants.
  - _Requirements: 16.4, 21.5_

- [x] 5.2 Write property test for the Stage_Announcer (Property 9)
  - Create `tests/demo/announcer.property.test.ts`, over `announceSequenceArb`.
  - **Property 9: The Stage_Announcer is throttled and ends on the current stage**
  - **Validates: Requirements 16.4**

- [x] 6. Rule_Texts

- [x] 6.1 Implement the Rule_Texts
  - Create `src/demo/rules.ts` with `decimalText`, `ruleTexts` and `decayNote`, as in the design. `decimalText` expands an exponent form from `String(n)` into plain digits and writes −0 and non-finite inputs as "0". The away rule says "point" exactly when the number is 1. The three fixed How_It_Works sentences are exported constants (`HOW_IT_WORKS_FACTS`), so the static-file test can compare them.
  - Add example tests in `tests/demo/rules.test.ts`: the four DEFAULT_CONFIG sentences exactly as in the design; the passive rule names feeds, YouTube Shorts, autoplay and the YouTube home feed; the intentional rule names search, a direct link and a subscription; the away rule says no tracked site is in the active tab; the focus rule says once on completion and nothing for an abandoned session; `decayNote(DEFAULT_CONFIG)` holds "60 times faster"; `decimalText` of 1e21, 1.5e-7, 2.50 and −0.
  - Doc comment on every public function and constant stating its invariants.
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 21.5_

- [x] 6.2 Write property test for the rule texts (Property 10)
  - Create `tests/demo/rules.property.test.ts`, over `validConfigArb` and finite doubles.
  - **Property 10: The rule texts carry the configured numbers**
  - **Validates: Requirements 4.2, 4.3, 4.6**

- [x] 7. Page_Palette and shape types

- [x] 7.1 Implement the Page_Palette and the shape types
  - Create `src/demo/palette.ts` with `PAGE_PALETTE`, `PAGE_COLOURS`, `TEXT_PAIRS` and `FOCUS_PAIRS`: the night page scheme, phosphor green accent, amber focus ring, walnut cabinet and brass knobs, slate phone body and LCD screen, and the Broadcast, Avatar and Feed_Photo colours named in the design. Declare `PAGE_PALETTE` with `as const satisfies Record<string, Rgb>` so its keys are literal names. Mark the Avatar colours with a name prefix (`avatar-…`) so tests can select them. Warm colours stay at hues of 35° to 50°.
  - Create `src/demo/shapes.ts` with the `ShapeColour` and `Shape` types only, as in the design.
  - Add example tests in `tests/demo/palette.test.ts`: `PAGE_COLOURS` holds every `PAGE_PALETTE` value and nothing else; every name in `TEXT_PAIRS` and `FOCUS_PAIRS` is a palette name.
  - Doc comment on every public constant stating its invariants.
  - _Requirements: 16.2, 16.7, 18.3, 21.5_

- [x] 7.2 Write property test for the palette (Property 16)
  - Create `tests/demo/palette.property.test.ts`. The colours are a finite list, so the property runs over `fc.constantFrom` of the colours and pairs.
  - **Property 16: The Page_Palette is safe to look at and legible**
  - **Validates: Requirements 16.2, 16.7, 18.3**

- [x] 8. Scene_Model and Broadcast draw gate

- [x] 8.1 Implement the Scene_Model
  - Create `src/demo/scene.ts` with `BROADCAST_SIZE` (640 × 480), `BROADCAST_LOOP_MS` (24000), `CALM_SCENE_MS` (12000), `CAPTION` ("CH 13 HOLLOWMERE", "Moon Watch, live till dawn"), `SceneElement` and `sceneAt`, as in the design: the whole-number phase `p`, elements back to front, fixed sky, stars, moon, hills and caption, three clouds with periods of 24000 or 12000 ms, the ghost crossing from one ghost-width left to one ghost-width right once per loop with a 6000 ms bob and alpha 0.7 + 0.1 × sin(2πp / 6000), covering at most 6% of the picture. Colours from the Page_Palette only. No blink and no "LIVE" lamp.
  - Add example tests in `tests/demo/scene.test.ts`: the canvas is 640 × 480; the scene holds a sky, a moon, at least two clouds, a ghost and a caption; every caption character has a glyph in `GLYPHS`; at least four scene colours with saturation above 0.25 differ in hue pairwise by at least 30°; the ghost is fully inside the picture at `CALM_SCENE_MS`.
  - Doc comment on every public function and constant stating its invariants.
  - _Requirements: 10.1, 10.2, 10.4, 10.5, 10.6, 10.8, 10.9, 18.5, 21.5_

- [x] 8.2 Write property test for the Broadcast loop (Property 12)
  - Create `tests/demo/scene.property.test.ts`.
  - **Property 12: The Broadcast is a pure, seamless loop with a crossing ghost**
  - **Validates: Requirements 10.2, 10.3, 10.4**

- [x] 8.3 Write property test for the Broadcast never flashing (Property 13)
  - Add to `tests/demo/scene.property.test.ts`, using `relativeLuminance` from `src/content/shared/colour.ts`.
  - **Property 13: The Broadcast never flashes**
  - **Validates: Requirements 10.7, 18.2**

- [x] 8.4 Implement the Broadcast draw gate and the picture decision
  - Create `src/demo/draw-gate.ts` with `BROADCAST_MIN_INTERVAL_MS` (1000 / 30), `STILL_REFRESH_MS` (1000) and `shouldDrawBroadcast(lastDrawMs, nowMs, calm)`, as in the design.
  - In the same module, add `PICTURE_WAIT_MS` (2000) and the pure `pictureKindAt(facts)`, where `facts` is `{ captureOk, playing, readyState, waitedMs }`: `video` once the Broadcast_Video has fired `playing` with `readyState` at least 2 (`HAVE_CURRENT_DATA`); `canvas` when the capture failed or `waitedMs` reached `PICTURE_WAIT_MS` without that; otherwise `pending`. `broadcast.ts` uses it, so the fallback rule is tested in Node.
  - Add example tests in `tests/demo/draw-gate.test.ts`: the first finite frame draws; a frame 33 ms after a draw does not and one at 1000/30 ms does; in calm mode 999 ms does not and 1000 ms does; `pictureKindAt` gives `canvas` for a failed capture, `pending` at 1999 ms and `canvas` at 2000 ms with no `playing`, and `video` for `playing` with `readyState` 2.
  - Doc comment on every public function and constant stating its invariants.
  - _Requirements: 10.10, 10.11, 10.12, 19.1, 21.5_

- [x] 8.5 Write property test for the draw cap (Property 14)
  - Create `tests/demo/draw-gate.property.test.ts`, over sequences of any numbers and any Calm_Flag.
  - **Property 14: The Broadcast is drawn at most 30 times a second**
  - **Validates: Requirements 10.10, 19.1**

- [x] 9. Sample_Feed data, Avatars and Feed_Photos

- [x] 9.1 Implement the Sample_Post data
  - Create `src/demo/feed-data.ts` with `PhotoKind`, `SamplePost` and `SAMPLE_POSTS`: the nine posts of the design's table, each with its name, handle, a short age, text, Feed_Photo kind or `null`, and a describing `photoAlt` for each photo (for example "A full moon over a row of crooked roofs").
  - Add example tests in `tests/demo/feed-data.test.ts`: nine posts, five with a Feed_Photo; every text at most 140 characters; every handle unique, lower case and starting with `@`; every photo with a non-empty `alt`; no post text holds a URL, a like count or a real-site name.
  - Doc comment on every public constant stating its invariants.
  - _Requirements: 11.1, 11.2, 11.7, 18.4, 21.5_

- [x] 9.2 Implement the Avatar and Feed_Photo geometry
  - Create `src/demo/avatar.ts` with `hashHandle` (FNV-1a 32-bit over UTF-16 code units) and `avatarShapes(handle)`: a background tile and one or two geometric figures chosen from the hash, inside the unit box, using only Avatar colours, with the figure at a contrast ratio of at least 3:1 against the background (choose from pre-checked pairs).
  - Create `src/demo/photo.ts` with `PHOTO_SIZE` (480 × 360) and `photoShapes(kind)` for the four kinds (moon over roofs, loaf, kites, cat on a sill), flat shapes inside the unit box in Page_Palette colours. Import `PhotoKind` from `feed-data.ts`.
  - Extend `tests/demo/arbitraries.ts` with `handleArb` (any string, and the nine real handles).
  - Add example tests in `tests/demo/pictures.test.ts`: each of the nine handles gives a non-empty list; two different handles from the table give different lists; each photo kind gives a non-empty list.
  - Doc comment on every public function and constant stating its invariants.
  - _Requirements: 11.3, 11.4, 18.3, 18.5, 21.5_

- [x] 9.3 Write property test for Avatars and photos (Property 15)
  - Create `tests/demo/pictures.property.test.ts`, over `handleArb` and `fc.constantFrom` of the photo kinds.
  - **Property 15: Avatars and photos are deterministic, in bounds and in palette**
  - **Validates: Requirements 11.3, 11.4, 18.3**

- [x] 10. Repository links and the Demo_Check

- [x] 10.1 Implement the repository links and coordinate TRY_IT_URL
  - Create `src/demo/links.ts` with `REPO_URL = ''`, `isRepoUrl` and `pagesUrlFor`, as in the design (owner 1 to 39 letters, digits and single inner hyphens; repo 1 to 100 of letters, digits, `.`, `_`, `-`, not `.` or `..` and not `<owner>.github.io` in any case; no trailing slash, query or fragment). This is the only copy of the repository address in `src/demo/`.
  - Popup coordination: popup task 7 creates `src/popup/try-it.ts`. If it does not exist yet, create it exactly as that task defines (`export const TRY_IT_URL = '';` with a doc comment saying the try-it-page spec sets it to an `https:` address) and nothing else from the popup spec; popup task 7 then finds it in place and adds its own test. If it exists, do not change it.
  - Extend `tests/demo/arbitraries.ts` with `ownerArb`, `repoArb` (GitHub's allowed forms, upper-case owners, dots, underscores and hyphens) and `badRepoUrlArb` (trailing slash, query, fragment, `http:`, another host, empty or over-long parts, `<owner>.github.io` repositories, junk).
  - Add example tests in `tests/demo/links.test.ts`: `isRepoUrl(REPO_URL)` is true; `TRY_IT_URL === pagesUrlFor(REPO_URL)`, importing `src/popup/try-it.ts`; `pagesUrlFor('https://github.com/Ghost-Owner/bad-reception')` is `https://ghost-owner.github.io/bad-reception/`; `https://github.com/a/a.github.io` is rejected.
  - Doc comment on every public function and constant stating its invariants.
  - _Requirements: 5.1, 5.2, 5.8, 21.5_

- [x] 10.2 Export the Dist_Check's forbidden-code list
  - In `scripts/dist-check.mjs`, add `export` to `FORBIDDEN_CODE` and nothing else. In `scripts/dist-check.d.mts`, declare `export const FORBIDDEN_CODE: readonly { readonly label: string; readonly pattern: RegExp }[];`.
  - In `tests/scripts/dist-check.test.ts`, add one test that `FORBIDDEN_CODE` holds the labels `eval(`, `new Function`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource` and `sendBeacon`. Every existing case keeps passing unchanged.
  - _Requirements: 2.6_

- [x] 10.3 Implement the Demo_Check
  - Create `scripts/demo-check.mjs` with `readRepoUrl(source)`, `isValidRepoUrl(url)` (the same rule as `isRepoUrl`, written again because the script cannot import TypeScript) and `checkDemo(dir, repo)`, using only Node built-ins, never throwing, returning one string per problem. `checkDemo` reports every case in the design's list: missing or unreadable folder or `index.html`; `repo.ok` false, an empty value or an invalid one; a missing or weakened Content-Security-Policy meta tag or a `script-src` beyond `'self'`; a `script` without `src` or an `on…` attribute; an absolute `src`, `href` or stylesheet `url(` other than REPO_URL-prefixed and `data:` addresses; no relative `link rel="icon"` naming a file in the folder; a `FORBIDDEN_CODE` pattern (imported from `dist-check.mjs`), `chrome.runtime`, `chrome.storage`, `chrome.alarms`, `chrome.tabs` (optional spaces around the dot), `localStorage`, `sessionStorage` or `indexedDB` in a built `.js` file; a font file or font file name; an `http:` or `https:` URL other than REPO_URL, addresses starting with it and `http://www.w3.org/`; built `.js` and `.css` over 400 × 1024 bytes.
  - Create `scripts/demo-check.d.mts` declaring the three functions.
  - Add `tests/scripts/demo-check.test.ts` with sample folders written to a temporary directory: a clean sample passes; one sample per fault fails with a problem naming it (each `FORBIDDEN_CODE` pattern, each `chrome.*` API, each storage name, a font file, an inline script, an `onclick` attribute, a missing and a weakened policy, an absolute asset path, a missing icon, a foreign `https:` URL, an over-budget bundle, an empty and a malformed REPO_URL, a missing folder); REPO_URL-prefixed addresses and `http://www.w3.org/2000/svg` pass; `readRepoUrl` reads the real `src/demo/links.ts` and gives `{ ok: true, value: '' }` while REPO_URL is empty; a file with two `REPO_URL` lines or none gives `{ ok: false }`.
  - Doc comment on every exported function stating its invariants.
  - _Requirements: 2.6, 2.7, 2.8, 5.5, 19.6_

- [x] 10.4 Write property test for the repository and try-it addresses (Property 11)
  - Create `tests/demo/links.property.test.ts`, over `ownerArb`, `repoArb`, `badRepoUrlArb` and `fc.string()`. The Demo_Check half imports `isValidRepoUrl` from `scripts/demo-check.mjs` through its `.d.mts` types and asserts it agrees with `isRepoUrl` on every generated string.
  - **Property 11: The repository address and the try-it address agree**
  - **Validates: Requirements 5.1, 5.2, 5.5**

- [x] 11. Check purity and portability of the Pure_Demo_Modules
  - Add `tests/demo/purity.test.ts` that imports each Pure_Demo_Module in the Node environment with no DOM or Chrome and calls one function or reads one constant from each.
  - In the same file, scan each Pure_Demo_Module (with `stripComments` from `tests/source-scan.ts`) and fail on `chrome.`, `window`, `document`, `location`, `matchMedia`, `crypto`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance`, `Date.now`, `Math.random`, `export default`, the word `any` as a type, an import from `platform/`, `background/`, `intent/`, `popup/`, `shared/selectors`, `shared/dom` or a renderer, an import of a Look_Function, Schedule, slew or antenna module other than `effects-model.ts`, or a stage-threshold literal (20, 40, 60, 80) in `page-model.ts`.
  - _Requirements: 12.5, 18.1, 21.1, 21.2, 21.3, 21.5_

- [x] 12. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 13. The page in the browser

- [x] 13.1 Implement the shape painter
  - Create `src/demo/painter.ts` with `paintShapes(ctx, shapes, scaleX, scaleY)`, as in the design: rectangles, ellipses and polygons filled with `cssColour(PAGE_PALETTE[colour], alpha)`; text from `textBitmap(text)`, each lit pixel a `scale × scale` square at a whole-number position; `imageSmoothingEnabled` false. No decisions of its own.
  - Doc comment stating its invariants.
  - _Requirements: 10.1, 10.5, 11.3, 11.4, 21.5_

- [x] 13.2 Write `index.html` and `styles.css`
  - Create `src/demo/index.html` as in the design: the Content-Security-Policy meta tag exactly as written there, the title, the relative icon link to `../../public/icons/icon-32.png`, the stylesheet link, `header` (visually hidden `h1` "Bad Reception", an `aria-hidden` headline canvas slot, the explanation sentence), `main` (the `noscript` line, the empty `#demo` section, the How_It_Works section with `h2` "How it works", the four Rule_Texts and the three fixed sentences, the Install_Steps section with `h2` "Install it" and an `ol` of the three steps with `chrome://extensions` in a `code` element), `footer` ("All artwork on this page is drawn in code.") and one `script type="module" src="./main.ts"`. No inline script, no `on…` attribute and no `chrome:` link.
  - Create `src/demo/styles.css` as in the design: palette colours as custom properties; one centred column up to 1200 px; the wide layout (two columns from 720 px, Device height `clamp(260px, calc(100vh - 330px), 460px)`); the narrow layout (stacked, TV first, fixed Signal_Panel at the bottom with `main` padded by `var(--panel-height)`); the TV_Set and Phone_Handset with borders, `border-radius`, `box-shadow` and solid backgrounds only, and no `transform`, `filter`, `perspective`, `contain`, `will-change`, `backdrop-filter`, `mask`, `mix-blend-mode` or `opacity` below 1 on any ancestor of a Mount_Point; `aspect-ratio: 4 / 3` on the TV_Screen; the Stage_Name at 1.75 rem; `:focus-visible` 3 px amber outline with 2 px offset; 44 × 44 px minimum hit areas; `.visually-hidden`; `@media (scripting: none)` showing the `h1` and hiding the headline canvas and `#demo`; the `html.calm` rule turning off transitions, animations and smooth scrolling; only 120 ms hover colour transitions; no `@keyframes`, no `@font-face`, no `url(http`; the system font stack; `min-width: 0` on grid children and `overflow-wrap: anywhere` on post text.
  - Add `tests/demo/static-files.test.ts`: `index.html` holds exactly the four `ruleTexts(DEFAULT_CONFIG)`, the three `HOW_IT_WORKS_FACTS`, the headline, the explanation sentence and the three Install_Steps; it has one `header`, one `main`, one `footer`, one `script` with a `src`, no `on…` attribute, a policy holding every directive of Requirement 2.2, a relative icon link and no `href` starting with `chrome:`; `styles.css` has no `@font-face`, `@keyframes` or `url(http`, every `#rrggbb` and `rgb(...)` literal is in `PAGE_COLOURS`, the `html.calm` rule exists, the `:focus-visible` outline is at least 3 px and the forbidden ancestor properties appear on no Device or Mount_Point selector.
  - _Requirements: 1.8, 2.2, 2.4, 2.5, 3.1, 3.2, 3.3, 3.4, 3.6, 3.7, 4.1, 4.5, 5.6, 5.7, 14.5, 16.2, 16.6, 16.8, 16.9, 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 17.7, 18.2, 18.3, 18.5_

- [x] 13.3 Implement the page builder
  - Create `src/demo/page.ts` with `PageNodes`, `PageHandlers` and `buildPage(doc, mode, calmChecked, handlers)`, as in the design: the Devices row for the Display_Mode with a hidden failure line under each Device; the TV_Set with the TV_Screen, picture slot, Screen_Label (`role="img"`, `aria-label="Television showing a late-night broadcast"`) and `aria-hidden` knobs and grille, and no antenna; the Phone_Handset with the Phone_Screen holding only the Sample_Feed slot and an `aria-hidden` keypad, and no status bar or bars; the Signal_Panel (labelled range input 0..100 step 1, the `aria-hidden` Stage_Name, one Decay_Button `button type="button"`, the Playback_Status, the decay note); the Calm_Switch and Sound_Switch (`input type="checkbox" role="switch"`, visible labels, `aria-describedby` descriptions) with the reduced-motion and sound notes; the visually hidden Stage_Announcer (`aria-live="polite"`, `aria-atomic="true"`); the Source_Link only when `REPO_URL` is not empty. Fill the How_It_Works nodes with `ruleTexts(DEFAULT_CONFIG)` and the decay note with `decayNote(DEFAULT_CONFIG)` through `textContent`. The decay note exists only in this script-built Signal_Panel, so it is not in `index.html`. Draw the Bitmap_Font headline on its canvas with `paintShapes` at `headlineScale`, recomputed on resize, with `image-rendering: pixelated`.
  - Build every node with `createElement`/`createElementNS`, set text only through `textContent`, attach listeners only with `addEventListener`. `apply(view)` writes each value only when it changed and toggles `html.calm`. Call `focus()` on nothing.
  - Export the pure `headlineScale(availableWidth, bitmapWidth)` (`clamp(floor(available / bitmap), 2, 6)`, total) and add example tests in `tests/demo/page.test.ts`.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 3.1, 3.2, 3.7, 4.2, 4.6, 5.3, 5.4, 7.1, 7.7, 9.4, 12.6, 13.5, 14.3, 14.4, 14.5, 15.1, 15.6, 15.7, 16.1, 16.3, 16.5, 18.6, 21.4, 21.5_

- [x] 13.4 Implement the Broadcast
  - Create `src/demo/broadcast.ts` with `Broadcast` and `startBroadcast(doc, slot)`, as in the design: a detached 640 × 480 Broadcast_Canvas painted at once; `captureStream(30)` inside `try`/`catch`; on success a Broadcast_Video in `slot` (`muted`, `defaultMuted`, `playsInline`, `autoplay`, volume 0.5, `aria-hidden="true"`, `srcObject` the stream) and `play()` with its rejection caught; the Picture_Source chosen with `pictureKindAt`, counting `waitedMs` on page-frame timestamps; on `canvas` the video removed and the canvas placed in `slot`, `aria-hidden`. `frame(nowMs, calm)` paints `sceneAt(calm ? CALM_SCENE_MS : floor(nowMs))` when `shouldDrawBroadcast` allows. `setMuted` sets `muted` only; the volume stays 0.5. Nothing plays, pauses or seeks the video afterwards.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 10.1, 10.9, 10.10, 10.11, 10.12, 14.6, 15.2, 15.3, 15.4, 15.5, 16.3, 19.1, 20.4_

- [x] 13.5 Implement the Sample_Feed
  - Create `src/demo/feed.ts` with `SampleFeed` and `buildSampleFeed(doc)`, as in the design: a `div` with `role="region"`, `aria-label="Sample feed"`, `tabindex="0"` and `overflow-y: auto`, holding one `article` per Sample_Post with a 40 × 40 Avatar `img` (`alt=""`), name, handle, age, the text as a `p`, and for posts with a photo an `img` with class `feed-photo` at full feed width and its `photoAlt`. Each picture is painted once on a scratch canvas with `paintShapes` and set as `canvas.toDataURL('image/png')`. Nothing scrolls the feed programmatically.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 11.1, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 21.4_

- [x] 13.6 Implement the two renderers on the page
  - Create `src/demo/devices.ts` with `DeviceInputs`, `mountTv`, `mountPhone` and `pickSeeds`, as in the design. Each takes the renderer mount function as a parameter (`main.ts` passes `mountTvRenderer` and `mountPhoneRenderer`), so tests can pass spies. Each device holds its own Effects_Model from `startModel()`; `frame(nowMs)` is `deviceFrame(model, inputs.view(nowMs), nowMs)`, keeping the returned model; `onUse(t)` replaces only that device's model with `modelUse(model, t)` and wakes its handle; `onError` calls `onFailure` only. The TV options are `{ mount: tvScreen, picture: broadcast.picture(), insertAfter: pictureSlot, avoid, frame, onUse, seed, env, zIndex: 1, onError }`, the phone's `{ mount: phoneScreen, feed: feed.region, images: () => feed.photos, avoid, frame, onUse, seed, env, zIndex: 10, onError }`, with `pixelFilter` left undefined. The page mounts the renderers directly, so it shows no window frame and no off-air block; if it ever mounts through the Effects_Hook it uses `createEffectsHook({ windowFrame: false, offAirBlock: false })` (device-frame Requirement 10.2). `pickSeeds(source)` takes a `crypto`-like object or `undefined` and returns two values from `getRandomValues(new Uint32Array(2))`, or the fixed Seeds 1 (TV) and 2 (phone) when it is missing or throws.
  - Create `tests/demo/fake-env.ts`: a `RenderEnv` whose frames and visibility the test drives by hand, modelled on `fakeEnv` in `tests/content/shared/dom.test.ts` (that file is not changed).
  - Add example tests in `tests/demo/devices.test.ts` with spy mount functions: each spy receives the options listed above; a use on the TV changes only the TV model, and the first counted use gives a Burst of `FIRST_BURST_MS` and the next a shorter one; `onError` from one device calls only its `onFailure`; `pickSeeds(undefined)` and a throwing source give 1 and 2.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.8, 13.1, 13.2, 13.3, 13.4, 18.1, 20.1, 20.2, 20.3, 20.5_

- [x] 13.7 Implement the page controller
  - Create `src/demo/page-controller.ts` with `createPageController(inputs)`, holding the page's state from the design's `main.ts` steps 3, 5, 6 and 7 so it can be tested without a DOM. `inputs` are the Page_Options, the reduced-motion match, the `RenderEnv`, a page writer (`apply`, `announce`), the Broadcast (`frame`, `setMuted`, `kind`) or `null`, and a function returning the mounted renderer handles. It returns `viewFor(nowMs)` (steps the Playback_Clock and builds `pageModel` only on the first call with a given timestamp, caching the view; on a `done` sample ends the Playback with the Demo_Signal at 100), `step(nowMs)` for the page frame loop (apply, Stage_Announcer, `broadcast.frame`, `setMuted(view.videoMuted)`, `wake()` on every handle when the Live_Reading, Calm_Flag or mute setting changed, and the keep-running rule from the design), and the handlers `onSlider`, `onDecay`, `onCalm`, `onSound`, `onReducedMotion` and `onHidden` (steps the clock as hidden). The state starts with the Demo_Signal at `options.signal ?? OPENING_SIGNAL`, no Playback, the Calm_Switch from `options.calm` and the Sound_Switch off. Reads no `location`, `matchMedia` or `crypto`.
  - Add example tests in `tests/demo/page-controller.test.ts` with `tests/demo/fake-env.ts` and spies: two `viewFor` calls with one timestamp step the clock once and return the same object; `?signal=30` options give a first view with Live_Reading 30 and no Playback; no `signal` gives 45; slider input ends a Playback and keeps the value; the Decay_Button starts at 100 and a second press stops keeping the value; stepping past 133000 ms of visible frames ends at 100 with "Watch it decay"; hidden frames do not advance the Playback; `onCalm`, `onSound` and a renderer use leave the Playback as it was; a change of the Live_Reading, the Calm_Flag or the Sound_Switch wakes both handles on the next step; the Stage_Announcer gets "Stage: Poor" on the first step.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 3.5, 6.11, 6.12, 7.2, 7.6, 7.8, 8.10, 8.11, 8.12, 9.2, 9.3, 9.9, 12.7, 13.3, 14.1, 14.2, 15.1, 15.3, 15.4, 16.4, 19.1, 19.2, 19.3_

- [x] 13.8 Implement the entry module
  - Create `src/demo/main.ts`, the only module that reads `location`, `matchMedia` and `crypto`: parse `location.search` once; read `matchMedia('(prefers-reduced-motion: reduce)')` (false when `matchMedia` is missing) with a `change` listener; `pickSeeds(globalThis.crypto)`; `buildPage`; `startBroadcast` only when the TV is shown and `buildSampleFeed` only when the phone is shown, placing the feed in the Phone_Screen; `createPageController`; `mountPhone` at once and `mountTv` once `broadcast.ready` settles, before which no TV frame is drawn; the page frame loop with `startFrameLoop(browserRenderEnv(window), controller.step, guard)`; a `visibilitychange` listener calling `onHidden` when hidden; a `ResizeObserver` on the Devices row that wakes the renderers and sets `--panel-height` while `panelIsFixed()`; `avoid` returning the Signal_Panel's box while fixed. Wrap every listener in the page's error guard and catch every promise, so nothing is logged and no error escapes. Never write the URL.
  - _Requirements: 6.11, 6.13, 12.3, 14.1, 14.2, 17.4, 17.6, 19.2, 19.3, 20.4, 20.5, 21.6_

- [x] 14. Build, scans and deployment

- [x] 14.1 Implement the Demo_Build and the Demo_Server
  - Create `scripts/demo-config.mjs` exporting `demoViteConfig(rootDir)`, the Vite config from the design (`configFile: false`, `root` `src/demo`, `base: './'`, `mode: 'production'`, `publicDir: false`, `outDir` `dist-demo`, `emptyOutDir: true`, `target: 'chrome120'`, `minify: 'esbuild'`, `sourcemap: false`, `modulePreload: { polyfill: false }`, `assetsInlineLimit: 0`, `reportCompressedSize: false`, `preview` at `127.0.0.1:4174` with `strictPort: true` and `open: false`), with absolute paths built from `rootDir`, and `scripts/demo-config.d.mts`.
  - Create `scripts/demo.mjs`, modelled on `scripts/fixture.mjs`: `build(config)`; on a build error print it and exit 1; then `readRepoUrl` on `src/demo/links.ts` and `checkDemo('dist-demo', repo)`; print every problem and set exit code 1 if there is any, else print "demo check passed". With `--serve`, serve with `preview(config)` after a successful build, printing Demo_Check problems as warnings and serving anyway; serve nothing when the build fails. It never writes to `dist/` or `.fixture/`.
  - In `package.json`, add `"build:demo": "node scripts/demo.mjs"` and `"demo": "node scripts/demo.mjs --serve"`. Add no dependency.
  - Add `tests/scripts/demo-build.test.ts`: `demoViteConfig` has the fields above and an `outDir` ending in `dist-demo`, never `dist` or `.fixture`; `package.json` has both scripts with those commands; `.gitignore` lists `dist-demo/`; `scripts/build.mjs` does not mention `dist-demo`.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 19.5, 19.6_

- [x] 14.2 Add the source scans for the try-it page
  - Create `tests/demo/demo-scan.test.ts` using `tests/source-scan.ts`, over every file in `src/demo/`: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, `setTimeout`, `setInterval`, `.focus(`, `history.`, writes to `location`, `scrollTo`, `scrollTop =`, `scrollIntoView`, `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, `serviceWorker`, `AudioContext`, `new Audio`, `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, `@font-face`, `FontFace` or `url(http`; `location`, `matchMedia` and `crypto` only in `main.ts`; no `github.com/` outside `links.ts`; no `href` starting with `chrome:`; no image file in `src/demo/`; no `export default` and no `any` type.
  - Add the brand check: a list of real broadcaster, channel, network, phone maker, carrier, social network and video site names (for example BBC, CBS, NBC, ABC, Fox, CNN, HBO, Nokia, Motorola, Samsung, Apple, iPhone, Ericsson, Vodafone, Verizon, AT&T, T-Mobile, Facebook, TikTok, Snapchat, Twitter, Vimeo, Twitch) must not appear, as whole words in any case, in `src/demo/` or the Sample_Post data, other than the allowed words "YouTube", "Chrome", "GitHub", "x.com" and "instagram.com" in page text.
  - Add a check that `package.json` `dependencies` is absent or empty.
  - _Requirements: 2.3, 2.4, 2.5, 3.6, 5.7, 5.8, 6.13, 11.8, 15.8, 16.5, 18.4, 18.5, 19.5, 21.4, 21.5, 21.6_

- [x] 14.3 Add the Pages_Workflow
  - Create `.github/workflows/pages.yml` as in the design: triggers `push` to `main` and `workflow_dispatch`; top-level `permissions: {}`; `concurrency` group `pages` with `cancel-in-progress: false`; a `build` job on `ubuntu-latest` with `contents: read` running `actions/checkout`, `actions/setup-node` (`node-version: 22`, `cache: npm`), `npm ci`, `npm test`, `npm run lint`, `npm run build:demo` and `actions/upload-pages-artifact` with `path: dist-demo`; a `deploy` job with `needs: build`, only `pages: write` and `id-token: write`, the `github-pages` environment with `url: ${{ steps.deployment.outputs.page_url }}`, and `actions/deploy-pages` with `id: deployment`. No secret, no third-party action.
  - Action versions: the design pins `actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-pages-artifact@v3` and `actions/deploy-pages@v4` but could not check them. When writing the file, check each action's current major release on its GitHub releases page and use the latest major tag (for example `@v5` if it exists), keeping `upload-pages-artifact` and `deploy-pages` on majors that work together. Record the versions chosen in `docs/build-log.md` (task 18).
  - Add `tests/scripts/pages-workflow.test.ts` that reads the file as text and asserts: both triggers and the `main` branch; the step order `npm ci`, `npm test`, `npm run lint`, `npm run build:demo`; `node-version: 22`; every `uses:` starts with `actions/` and ends with `@v<major>`; `permissions: {}` at the top; `contents: read` in `build` and exactly `pages: write` and `id-token: write` in `deploy`; `needs: build`; `name: github-pages`; `cancel-in-progress: false`; no `secrets.` reference.
  - _Requirements: 22.1, 22.2, 22.3, 22.4, 22.5, 22.6, 22.7, 22.8_

- [x] 15. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 16. Operator and reviewer check: invented names against real brands
  - Done 2026-12-05 at the operator's request, from knowledge of well-known brands (no web search): the programme "Moon Watch" was close to a well-known watch line's name and is now "Moon Hour, live till dawn" in `src/demo/scene.ts`; every other name listed below was clean. The try-it requirements and design may still quote the old programme title. See `docs/build-log.md`.
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does.
  - First pass by the reviewer agent: list which of these names, from its own knowledge, may match a real person, account, brand, broadcaster, network, phone maker or place, and why: the channel "CH 13 HOLLOWMERE", the programme "Moon Watch, live till dawn", the town "Hollowmere", and the nine account names and handles in `src/demo/feed-data.ts` (Pip Gloamwhistle, Crumbcatcher Bakes, Agnes Thimbleby-Cray, Wobbly Kite Co-op, Dr Ozias Fernwick, Bramble the Cat, Tamsin Owlbury, Sock Drawer Monthly, Hollowmere Lantern Club).
  - The operator then searches each name and handle on the web, on x.com and on instagram.com, and reports any real account, business, broadcaster or trademark with the same or a confusingly close name. Any hit is replaced in `src/demo/feed-data.ts` or `src/demo/scene.ts` in a new task, keeping every Bitmap_Font glyph and the feed-data example tests valid, and the result is recorded in `docs/build-log.md`.
  - _Requirements: 10.5, 11.2, 18.4_

- [x] 17. Reviewer check
  - Delegate to the reviewer agent: check the finished page (`src/demo/`, `scripts/demo.mjs`, `scripts/demo-config.mjs`, `scripts/demo-check.mjs`, the `scripts/dist-check.mjs` export, `.github/workflows/pages.yml`) against `accessibility.md` (flash limits, calm version of every effect, keyboard reach, names, focus outlines, the signal as text, sound off by default and never above the page volume), the privacy and local-only rules (no network request, no storage, the page policy, the workflow's permissions), the Manifest V3 rules (no change to the extension, no remote code, no `eval`) and the product principles (diegetic only inside the Devices, block only at zero with the page itself blocking nothing, original artwork). Fix every finding the reviewer marks as a violation in this task, and record the rest in task 18.
  - _Requirements: 2.1, 2.2, 2.3, 2.5, 14.5, 14.6, 15.8, 16.1, 16.2, 16.3, 18.1, 18.2, 18.4, 18.5, 18.6, 22.6_

- [x] 18. Record the work
  - Append an entry to `docs/build-log.md` for the completed task groups, in the format of the existing entries: what was added; the one change to `scripts/dist-check.mjs`; whether `src/popup/try-it.ts` was created here or already existed from popup task 7; the decisions this plan took beyond the design (`page-controller.ts`, `pictureKindAt` and `PICTURE_WAIT_MS` in `draw-gate.ts`, `pickSeeds`, renderer mount functions passed as parameters, `headlineScale`, `HOW_IT_WORKS_FACTS`, the decay note kept out of `index.html`, `isValidRepoUrl` exported from the Demo_Check, `scripts/demo-config.mjs`, `tests/demo/fake-env.ts`, `PAGE_PALETTE` declared with `as const satisfies`, `PhotoKind` defined in `feed-data.ts`, and no automated test running the full Demo_Build); the action versions chosen for the Pages_Workflow; the reviewer's findings; the brand-name check result once the operator reports it; any counterexamples fast-check found; and any other deviation from this spec.
  - _Requirements: 21.5_

- [x] 19. Set REPO_URL and TRY_IT_URL
  - Blocked until the operator names the GitHub owner and repository. Do not guess them.
  - In one change, set `REPO_URL` in `src/demo/links.ts` to `https://github.com/<owner>/<repo>` and `TRY_IT_URL` in `src/popup/try-it.ts` to `https://<owner in lower case>.github.io/<repo>/`. Change nothing else. `tests/demo/links.test.ts` and Property 11 must still pass, and `readRepoUrl` must read the new value.
  - The operator also turns on GitHub Pages with the source "GitHub Actions" in the repository settings (a one-time manual setting, not code).
  - _Requirements: 5.1, 5.2, 5.3, 5.5_

- [x] 20. Operator verification: all tests pass
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does.
  - Run `npm test` and confirm it exits clean, including the existing Dist_Check tests after the `FORBIDDEN_CODE` export.
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 2.6, 21.1_

- [x] 21. Operator verification: lint passes
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does.
  - Run `npm run lint` and confirm it exits clean.
  - Confirm the lint probes: a `Math.random()` or `Date.now()` call added to `src/demo/scene.ts` is rejected; a `document` reference added to `src/demo/page-model.ts` is rejected; an `innerHTML` assignment added to `src/demo/page.ts` is rejected; an import from `../popup/try-it` added to `src/demo/page.ts` is rejected. Revert all four afterwards.
  - _Requirements: 21.2, 21.3, 21.4, 21.5_

- [x] 22. Operator verification: the extension build is unchanged
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does.
  - Run `npm run build` and confirm it exits clean, including "dist check passed", and that `dist/` holds no try-it page files and `dist-demo/` is not touched.
  - _Requirements: 1.5, 2.6_

- [x] 23. Operator verification: the demo build and check succeed
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does. Run this after task 19 has set REPO_URL.
  - Run `npm run build:demo` and confirm it exits clean with "demo check passed"; `dist-demo/` holds `index.html`, one script, one stylesheet and the icon under `assets/`, every reference relative; the script and stylesheet together are under 400 KB; `dist/` and `.fixture/` are unchanged.
  - Temporarily set `REPO_URL` back to `''` (and `TRY_IT_URL` to `''`), run `npm run build:demo` again and confirm it exits 1 with the REPO_URL problem. Restore both values afterwards.
  - _Requirements: 1.2, 1.3, 1.5, 1.7, 1.8, 2.7, 5.5, 19.6_

- [x] 24. Operator verification: the demo server runs
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does.
  - Run `npm run demo` in a terminal and open `http://127.0.0.1:4174/` in Chrome 120 (and current Chrome). Confirm the page opens at signal 45 ("Poor"); the DevTools network panel shows only the page's own HTML, script, stylesheet and icon; the console is empty; the Source_Link points at REPO_URL. Stop the server afterwards.
  - _Requirements: 1.4, 2.1, 3.5, 5.3, 20.4_

- [x] 25. Operator verification: screenshots of every stage in both modes
  - Left for the operator to confirm. The implementing agent must not mark this task complete. The operator (or the effects-artist agent with Playwright on the Demo_Server, confirmed by the operator) takes the screenshots and sends back what they show; the agent then records the findings in `docs/build-log.md` and fixes what they reveal in new tasks.
  - With `npm run demo` running, screenshot:
    - Every stage in TV mode: `?signal=90&mode=tv`, `?signal=70&mode=tv`, `?signal=50&mode=tv`, `?signal=30&mode=tv`, `?signal=10&mode=tv` and `?signal=0&mode=tv` (after the Sign_Off, showing the Test_Card).
    - Every stage in phone mode: the same six signals with `&mode=phone` (signal 0 showing "No Service").
    - The calm versions: the same twelve addresses with `calm=1` (for example `?signal=30&calm=1&mode=tv`), and separately the default page with `prefers-reduced-motion: reduce` emulated in the DevTools Rendering panel, showing the reduced-motion note.
    - Widths: the default page at 360 px wide (stacked Devices, TV first, Signal_Panel fixed at the bottom, nothing cut off at the end) and at 1280 × 720 (headline, sentence, both screens and the Signal_Panel visible with no scrolling).
    - The decay playback: press "Watch it decay" and screenshot during the drain ("Draining as if you were scrolling a feed."), during the hold ("No signal left.", Test_Card and "No Service"), during the refill ("Refilling as if you had closed the feed."), and at the end (signal 100, "Watch it decay"). Report the total time (about 133 s), that switching tabs mid-playback pauses it and it resumes from the same point, and that dragging the slider stops it.
    - Keyboard focus: Tab from the top through every control and screenshot the focus ring on the Signal_Slider, the Decay_Button, the Calm_Switch, the Sound_Switch, the Sample_Feed, the Antenna_Control, the Raise_Phone_Control and the Source_Link. Report that the order follows the layout, Enter or Space works the button and switches, and arrows, Home and End move the slider.
  - Also report: each stage is clearly worse than the one before and stage 0 (Clear, signal 90) draws nothing over the Broadcast or feed; nothing flashes; no sound plays until the Sound_Switch is turned on, then a faint hiss follows the picture; the antenna and raise-phone bursts get shorter on each use; with a screen reader the TV is "Television showing a late-night broadcast" and stage changes are announced as "Stage: <name>"; the page works at 200% zoom; the noscript view (JavaScript disabled) shows the headline, sentence, How_It_Works and Install_Steps; and a 10 s performance trace at `?signal=10` in both mode on a 1280 × 800 window averages at least 55 fps.
  - _Requirements: 2.1, 3.1, 3.4, 3.7, 6.11, 6.12, 8.10, 8.11, 8.12, 9.1, 9.2, 9.3, 9.4, 10.11, 11.5, 12.8, 13.4, 14.4, 14.6, 15.1, 15.3, 16.1, 16.2, 16.3, 16.4, 16.8, 16.9, 17.1, 17.2, 17.3, 17.4, 17.5, 17.7, 18.2, 18.6, 19.4_

- [x] 26. Follow-up fixes from the operator's runs after task 19

- [x] 26.1 Keep REPO_URL typed as `string`
  - Operator finding: `npm run lint` fails in tsc with TS2367 at `src/demo/page.ts(258,7)` and `tests/demo/links.test.ts(8,12)`, because `REPO_URL` now has the literal type of its address, so comparing it with `''` has no overlap.
  - Declare `export const REPO_URL: string = '…';` in `src/demo/links.ts`, so both comparisons stay meaningful. Let `readRepoUrl` in `scripts/demo-check.mjs` accept the optional `: string` annotation on the strict line (any other annotation is still rejected), and add both cases to `tests/scripts/demo-check.test.ts`.
  - This commit also carries the narrow Signal_Panel fix in `src/demo/styles.css` recorded after task 19.
  - _Requirements: 5.1, 5.3, 5.5_

- [x] 26.2 Keep the phone layers inside the Phone_Screen when it is scrolled out of view
  - Operator finding: at 360 × 740, with the handset below the fold, the reception-bars indicator is drawn at the top right of the viewport over the page title; with `?mode=phone` it sits inside the handset's screen.
  - Every phone layer, the indicator included, stays inside the mount's own screen box: clipped to it when the box is partly outside the viewport and hidden when it is wholly outside. Add a test.
  - Fixed in the Phone_Renderer (`confineIndicator` and `confineToArea` in `src/content/phone/renderer.ts`): with a Feed_Region or `screen` box, the Reception_Indicator and the calm searching label are shown only wholly inside the visible feed area. With no Feed_Region at all the viewport fallback of reception-effects 19.5 is unchanged. Tests in `tests/content/phone/confine.test.ts` and `confine.property.test.ts`.
  - _Requirements: 18.6; reception-effects 19.5, 20.3_

## Notes

- Property tests use fast-check with `numRuns: 200` (`PROPERTY_RUNS`) and are titled with the tag **Feature: try-it-page, Property {number}: {property_text}**. They live in `tests/demo/` and end in `.property.test.ts`.
- Each property test task sits directly after the code task it tests. Property 6 checks both `pageModel` and `deviceFrame`, so it follows task 4.4. Property 11 checks both `links.ts` and the Demo_Check's REPO_URL rule, so it follows task 10.3.
- Property test tasks are not marked optional, to match the earlier plans.
- No DOM library is added to the tests. The DOM modules are checked through their pure helpers (`pictureKindAt`, `headlineScale`, `deviceFrame`), the page controller and device tests with the fake `RenderEnv` and spies, the static-file tests, the source scans, the Demo_Check and the operator's screenshots.
- Popup dependency: task 10.1 creates `src/popup/try-it.ts` only if popup task 7 has not run; task 4.1's `displayedSignal` comparison runs only once popup task 3 exists; task 19 changes `TRY_IT_URL`, which the popup's Try_It_Link reads.
- Tasks 16 and 20 to 25 are for the operator to run and confirm. Task 19 waits for the operator to name the repository. Turning on GitHub Pages with the source "GitHub Actions" is a one-time manual repository setting.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "3.1", "6.1", "7.1"] },
    { "id": 3, "tasks": ["2.3", "3.2", "4.1", "6.2", "7.2", "8.1", "9.1"] },
    { "id": 4, "tasks": ["3.3", "4.2", "5.1", "8.2", "8.4"] },
    { "id": 5, "tasks": ["3.4", "4.3", "4.4", "5.2", "8.3", "8.5", "9.2"] },
    { "id": 6, "tasks": ["4.5", "9.3", "10.1", "10.2"] },
    { "id": 7, "tasks": ["10.3"] },
    { "id": 8, "tasks": ["10.4"] },
    { "id": 9, "tasks": ["11"] },
    { "id": 10, "tasks": ["12"] },
    { "id": 11, "tasks": ["13.1", "13.2", "13.3"] },
    { "id": 12, "tasks": ["13.4", "13.5"] },
    { "id": 13, "tasks": ["13.6"] },
    { "id": 14, "tasks": ["13.7"] },
    { "id": 15, "tasks": ["13.8"] },
    { "id": 16, "tasks": ["14.1", "14.2", "14.3"] },
    { "id": 17, "tasks": ["15"] },
    { "id": 18, "tasks": ["16"] },
    { "id": 19, "tasks": ["17"] },
    { "id": 20, "tasks": ["18"] },
    { "id": 21, "tasks": ["19"] },
    { "id": 22, "tasks": ["20"] },
    { "id": 23, "tasks": ["21"] },
    { "id": 24, "tasks": ["22"] },
    { "id": 25, "tasks": ["23"] },
    { "id": 26, "tasks": ["24"] },
    { "id": 27, "tasks": ["25"] }
  ]
}
```
