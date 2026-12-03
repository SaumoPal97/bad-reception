# Requirements Document

## Introduction

The try-it page is the public "working app" link for Bad Reception and the first thing a visitor opens. It is a standalone web page that needs no extension and no network: a short headline and one sentence, an old television drawn in CSS showing an original late-night Broadcast, an old mobile phone drawn in CSS showing an invented Sample_Feed, and one large Signal_Slider that drives both through the real signal engine, stage mapping and renderers. This spec covers, all in `src/demo/` unless stated:

- The pure page logic: the Options_Parser and Options_Formatter for `?signal=`, `?calm=` and `?mode=`, the Playback_Function that runs a full decay and refill with the engine in demo mode, the Page_Model that ties the Signal_Slider, the Stage_Name and the Live_Reading together, the How_It_Works text built from the engine defaults, and the scene model of the Broadcast.
- The Try_It_Page itself: `src/demo/index.html`, its stylesheet and its script, the TV_Set and the Phone_Handset drawn in CSS, the Broadcast drawn on a canvas, the Sample_Feed with generated avatars and photos, the Decay_Button, the Calm_Switch and the Sound_Switch, the How_It_Works section, the Source_Link and the Install_Steps.
- The Demo_Build (`npm run build:demo` into `dist-demo/`), the Demo_Server (`npm run demo`) and the Demo_Check.
- The REPO_URL constant, and the value of the popup's TRY_IT_URL constant.
- The Pages_Workflow: a GitHub Actions workflow that tests, builds and deploys the Try_It_Page to GitHub Pages on every push to `main`.

Existing behaviour this spec builds on, by name: `advanceSignal`, `DEFAULT_CONFIG` (`passiveDrainPerMinute` 4, `intentionalDrainPerMinute` 1.5, `awayRefillPerMinute` 1, `focusBonus` 40, `focusSessionMinutes` 25, `demoMultiplier` 60), `SIGNAL_MIN`, `SIGNAL_MAX`, `FIRST_BURST_MS` and `stageForSignal` from `src/engine/`; `STAGE_THRESHOLDS` and `Stage` (`src/content/shared/stages.ts`); `readingForSignal` and `SignalReading` (`src/content/shared/reading.ts`); `startModel`, `modelFrame` and `modelUse` (`src/content/shared/effects-model.ts`); `calmFlag` (`src/content/shared/calm.ts`); `mountTvRenderer` (`src/content/tv/renderer.ts`) and `mountPhoneRenderer` (`src/content/phone/renderer.ts`) with `TvRendererOptions`, `PhoneRendererOptions`, `FrameInput`, `RenderEnv` and `RendererHandle` (`src/content/shared/renderer-types.ts`); `browserRenderEnv` (`src/content/shared/dom.ts`); `hissGain` and `HISS_MAX` (`src/content/shared/hiss-gain.ts`); `GLYPHS` and `textBitmap` (`src/content/shared/bitmap-font.ts`); `relativeLuminance` and `isSaturatedRed` (`src/content/shared/colour.ts`); the popup spec's Displayed_Signal rule, Stage_Names and `TRY_IT_URL` (`src/popup/try-it.ts`); the Build (`scripts/build.mjs`) and the forbidden-code patterns of the Dist_Check (`scripts/dist-check.mjs`).

Out of scope: any change to the signal engine, intent detection, the Service_Worker, the Stored_State, the Effects' Look_Functions, Schedules or renderers (the try-it page uses them as they are); the browser-check fixture (`tests/browser/fixture/`, `scripts/fixture.mjs`, `.fixture/`), which stays a separate test harness; a Chrome Web Store listing; analytics of any kind.

Decisions taken where the notes were silent (reviewable):

- **Fixture kept separate.** `.fixture/` is the git-ignored build output of the browser-check fixture in `tests/browser/fixture/`: a test page with test-only parameters (`view=player|fallback|viewport`, `pixelfilter=`). The Try_It_Page is a product page with three public options, so it is a separate Vite root (`src/demo/`) and a separate script (`scripts/demo.mjs`). It copies the fixture's approach: Vite's JavaScript API with `configFile: false`, `base: './'`, no module-preload polyfill and a Content-Security-Policy meta tag. The fixture is not changed.
- **What `npm run demo` serves.** `npm run demo` runs the Demo_Build and then serves `dist-demo/` with Vite's preview server at `http://127.0.0.1:4174/` (the fixture uses 4173), so the page served locally is exactly the page that is deployed. There is no hot-reload dev server, because its WebSocket would break the page's `connect-src 'none'` policy.
- **Opening signal.** Without `?signal=`, the page opens at signal 45 (stage 2, Poor), so the first view already shows ghosting, scanlines and blocky pixels while the content is still recognisable. At 100 a first-time visitor would see two ordinary screens and no product.
- **Shown_Signal.** The page holds an exact Demo_Signal (the engine's value during Playback). What the Signal_Slider shows, the Stage_Name and the Live_Reading handed to both renderers all come from one whole number, the Shown_Signal, using the popup's Displayed_Signal rule (0 exactly at 0, 1 above 0 and below 1, otherwise rounded down). A range input with step 1 cannot hold the engine's fractional value, so without this rule the slider and the reading would disagree. The Displayed_Reading still moves smoothly because the renderers slew towards the Live_Reading.
- **Playback timing.** "Watch it decay" sets the Demo_Signal to 100 and plays, on a Playback_Clock that runs only while the page is visible: the Drain_Phase computes `advanceSignal` from 100 in context `passive` with demo mode on (4 × 60 = 240 points a minute, so 0 at exactly 25 000 ms with the defaults); the Hold_Phase keeps signal 0 for 8000 ms, so the TV's Sign_Off (2000 to 6000 ms) finishes and the Test_Card and "No Service" are seen; the Refill_Phase computes `advanceSignal` from 0 in context `away` with demo mode on (1 × 60 = 60 points a minute, so 100 at 100 000 ms). The whole Playback lasts 133 000 ms with the defaults. The refill is slow because that is the engine's real refill rate; the visitor can drag the slider at any time. Every sample is computed from the phase start, not by adding steps, so sampling at any times gives the same values.
- **Stopping Playback.** Moving the Signal_Slider stops Playback and keeps the slider's value. While Playback runs the Decay_Button reads "Stop" and stops Playback, keeping the current Demo_Signal. The Calm_Switch, the Sound_Switch and the antenna controls do not stop Playback.
- **Real renderers, real Visits.** Each device (TV and phone) has its own Effects_Model started with `startModel()` at page load and its own Seed, just as each content script has its own. A Visit is one page load, so the antenna's halving bursts reset only on reload, as in the extension. Uses go through `modelUse` and frames through `modelFrame`, unchanged.
- **The Broadcast reaches the TV as a video.** The Broadcast is drawn on a Broadcast_Canvas, and the TV_Renderer's Picture_Source is a muted, playing `video` element showing `Broadcast_Canvas.captureStream()`. That runs the same video path as YouTube, including the Hiss, which the TV_Renderer builds only for a video. If `captureStream` or playback fails, the canvas itself is the Picture_Source (Requirement 11.4 of reception-effects) and the Sound_Switch is disabled with a note.
- **Sound.** The Sound_Switch is off on every page load. While it is off the TV_Renderer gets `muteSound` true and the Broadcast_Video stays muted. Turning it on (a trusted click or key press, which Web Audio needs) unmutes the Broadcast_Video, which has no audio track of its own, and sets `muteSound` false. The Broadcast_Video volume is fixed at 0.5, so by `hissGain` the Hiss is at most 0.15 of full scale. There is no `?sound=` option, so a URL can never start sound.
- **Calm effects.** The Calm_Flag on the page is `calmFlag(prefers-reduced-motion matches, Calm_Switch checked)`. The Calm_Switch starts checked when `?calm=1` is given. While the Calm_Flag is true the Broadcast shows one still frame and the page itself runs no CSS transition or animation. While reduced motion is requested by the system, the page says so under the switch.
- **Display_Mode.** `?mode=tv` mounts only the TV_Set and `?mode=phone` only the Phone_Handset, each centred, for screenshots. Any other value, or none, shows both. The Signal_Slider and the other controls are shown in every Display_Mode.
- **URL grammar.** Option names and values are case-sensitive. The first occurrence of a name counts. `signal` accepts an optional sign, digits and an optional decimal fraction (no exponent, hex or `Infinity`); the number is clamped to 0 to 100 and then rounded to the nearest whole number (halves up). `calm` is on exactly for `1`. An Options_Formatter prints options back to a query string, so the operator's screenshot list can be generated and the parser has a round-trip test. The URL is only read, never rewritten.
- **No reception bars on the phone frame.** The Phone_Handset drawn in CSS has no status bar of its own. The only bars are the Phone_Renderer's Reception_Indicator, which appears from stage 1, as on a real social site. The TV_Set likewise has no decorative antenna: the only antenna is the real Antenna_Control.
- **Headline and sentence.** The headline is "Bad Reception", drawn with the Bitmap_Font with the same text visually hidden for assistive technology. The sentence is "A Chrome extension that makes YouTube fade like an old TV and social feeds fade like an old phone the longer you watch. At zero the site is off the air and blocked until signal returns." The Try_It_Page itself only shows the effect: it blocks nothing on its own page.
- **Narrow screens.** Below 720 CSS pixels of viewport width the devices stack (TV first) and the Signal_Panel (slider, stage name, Decay_Button) stays fixed at the bottom of the viewport, so the visitor can drag the slider while looking at either device.
- **Repository address.** The repository has no remote yet, so the GitHub owner and name are unknown. REPO_URL (in `src/demo/links.ts`) and the popup's TRY_IT_URL are set together in one change once the operator names the repository: REPO_URL `https://github.com/<owner>/<repo>` and TRY_IT_URL `https://<owner in lower case>.github.io/<repo>/`. Until then both are the empty string, the page shows the Install_Steps without the Source_Link, and the Demo_Check fails the Demo_Build, so a page without its source link cannot be deployed. If `src/popup/try-it.ts` does not exist yet, this spec creates it as the popup spec defines it.
- **Install steps.** The extension is not in the Chrome Web Store, so the Install_Steps describe building from source and loading `dist/` unpacked. `chrome://extensions` is written as text, because pages cannot link to it.
- **Workflow scope.** The Pages_Workflow runs `npm ci`, `npm test` and `npm run lint` before `npm run build:demo`, so a type or purity-lint error also blocks a deploy. It uses only GitHub's own `actions/*` actions, on Node 22, and grants `pages: write` and `id-token: write` only to the deploy job. Turning on GitHub Pages with the source "GitHub Actions" is a one-time repository setting the operator makes by hand.
- **Renderer failure on the page.** If a renderer destroys itself after an error, its device keeps showing the clean picture and the page shows one line of text under that device: "The effect stopped in this browser. Reload to try again." This is page text, not on-screen feedback inside the device.
- **Favicon.** The page declares a relative icon link to a copy of the extension's 32-pixel icon, so the browser does not request `/favicon.ico` from the site root, which on GitHub Pages is outside the page's folder.

## Glossary

- **Try_It_Page**: the standalone web page built from `src/demo/`, served by the Demo_Server and deployed by the Pages_Workflow.
- **Demo_Build**: `npm run build:demo`, which builds the Try_It_Page into `dist-demo/` and then runs the Demo_Check.
- **Demo_Server**: `npm run demo`, which runs the Demo_Build and serves `dist-demo/` locally.
- **Demo_Check**: the dependency-free Node script that inspects `dist-demo/` at the end of the Demo_Build.
- **Pages_Workflow**: the GitHub Actions workflow file `.github/workflows/pages.yml`.
- **Query_String**: the `search` part of the page's URL, with or without its leading `?`.
- **Page_Options**: the plain record `{ signal, calm, mode }` read from the Query_String: `signal` a whole number from 0 to 100 or `null`, `calm` a boolean, `mode` one of `both`, `tv` and `phone`.
- **Options_Parser**: the pure function in `src/demo/` from any string to Page_Options.
- **Options_Formatter**: the pure function in `src/demo/` from Page_Options to a Query_String.
- **Signal_Grammar**: an optional `+` or `-`, then one or more digits with an optional `.` and zero or more digits, or a `.` and one or more digits; nothing else, with no surrounding spaces.
- **Opening_Signal**: 45, the signal the page opens at when `signal` is `null`.
- **Display_Mode**: the Page_Options `mode`: `both` shows the TV_Set and the Phone_Handset, `tv` only the TV_Set, `phone` only the Phone_Handset.
- **Demo_Signal**: the exact signal value the page holds, a finite number from 0 to 100.
- **Shown_Signal**: the whole number derived from the Demo_Signal by the popup's Displayed_Signal rule: 0 when the Demo_Signal is 0, 1 when it is above 0 and below 1, otherwise the Demo_Signal rounded down.
- **Stage_Name**: the name of `stageForSignal(Shown_Signal)`: Clear (0), Weak (1), Poor (2), Bad (3), Failing (4) or Off-air (5).
- **Live_Reading**: `readingForSignal(Shown_Signal)`, the one Signal_Reading the page hands to both Effects_Models as their live reading.
- **Page_Model**: the pure function in `src/demo/` from the page's state (Demo_Signal, Playback state, Calm_Switch, Sound_Switch, reduced-motion match, Display_Mode) to everything the page writes: the slider value, its `aria-valuetext`, the Stage_Name, the Live_Reading, the Calm_Flag, the mute setting, the Decay_Button label and the Playback_Status.
- **Signal_Slider**: the range input from 0 to 100 in steps of 1 that sets the Demo_Signal.
- **Signal_Panel**: the group holding the Signal_Slider, the Stage_Name and the Decay_Button.
- **Decay_Button**: the button that starts and stops Playback.
- **Playback**: the run started by the Decay_Button: the Drain_Phase, then the Hold_Phase, then the Refill_Phase.
- **Playback_Clock**: the elapsed time of a Playback in milliseconds, counting only time while the document is visible.
- **Playback_Function**: the pure function in `src/demo/` from the engine configuration and a Playback_Clock reading to the Demo_Signal and the phase (`drain`, `hold`, `refill` or `done`).
- **Drain_Duration**: `100 / (passiveDrainPerMinute × demoMultiplier)` minutes in milliseconds: 25 000 ms with DEFAULT_CONFIG.
- **Hold_Duration**: 8000 ms.
- **Refill_Duration**: `100 / (awayRefillPerMinute × demoMultiplier)` minutes in milliseconds: 100 000 ms with DEFAULT_CONFIG.
- **Playback_Duration**: Drain_Duration + Hold_Duration + Refill_Duration: 133 000 ms with DEFAULT_CONFIG.
- **Drain_Phase**: Playback_Clock readings from 0 to below Drain_Duration.
- **Hold_Phase**: Playback_Clock readings from Drain_Duration to below Drain_Duration + Hold_Duration.
- **Refill_Phase**: Playback_Clock readings from Drain_Duration + Hold_Duration to below Playback_Duration.
- **Playback_Status**: the one line of text that says what the Playback is doing.
- **Device**: the TV_Set or the Phone_Handset.
- **TV_Set**: the old television drawn in CSS: cabinet, curved screen and knobs, holding the TV_Screen.
- **TV_Screen**: the element inside the TV_Set that holds the Broadcast_Video and is the TV_Renderer's Mount_Point.
- **Phone_Handset**: the old mobile phone drawn in CSS: body, small screen and keypad, holding the Sample_Feed.
- **Broadcast**: the looping late-night local-channel scene drawn in code: night sky, moon, drifting clouds, a small ghost crossing the screen and a lower-third caption.
- **Broadcast_Canvas**: the canvas the Broadcast is drawn on.
- **Broadcast_Video**: the muted `video` element showing `Broadcast_Canvas.captureStream()`, the TV_Renderer's Picture_Source when the capture works.
- **Scene_Model**: the pure function in `src/demo/` from a time in milliseconds to the positions, sizes and colours of every element of the Broadcast.
- **Broadcast_Loop**: the period of the Scene_Model, in milliseconds.
- **Sample_Feed**: the scrolling element inside the Phone_Handset holding the Sample_Posts; the Phone_Renderer's Feed_Region.
- **Sample_Post**: one invented post: an account name, a handle, an Avatar, a short text and, for some posts, a Feed_Photo.
- **Avatar**: a geometric picture generated in code from the account handle.
- **Feed_Photo**: an image generated in code and shown as an `img` element in a Sample_Post.
- **Effects_Model**: one Device's `EffectsModel` from `src/content/shared/effects-model.ts`.
- **Calm_Switch**: the page's switch labelled "Calm effects".
- **Sound_Switch**: the page's switch labelled "Sound".
- **Calm_Flag**: `calmFlag(prefers-reduced-motion: reduce matches, Calm_Switch checked)`.
- **Stage_Announcer**: the visually hidden polite live region that holds the Stage_Name.
- **How_It_Works**: the page section that states the four drain and refill rules.
- **Rule_Texts**: the four sentences of How_It_Works, built from DEFAULT_CONFIG.
- **REPO_URL**: the one constant in `src/demo/links.ts` holding the source repository's address, or the empty string while there is none.
- **TRY_IT_URL**: the popup's constant in `src/popup/try-it.ts` holding the Try_It_Page's address (popup spec).
- **Source_Link**: the link on the Try_It_Page to REPO_URL.
- **Install_Steps**: the numbered steps on the Try_It_Page for installing the extension from source.
- **Page_Palette**: the list of every colour the Try_It_Page, the Broadcast, the Avatars and the Feed_Photos define, in one module in `src/demo/`.
- **Relative_Luminance**: the WCAG 2 relative luminance of a colour, from 0 (black) to 1 (white).
- **Saturated_Red**: a colour whose hue is from 330° to 30° and whose HSL saturation is above 0.6 (as in the reception-effects spec).
- **Pure_Demo_Modules**: the Options_Parser, the Options_Formatter, the Playback_Function, the Page_Model, the Rule_Texts, the Scene_Model, the Sample_Post data, the Avatar and Feed_Photo generators' geometry, and the Page_Palette.

## Requirements

### Requirement 1: Building and serving the page

**User Story:** As the operator, I want one command to build the try-it page and one to serve it, so that the page I check locally is the page that gets deployed.

#### Acceptance Criteria

1. THE `package.json` SHALL define the script `build:demo` as the Demo_Build and the script `demo` as the Demo_Server.
2. WHEN the Demo_Build runs, THE Demo_Build SHALL build `src/demo/index.html` and everything it imports into `dist-demo/` with Vite's JavaScript API and `configFile: false`, emptying `dist-demo/` first.
3. WHEN the Demo_Build finishes, THE Demo_Build SHALL run the Demo_Check on `dist-demo/` and SHALL exit with a non-zero code on any build error or Demo_Check problem.
4. WHEN the Demo_Server runs, THE Demo_Server SHALL run the Demo_Build and then serve `dist-demo/` at `http://127.0.0.1:4174/` until stopped.
5. THE Demo_Build SHALL leave `dist/`, `.fixture/` and the Build's output unchanged, and the Build SHALL leave `dist-demo/` unchanged.
6. THE `.gitignore` SHALL list `dist-demo/`.
7. THE Demo_Build SHALL write every asset reference in `dist-demo/index.html` and in the built stylesheets as a relative path, so that the Try_It_Page works when served from any sub-path.
8. THE Try_It_Page SHALL declare its page icon with a relative link to an icon file inside `dist-demo/`.

### Requirement 2: Local only

**User Story:** As a visitor, I want the page to run entirely in my browser, so that trying it sends nothing about me anywhere.

#### Acceptance Criteria

1. WHEN the Try_It_Page has loaded its own HTML, script, stylesheet and icon from its own folder, THE Try_It_Page SHALL make no further network request.
2. THE Try_It_Page SHALL set a Content-Security-Policy meta tag with at least `default-src 'self'`, `script-src 'self'`, `connect-src 'none'`, `font-src 'none'`, `object-src 'none'`, `base-uri 'none'` and `form-action 'none'`.
3. THE Try_It_Page SHALL use no cookie, no `localStorage`, no `sessionStorage`, no IndexedDB and no service worker.
4. THE Try_It_Page SHALL load no font file, no web font and no remote image, script, stylesheet or media.
5. THE Try_It_Page SHALL contain no inline script and no `eval`, `new Function` or string-argument timer.
6. THE Demo_Check SHALL report a problem when any built script contains a pattern from the Dist_Check's forbidden-code list (`eval(`, `new Function`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`), a reference to the `chrome` global's `runtime`, `storage`, `alarms` or `tabs`, or a `localStorage`, `sessionStorage` or `indexedDB` reference.
7. THE Demo_Check SHALL report a problem when `dist-demo/` holds a font file (`.woff`, `.woff2`, `.ttf`, `.otf`), when `index.html` has an inline script or no Content-Security-Policy meta tag, or when any built file contains an `http:` or `https:` URL other than REPO_URL, addresses that start with REPO_URL, and XML namespace URIs under `http://www.w3.org/`.
8. THE Demo_Check SHALL use only Node built-ins, SHALL never throw, and SHALL return its problems as a list of strings so tests can run it against sample folders.

### Requirement 3: Layout and first impression

**User Story:** As a visitor opening the link, I want to understand the product within ten seconds, so that I know what I am looking at before I touch anything.

#### Acceptance Criteria

1. THE Try_It_Page SHALL show, from top to bottom: the headline, the explanation sentence, the Devices for the Display_Mode, the Signal_Panel, the Calm_Switch and the Sound_Switch, How_It_Works, and the Install_Steps with the Source_Link.
2. THE Try_It_Page SHALL show the headline "Bad Reception" drawn with the Bitmap_Font at a whole-number scale, with the same text in a visually hidden `h1`, and the drawn headline hidden from assistive technology.
3. THE Try_It_Page SHALL show the explanation sentence "A Chrome extension that makes YouTube fade like an old TV and social feeds fade like an old phone the longer you watch. At zero the site is off the air and blocked until signal returns." directly below the headline.
4. WHILE the viewport is at least 1280 × 720 CSS pixels and the Display_Mode is `both`, THE Try_It_Page SHALL show the headline, the explanation sentence, the whole TV_Screen, the whole screen of the Phone_Handset and the Signal_Panel without scrolling.
5. WHEN the Try_It_Page opens with no `signal` option, THE Try_It_Page SHALL set the Demo_Signal to the Opening_Signal.
6. THE TV_Set and the Phone_Handset SHALL be drawn with HTML elements and CSS only, with no image file.
7. THE Try_It_Page SHALL show the Stage_Name next to the Signal_Slider in text at least 1.5 times the body text size.

### Requirement 4: How it works

**User Story:** As a visitor, I want the rules in four short lines, so that I understand what drains and what refills the signal.

#### Acceptance Criteria

1. THE How_It_Works section SHALL show the four Rule_Texts in this order: passive viewing drain, intentional viewing drain, refill while away, and the focus session bonus.
2. THE Rule_Texts SHALL be built by a pure function from an engine configuration, and THE Try_It_Page SHALL build them from DEFAULT_CONFIG.
3. FOR ALL valid engine configurations, the Rule_Texts SHALL contain `passiveDrainPerMinute`, `intentionalDrainPerMinute`, `awayRefillPerMinute`, `focusSessionMinutes` and `focusBonus` written in base-10 digits without trailing zeros, each in its own rule.
4. THE passive Rule_Text SHALL name feeds, YouTube Shorts, autoplay and the YouTube home feed; THE intentional Rule_Text SHALL name a video reached from search, a direct link or a subscription; THE away Rule_Text SHALL say the signal refills while no tracked site is in the active tab; THE focus Rule_Text SHALL say the bonus is given once on completing the session and not for an abandoned session.
5. THE How_It_Works section SHALL state that the signal is one value from 0 to 100 shared by all tracked sites, that at zero the site is off the air and blocked until signal returns (the Try_It_Page only shows the effect and blocks nothing on its own page), and that the page and the extension send nothing anywhere.
6. THE Try_It_Page SHALL state next to the Decay_Button that "Watch it decay" runs in demo mode, with time running `demoMultiplier` times faster, with `demoMultiplier` from DEFAULT_CONFIG.

### Requirement 5: Source link and install steps

**User Story:** As a visitor who likes what they see, I want the source and the install steps on the same page, so that I can install the extension without searching.

#### Acceptance Criteria

1. THE REPO_URL constant SHALL be either the empty string or `https://github.com/<owner>/<repo>`, with no trailing slash, query or fragment.
2. THE TRY_IT_URL constant SHALL be the empty string exactly when REPO_URL is the empty string, and otherwise SHALL be `https://<owner in lower case>.github.io/<repo>/` for the owner and repository of REPO_URL.
3. WHERE REPO_URL is not empty, THE Try_It_Page SHALL show the Source_Link with the text "Source code on GitHub" and `href` REPO_URL, with `rel="noopener noreferrer"`.
4. WHERE REPO_URL is empty, THE Try_It_Page SHALL show no Source_Link.
5. IF REPO_URL is empty when the Demo_Build runs, THEN THE Demo_Check SHALL report a problem, so that no page without its Source_Link is deployed.
6. THE Install_Steps SHALL say, as numbered steps: get the source from the repository; run `npm install` and then `npm run build`; open `chrome://extensions` in Chrome, turn on Developer mode, choose Load unpacked and pick the `dist` folder.
7. THE Try_It_Page SHALL write `chrome://extensions` as text and SHALL link to no `chrome:` address.
8. THE Try_It_Page SHALL take the repository address only from REPO_URL, with no other copy of the address in `src/demo/`.

### Requirement 6: Page options from the URL

**User Story:** As the operator, I want to open the page in a fixed state from its URL, so that I can take a screenshot of every stage in each mode.

#### Acceptance Criteria

1. THE Options_Parser SHALL take any string as the Query_String and SHALL return Page_Options, never throwing.
2. WHEN the Query_String holds a `signal` value that matches the Signal_Grammar, THE Options_Parser SHALL set `signal` to that number clamped to 0 to 100 and then rounded to the nearest whole number, with halves rounded up.
3. IF the Query_String holds no `signal` value or a `signal` value that does not match the Signal_Grammar, THEN THE Options_Parser SHALL set `signal` to `null`.
4. FOR ALL strings, the Page_Options `signal` SHALL be `null` or a whole number from 0 to 100.
5. THE Options_Parser SHALL set `calm` to true exactly when the first `calm` value is `1`, and to false otherwise.
6. THE Options_Parser SHALL set `mode` to `tv` when the first `mode` value is `tv`, to `phone` when the first `mode` value is `phone`, and to `both` otherwise.
7. THE Options_Parser SHALL read the first occurrence of each option name, SHALL treat names and values case-sensitively after URL percent-decoding, SHALL accept the Query_String with or without a leading `?`, and SHALL ignore unknown names.
8. THE Options_Formatter SHALL take Page_Options and return a Query_String that starts with `?`, holds `signal` only when it is not `null`, `calm=1` only when `calm` is true, and `mode` only when it is not `both`, or the empty string when it holds none.
9. FOR ALL Page_Options, parsing the result of the Options_Formatter SHALL give Page_Options equal to the input (round-trip property).
10. FOR ALL strings s, formatting then parsing the result of parsing s SHALL give the same Page_Options as parsing s.
11. WHEN the Try_It_Page opens, THE Try_It_Page SHALL parse `location.search` with the Options_Parser once, before the first frame of either renderer, and SHALL set the Demo_Signal to `signal` (or the Opening_Signal when it is `null`), the Calm_Switch to `calm` and the Display_Mode to `mode`.
12. WHEN the Try_It_Page opens with a `signal` option, THE Try_It_Page SHALL draw the first frame of each renderer at the Live_Reading for that signal and SHALL start no Playback.
13. THE Try_It_Page SHALL leave the page URL unchanged.

### Requirement 7: One signal, shown the same everywhere

**User Story:** As a visitor, I want the slider, the stage name and both screens to always tell the same story, so that I trust what the page shows.

#### Acceptance Criteria

1. THE Signal_Slider SHALL be a range input from 0 to 100 in steps of 1 with the visible label "Signal".
2. WHEN the Signal_Slider fires `input`, THE Try_It_Page SHALL set the Demo_Signal to the slider value and stop any running Playback.
3. FOR ALL page states, THE Page_Model SHALL give a slider value equal to the Shown_Signal, a Stage_Name equal to the name of `stageForSignal(Shown_Signal)`, and a Live_Reading equal to `readingForSignal(Shown_Signal)`.
4. FOR ALL page states, the Page_Model's Live_Reading `stage` SHALL equal the stage whose name is the Page_Model's Stage_Name.
5. FOR ALL Demo_Signals, `stageForSignal(Shown_Signal)` SHALL equal `stageForSignal(Demo_Signal)`.
6. THE Try_It_Page SHALL pass the same Live_Reading from the Page_Model to the `modelFrame` of the TV's Effects_Model and of the phone's Effects_Model at every animation frame.
7. THE Signal_Slider SHALL have `aria-valuetext` "Signal N of 100, <Stage_Name>", with N the Shown_Signal.
8. WHEN the Page_Model's slider value, Stage_Name or Live_Reading changes, THE Try_It_Page SHALL write the new value to the Signal_Slider, the Stage_Name and both Effects_Models' input within one animation frame.
9. THE Page_Model SHALL compute its result from its arguments only, SHALL keep no state between calls, and SHALL never throw for any number as the Demo_Signal, including NaN and infinities, which it SHALL sanitise with the engine's signal rules.

### Requirement 8: Decay playback

**User Story:** As a visitor with no time, I want one button that plays the whole decay and refill, so that I see every stage without dragging anything.

#### Acceptance Criteria

1. THE Playback_Function SHALL take an engine configuration and a Playback_Clock reading and SHALL return the Demo_Signal and the phase, computing the signal with `advanceSignal` with demo mode on: from 100 in context `passive` for the Playback_Clock reading during the Drain_Phase, 0 during the Hold_Phase, and from 0 in context `away` for the time since the Refill_Phase began during the Refill_Phase.
2. WHILE the Playback_Clock is at or after Playback_Duration, THE Playback_Function SHALL return the phase `done` and signal 100.
3. FOR ALL valid engine configurations and all Playback_Clock readings, including negative, NaN and infinite readings, THE Playback_Function SHALL return a finite signal from 0 to 100 and never throw, counting a negative or NaN reading as 0.
4. FOR ALL valid engine configurations and Playback_Clock readings t1 ≤ t2 within the Drain_Phase, the signal at t2 SHALL be less than or equal to the signal at t1.
5. FOR ALL valid engine configurations and Playback_Clock readings t1 ≤ t2 within the Refill_Phase, the signal at t2 SHALL be greater than or equal to the signal at t1.
6. FOR ALL valid engine configurations, the signal SHALL be 100 at Playback_Clock 0, 0 at every reading in the Hold_Phase, and 100 at Playback_Duration.
7. WHERE the engine configuration is DEFAULT_CONFIG, THE Playback_Function SHALL use a Drain_Duration of 25 000 ms and a Playback_Duration of 133 000 ms, and SHALL return signal 0 at Playback_Clock 25 000 ms.
8. FOR ALL valid engine configurations, the phase SHALL move only forwards (`drain`, `hold`, `refill`, `done`) as the Playback_Clock rises, and SHALL be `done` for every reading at or after Playback_Duration.
9. THE Playback_Function SHALL be pure and SHALL use no DOM, timer, clock or random number source.
10. WHILE a Playback runs, THE Try_It_Page SHALL set the Demo_Signal at each animation frame to the Playback_Function's signal for the current Playback_Clock.
11. THE Playback_Clock SHALL advance only while the document is visible, so that a Playback paused in a hidden tab carries on from the same point when the tab is shown again.
12. WHEN the Playback_Function returns `done`, THE Try_It_Page SHALL end the Playback with the Demo_Signal at 100.

### Requirement 9: Decay button and playback status

**User Story:** As a visitor, I want to start and stop the decay with one button and read what is happening, so that the page never runs away from me.

#### Acceptance Criteria

1. WHILE no Playback runs, THE Decay_Button SHALL read "Watch it decay"; WHILE a Playback runs, THE Decay_Button SHALL read "Stop".
2. WHEN the Decay_Button is activated while no Playback runs, THE Try_It_Page SHALL set the Demo_Signal to 100 and start a Playback with the Playback_Clock at 0.
3. WHEN the Decay_Button is activated while a Playback runs, THE Try_It_Page SHALL stop the Playback and keep the current Demo_Signal.
4. THE Decay_Button SHALL be one button element whose label and action change in place, so that keyboard focus stays on the Decay_Button when the Playback starts or ends.
5. WHILE the Playback is in the Drain_Phase, THE Page_Model SHALL set the Playback_Status to "Draining as if you were scrolling a feed."
6. WHILE the Playback is in the Hold_Phase, THE Page_Model SHALL set the Playback_Status to "No signal left."
7. WHILE the Playback is in the Refill_Phase, THE Page_Model SHALL set the Playback_Status to "Refilling as if you had closed the feed."
8. WHILE no Playback runs, THE Page_Model SHALL set the Playback_Status to "Drag the signal, or watch it decay."
9. WHEN the Calm_Switch, the Sound_Switch, the Antenna_Control or the Raise_Phone_Control is used, THE Try_It_Page SHALL leave the Playback running or stopped as it was.

### Requirement 10: The Broadcast

**User Story:** As a visitor, I want the TV to show a colourful moving picture that is clearly our own, so that the degradation is obvious and nothing copyrighted is shown.

#### Acceptance Criteria

1. THE Try_It_Page SHALL draw the Broadcast on the Broadcast_Canvas in code with Canvas 2D: a night sky, a moon, at least two clouds drifting across, a small ghost crossing the screen, and a lower-third caption.
2. THE Scene_Model SHALL be a pure function of a time in milliseconds, SHALL use no DOM, timer, clock or random number source, and SHALL never throw for any number.
3. FOR ALL times t, the Scene_Model at t SHALL equal the Scene_Model at t + Broadcast_Loop, so that the Broadcast loops with no jump.
4. THE ghost SHALL cross the whole width of the Broadcast at least once in every Broadcast_Loop, and THE Broadcast_Loop SHALL be from 10 000 ms to 60 000 ms.
5. THE lower-third caption SHALL show an invented channel name and programme title drawn with the Bitmap_Font, and every character of the caption SHALL have a glyph in `GLYPHS`.
6. THE Broadcast SHALL use at least four colours from the Page_Palette whose hues differ from each other by at least 30°, so that the TV's colour bleed and colour wash are visible.
7. FOR ALL times t and every element of the Scene_Model, the element's Relative_Luminance SHALL change by at most 0.1 between t and t + 333 ms, so that the Broadcast itself never flashes.
8. THE Broadcast_Canvas SHALL be at most 640 pixels wide, with a 4:3 aspect ratio.
9. WHILE the Calm_Flag is true, THE Try_It_Page SHALL draw the Broadcast as one still frame from a fixed time in the Scene_Model in which the ghost is fully inside the picture.
10. WHILE the Calm_Flag is false and the document is visible, THE Try_It_Page SHALL redraw the Broadcast_Canvas at most 30 times per second, through `requestAnimationFrame`.
11. WHEN the Broadcast_Canvas can be captured and the Broadcast_Video plays, THE Try_It_Page SHALL give the TV_Renderer the Broadcast_Video, muted while the Sound_Switch is off, with volume 0.5, as its Picture_Source.
12. IF `captureStream` is missing or throws, or the Broadcast_Video does not start playing within 2000 ms, THEN THE Try_It_Page SHALL give the TV_Renderer the Broadcast_Canvas as its Picture_Source.

### Requirement 11: The Sample_Feed

**User Story:** As a visitor, I want the phone to show a believable feed of made-up posts, so that I can see what phone mode does to a social site.

#### Acceptance Criteria

1. THE Sample_Feed SHALL hold from 8 to 10 Sample_Posts, of which at least 3 hold a Feed_Photo.
2. THE Sample_Posts SHALL use invented account names and handles that are not the names, handles or marks of any real person, brand, broadcaster, phone maker or network, and short texts of at most 140 characters.
3. THE Try_It_Page SHALL generate every Avatar in code from the account handle as a geometric picture, so that the same handle always gives the same Avatar.
4. THE Try_It_Page SHALL generate every Feed_Photo in code on a canvas and show it as an `img` element of at least 64 × 64 CSS pixels with a `data:` or `blob:` address, so that the Phone_Renderer's image reveal applies to it.
5. THE Sample_Feed SHALL be a scrolling element inside the Phone_Handset's screen whose content is taller than its box, so that the visitor scrolls it by pointer, touch or keyboard.
6. THE Sample_Feed SHALL be reachable with the Tab key and SHALL have the accessible name "Sample feed", and each Sample_Post SHALL be an `article` element holding its text as page text.
7. THE Try_It_Page SHALL give each Feed_Photo and Avatar an `alt` text that describes the picture, or an empty `alt` when the picture is decorative.
8. THE Sample_Feed SHALL scroll only when the visitor scrolls it.

### Requirement 12: The real engine and renderers

**User Story:** As the author, I want the page to run the same code as the extension, so that what visitors see is what users get.

#### Acceptance Criteria

1. THE Try_It_Page SHALL mount the TV_Renderer with `mountTvRenderer` from `src/content/tv/renderer.ts`, with the TV_Screen as Mount_Point, the Picture_Source of Requirement 10.11 or 10.12, the Shadow_Host placed after the Picture_Source, and `browserRenderEnv(window)` as its environment.
2. THE Try_It_Page SHALL mount the Phone_Renderer with `mountPhoneRenderer` from `src/content/phone/renderer.ts`, with the Sample_Feed as the Feed_Region, the Sample_Feed's Feed_Photos as its images, and `browserRenderEnv(window)` as its environment.
3. WHEN the Try_It_Page opens, THE Try_It_Page SHALL start one Effects_Model per mounted Device with `startModel()` and choose one Seed per mounted Device from `crypto.getRandomValues`.
4. THE `frame` function the Try_It_Page gives each renderer SHALL return the reading, `showControl` and `idle` of `modelFrame` on that Device's Effects_Model and the Page_Model's Live_Reading, together with the Calm_Flag and the mute setting.
5. THE Try_It_Page SHALL take stages only from `stageForSignal` and `STAGE_THRESHOLDS`, readings only from `readingForSignal`, and signal changes only from `advanceSignal`, and SHALL define in `src/demo/` no stage threshold, Look_Function, Schedule, slew function or antenna rule of its own.
6. WHILE the Display_Mode is `tv`, THE Try_It_Page SHALL mount no Phone_Handset and no Phone_Renderer; WHILE the Display_Mode is `phone`, THE Try_It_Page SHALL mount no TV_Set and no TV_Renderer.
7. WHEN the Page_Model's Live_Reading changes, THE Try_It_Page SHALL call `wake` on each mounted renderer's handle.
8. THE Try_It_Page SHALL leave every renderer's own rules in force, including that at stage 0 with no Burst or Ease_Back the renderer draws nothing over the clean Broadcast or Sample_Feed.

### Requirement 13: Antenna and raise-phone on the page

**User Story:** As a visitor, I want to fiddle with the antenna and raise the phone exactly as in the extension, so that I can feel the ritual and its shrinking returns.

#### Acceptance Criteria

1. WHEN the TV_Renderer reports a use of the Antenna_Control, THE Try_It_Page SHALL apply `modelUse` to the TV's Effects_Model with the use's time.
2. WHEN the Phone_Renderer reports a use of the Raise_Phone_Control, THE Try_It_Page SHALL apply `modelUse` to the phone's Effects_Model with the use's time.
3. THE Try_It_Page SHALL leave the Demo_Signal, the Playback and the other Device's Effects_Model unchanged on any use of the Antenna_Control or the Raise_Phone_Control.
4. WHEN the Try_It_Page opens, THE first counted use of each Device's control SHALL give a Burst of FIRST_BURST_MS, and each later counted use in the same page load SHALL give a strictly shorter Burst, by the Effects_Model's rules.
5. THE TV_Set and the Phone_Handset SHALL draw no antenna, reception bars or raise control of their own, so that the renderers' Antenna_Control and Reception_Indicator are the only ones on each Device.

### Requirement 14: Calm effects and reduced motion

**User Story:** As a visitor sensitive to motion, I want the page calm from the first frame, so that I can try it without any flicker or movement.

#### Acceptance Criteria

1. THE Try_It_Page SHALL compute the Calm_Flag from the `prefers-reduced-motion: reduce` match and the Calm_Switch before the first frame of either renderer and before the first drawing of the Broadcast.
2. WHEN the `prefers-reduced-motion` match or the Calm_Switch changes, THE Try_It_Page SHALL pass the new Calm_Flag to both renderers and to the Broadcast within one animation frame.
3. THE Calm_Switch SHALL be a checkbox with the role `switch`, labelled "Calm effects", with the description "Still effects with no motion or flicker."
4. WHILE `prefers-reduced-motion: reduce` matches, THE Try_It_Page SHALL show the text "Your device asks for reduced motion, so the effects stay calm." under the Calm_Switch.
5. WHILE the Calm_Flag is true, THE Try_It_Page's own elements SHALL run no CSS transition, CSS animation or smooth scrolling.
6. WHILE the Calm_Flag is true, THE Try_It_Page SHALL move nothing on the page except in direct response to the visitor's input or the Playback's change of the Signal_Slider and the Stage_Name.

### Requirement 15: Sound

**User Story:** As a visitor, I want the hiss only when I ask for it, so that opening the page never makes noise.

#### Acceptance Criteria

1. THE Sound_Switch SHALL be a checkbox with the role `switch`, labelled "Sound", with the description "A faint hiss from the TV when the picture is bad.", and SHALL be off each time the page opens.
2. WHILE the Sound_Switch is off, THE Try_It_Page SHALL give the TV_Renderer the mute setting true and SHALL keep the Broadcast_Video muted, so that no sound plays.
3. WHEN the Sound_Switch is turned on by a trusted click or key press, THE Try_It_Page SHALL unmute the Broadcast_Video and give the TV_Renderer the mute setting false within one animation frame.
4. WHEN the Sound_Switch is turned off, THE Try_It_Page SHALL give the TV_Renderer the mute setting true and mute the Broadcast_Video within one animation frame.
5. WHILE the Sound_Switch is on, the Hiss gain SHALL be `hissGain` of the TV_Look `hissLevel` and the Broadcast_Video's volume 0.5, so that the Hiss is at most 0.15 of full scale.
6. WHILE the Picture_Source is the Broadcast_Canvas, THE Try_It_Page SHALL disable the Sound_Switch and show the text "Sound needs a browser that can stream a canvas."
7. WHILE the Display_Mode is `phone`, THE Try_It_Page SHALL hide the Sound_Switch.
8. THE Try_It_Page SHALL play no sound other than the TV_Renderer's Hiss.

### Requirement 16: Keyboard and screen readers

**User Story:** As a keyboard or screen-reader user, I want to reach and understand every control, so that I can try the page without a mouse.

#### Acceptance Criteria

1. THE Try_It_Page SHALL put the Signal_Slider, the Decay_Button, the Calm_Switch, the Sound_Switch, the Sample_Feed, the Antenna_Control and the Raise_Phone_Control while shown, the Source_Link and every other link in the tab order, in an order that follows the visual layout.
2. WHILE any of the Try_It_Page's own controls has keyboard focus, THE Try_It_Page SHALL draw a visible focus outline with a contrast ratio of at least 3:1 against its background.
3. THE Try_It_Page SHALL give the TV_Set the accessible name "Television showing a late-night broadcast" through an element with the role `img` that sits inside the TV_Screen, covers the TV_Screen and contains no interactive control, SHALL hide the Broadcast_Video and the Broadcast_Canvas from assistive technology, and SHALL keep the Antenna_Control and the Raise_Phone_Control exposed to assistive technology with their accessible names and reachable with the Tab key.
4. WHEN the Stage_Name changes, THE Stage_Announcer SHALL hold "Stage: <Stage_Name>", changing at most once in any 1000 ms and always ending on the current Stage_Name.
5. THE Try_It_Page SHALL call `focus()` on no element, so that keyboard focus moves only when the visitor moves it.
6. THE Try_It_Page SHALL use landmark elements: one `header`, one `main` and one `footer`, and each section heading SHALL be a heading element.
7. FOR ALL text colour and background colour pairs the Page_Palette uses for page text, the contrast ratio computed with `relativeLuminance` SHALL be at least 4.5:1.
8. THE Try_It_Page SHALL give its own controls a hit area of at least 44 × 44 CSS pixels.
9. IF scripts do not run, THEN THE Try_It_Page SHALL show the headline, the explanation sentence, How_It_Works and the Install_Steps, with a line saying that the demonstration needs JavaScript.

### Requirement 17: From phone to desktop

**User Story:** As a visitor on a phone or a laptop, I want the page to fit my screen, so that I can try it anywhere.

#### Acceptance Criteria

1. FOR ALL viewport widths from 360 to 2560 CSS pixels, THE Try_It_Page SHALL fit its content to the viewport width with no horizontal scrolling of the page.
2. WHILE the viewport is at least 720 CSS pixels wide and the Display_Mode is `both`, THE Try_It_Page SHALL show the TV_Set and the Phone_Handset side by side.
3. WHILE the viewport is less than 720 CSS pixels wide, THE Try_It_Page SHALL stack the Devices with the TV_Set first and SHALL keep the Signal_Panel fixed at the bottom of the viewport.
4. WHILE the Signal_Panel is fixed at the bottom of the viewport, THE Try_It_Page SHALL leave space below the page content equal to the Signal_Panel's height, so that the Signal_Panel covers no content at the end of the page.
5. WHILE the viewport is 360 CSS pixels wide, THE TV_Screen SHALL be at least 300 CSS pixels wide and the Phone_Handset's screen at least 200 CSS pixels wide.
6. WHEN the viewport changes size, THE Try_It_Page SHALL keep the TV_Screen at a 4:3 aspect ratio and the renderers fitted to their Devices within one animation frame.
7. THE Try_It_Page SHALL work at browser zoom levels from 100% to 200% with no content cut off.

### Requirement 18: Safe to look at, original to look at

**User Story:** As any visitor, I want the page to follow the same safety and artwork rules as the extension, so that the demonstration is as safe and as original as the product.

#### Acceptance Criteria

1. THE Try_It_Page SHALL leave the renderers' flash, noise, roll and colour limits from the reception-effects spec in force, with no change to their inputs other than those named in Requirement 12.
2. THE Try_It_Page's own elements and the Broadcast SHALL change no area larger than 10% of the viewport between dark and light more than 3 times in any 1000 ms.
3. THE Page_Palette SHALL hold every colour the Try_It_Page, the TV_Set, the Phone_Handset, the Broadcast, the Avatars and the Feed_Photos define, and FOR ALL colours in the Page_Palette, `isSaturatedRed` SHALL be false.
4. THE Try_It_Page SHALL show no real broadcaster, channel, phone maker, network, social network or video site name, logo or mark, other than the plain words "YouTube", "Chrome", "GitHub", "x.com" and "instagram.com" in page text that describes the product.
5. THE Try_It_Page SHALL use only artwork and lettering drawn in code for this project, or the extension's own icon.
6. THE Try_It_Page SHALL show inside the TV_Screen and the Phone_Handset's screen only the Broadcast, the Sample_Feed and what the renderers draw, with no page text, number, countdown or banner laid over them.

### Requirement 19: Smooth and idle when hidden

**User Story:** As a visitor, I want the page to run smoothly and stop working when I look away, so that it does not drain my battery.

#### Acceptance Criteria

1. THE Try_It_Page SHALL draw at most once per animation frame for each of the Broadcast, the TV_Renderer and the Phone_Renderer, through `requestAnimationFrame`.
2. WHILE the document is hidden, THE Try_It_Page SHALL request no animation frame, draw nothing, advance no Playback_Clock and run no timer.
3. WHEN the document becomes visible, THE Try_It_Page SHALL resume drawing and any running Playback within one animation frame.
4. WHILE the Display_Mode is `both` and the Shown_Signal is 10 (stage 4), on a 1280 × 800 window in Chrome 120 or later, THE Try_It_Page SHALL keep an average of at least 55 frames per second over 10 seconds, measured with the Chrome performance panel.
5. THE Try_It_Page SHALL add no runtime dependency; any added package SHALL be a dev dependency.
6. THE built script and stylesheet of the Try_It_Page together SHALL be at most 400 KB before compression.

### Requirement 20: Failing quietly

**User Story:** As a visitor in an unusual browser, I want the page to keep working when a feature is missing, so that I still see something sensible.

#### Acceptance Criteria

1. IF a renderer destroys itself after an error, THEN THE Try_It_Page SHALL keep showing that Device's clean Broadcast or Sample_Feed and SHALL show the text "The effect stopped in this browser. Reload to try again." under that Device.
2. IF a renderer fails, THEN THE Try_It_Page SHALL keep the other Device, the Signal_Slider, the Playback and every other control working.
3. IF the Phone_Renderer's Pixel_Filter_Check fails, THEN THE Try_It_Page SHALL leave the Phone_Renderer's Pixel_Fallback in place with no message.
4. THE Try_It_Page SHALL raise no uncaught error and SHALL write no console message in Chrome 120 or later.
5. IF `crypto.getRandomValues` is missing, THEN THE Try_It_Page SHALL use a fixed Seed for each Device and carry on.

### Requirement 21: Purity and code rules

**User Story:** As a maintainer, I want the page's logic to run in plain tests and to keep away from extension APIs, so that every rule above can be checked without a browser.

#### Acceptance Criteria

1. THE Pure_Demo_Modules SHALL be importable in a plain Node Vitest environment without a DOM or Chrome.
2. THE lint step SHALL fail if a Pure_Demo_Module uses the globals `chrome`, `window`, `document`, `location`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance` or `Math.random`, or calls `Date.now`.
3. THE lint step SHALL fail if any module in `src/demo/` imports from `src/platform/`, `src/background/`, `src/intent/`, `src/popup/` or the Selector_Module, or uses the `chrome` global.
4. THE Try_It_Page SHALL build every node it adds after load with `createElement` or `createElementNS`, set text only through `textContent`, and use no `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `document.write`.
5. THE modules added by this spec SHALL use kebab-case file names and named exports only, SHALL have no `any` type, and SHALL have a doc comment on every public function that states its invariants.
6. THE Try_It_Page SHALL access the DOM, `location`, `matchMedia`, the clock and `crypto` only in its entry module and its DOM modules, and SHALL pass them to the Pure_Demo_Modules as arguments.

### Requirement 22: Deploying to GitHub Pages

**User Story:** As the operator, I want every push to main to test, build and publish the try-it page, so that the public link always shows the latest working version.

#### Acceptance Criteria

1. THE Pages_Workflow SHALL run on every push to the `main` branch and on manual dispatch.
2. THE Pages_Workflow's build job SHALL check out the repository, set up Node 22, run `npm ci`, `npm test`, `npm run lint` and `npm run build:demo` in that order, and upload `dist-demo/` as the Pages artifact.
3. IF any step of the build job fails, THEN THE Pages_Workflow SHALL deploy nothing.
4. THE Pages_Workflow's deploy job SHALL run after the build job succeeds and SHALL deploy the uploaded artifact to the `github-pages` environment.
5. THE Pages_Workflow SHALL use only actions published by GitHub under `actions/`, each pinned to a major version tag.
6. THE Pages_Workflow SHALL grant `contents: read` to the build job and only `pages: write` and `id-token: write` to the deploy job, and SHALL hold no secret other than the job's own token.
7. THE Pages_Workflow SHALL run at most one deployment at a time, with later runs queued and no running deployment cancelled.
8. THE Pages_Workflow SHALL be the only part of this spec that uses the network, and only on GitHub's runners.
