# Requirements Document

## Introduction

Reception effects are what the user actually sees: YouTube turns into an old analog TV losing its signal, and the social feeds turn into an old mobile phone losing its network. This spec covers, all in `src/content/`:

- The pure Look_Functions that turn a Signal_Reading and the Calm_Flag into plain numbers saying how degraded each stage looks, and the pure Schedules that say what is showing "now and then".
- The Displayed_Reading: the reading the renderers draw, which moves gradually towards the live reading and is replaced by a clear reading during an antenna Burst.
- The TV_Renderer (YouTube player and the YouTube viewport), the Phone_Renderer (social feeds), the antenna ritual, Hiss, the Test_Card and sign-off, the Searching_Panel and No_Service_Panel, and the Bitmap_Font.
- The Selector_Module for YouTube, x.com, twitter.com and instagram.com.
- The body of the `mountEffects` Effects_Hook left empty by the extension-shell spec, for both Content_Scripts.

Visual quality is the first goal of this spec. Each stage must be recognisable at a glance as real failing hardware, and each must look clearly worse than the one before. `effects-style.md` is the visual brief and `accessibility.md` overrides it wherever the two conflict.

Existing behaviour this spec builds on, by name: `mountEffects` and `EffectsHook` (`src/content/shared/mount.ts`); `ReadingSource` with `current()`, `classification()`, `settings()` (`calmEffects`, `muteEffectsSound`) and `subscribe()` (`src/content/shared/reading-source.ts`), which recomputes the reading every 250 ms while the document is visible; `SignalReading` with `signal`, `stage` and `stageProgress` (`src/content/shared/reading.ts`); `Stage`, `STAGE_THRESHOLDS` (80, 60, 40, 20) and `stageForSignal` (`src/content/shared/stages.ts`); `newVisit`, `useAntenna`, `FIRST_BURST_MS` (20000) and `MIN_BURST_MS` (100) (`src/engine/antenna.ts`); `Classification`, `Mode` and the YouTube and social Surfaces (`src/intent/`); `startContentScript` (`src/content/shared/start.ts`).

Out of scope: the popup (it will reuse the Bitmap_Font), the try-it page and `npm run demo` (a later spec will run the same renderers there), any change to the signal engine, intent detection, the Service_Worker or the Stored_State.

Decisions taken where the brief was silent (reviewable):

- **Displayed_Reading and slew.** The renderers never draw the live reading directly. The Displayed_Reading's signal moves towards its target by at most the Slew_Rate, 50 signal points per second, so a demo-mode `set-signal` jump from 100 to 0 takes 2 seconds instead of a hard cut. At the start of a Burst the limit is the Burst_Onset_Rate, 400 points per second, so the picture clears within 250 ms, as fiddling an antenna does.
- **Ease-back shape.** After a Burst, the Antenna_Controller's target signal falls linearly from 100 to the live signal over the Ease_Duration, 2000 ms.
- **Visit.** A Visit starts when the Content_Script starts (a page load). In-page navigation on these single-page sites does not start a new Visit, so reloading is the only way to reset the antenna. An antenna use during a running Burst is ignored and does not count; a use during the Ease_Back counts.
- **Antenna visibility.** The Antenna_Control and the Raise_Phone_Control appear only while the live reading is stage 1 or worse, or while a Burst or Ease_Back is running, so stage 0 stays pixel-identical. Once the bursts have run out (burst 0), the control stays usable and gives no clear picture. Amended by device-frame Decisions ("Our own antenna and raise-phone controls", "Uses at stage 0 are ignored"): through the Effects_Hook the controls are the Device's, drawn at every stage; a use counts only when this rule would show the control, and the renderers' own controls are hidden (`showControl: false`).
- **Raise_Phone_Control is the Reception_Indicator.** In phone mode the bars themselves are the button: activating them raises the phone.
- **Continuity step.** Every Continuous_Quantity is stated as a fraction of its own maximum, and two signals 1 point apart give values at most 0.1 apart (the Continuity_Step). Discrete quantities (bars, Test_Card, No Service) are exempt.
- **Stage distinctness.** Adjacent Stage_Midpoints (90, 70, 50, 30, 10, 0) differ by at least 0.15 of maximum in at least one quantity, in normal and in calm mode.
- **Noise limits.** The Noise_Luminance_Cap is 0.3 (relative luminance, 0 to 1) between the darkest and brightest pixel of a Noise_Frame, and the Noise_Canvas is at most 320 × 180 pixels, scaled up. Noise frames update at most 12 times per second.
- **Fades for full-frame changes.** Every on/off change of a Full_Frame_Element is a fade of at least 250 ms, so no full-frame element switches between light and dark in one frame. Each Full_Frame_Element changes at most 3 times in any 1000 ms window, which is stricter than 3 flashes per second (a flash is two opposing changes).
- **Saturated red.** A colour is Saturated_Red when its hue is from 330° to 30° and its HSL saturation is above 0.6. No colour the Effects define is Saturated_Red; colours taken from the video or the page are not counted.
- **Hiss level.** Hiss gain is at most Hiss_Max (0.3) times the Picture_Source's own volume, starts only in stage 3, and plays in calm mode too, because "Mute effects sound" is the setting for sound. Hiss is generated noise played through its own audio output and never reroutes the video's audio.
- **Which screen on YouTube.** On the `watch` and `shorts` Surfaces, TV mode uses the Player_Screen; if the player is not found it shows nothing and keeps looking. On every other tracked YouTube Surface it uses the Viewport_Screen. Amended by device-frame Requirement 5.1 and 5.2: the Effects_Hook mounts the Viewport_Screen treatment over the whole Device Screen on every YouTube page, and on `watch` and `shorts` keeps the Player_Screen renderer underneath it.
- **The Viewport_Screen and the Feed_Region exclude navigation.** The YouTube Viewport_Screen covers the page viewport minus the YouTube masthead and side guide (found through the Selector_Module, falling back to leaving the top 56 CSS pixels uncovered). Phone mode applies its feed effects to the Feed_Region only; if no Feed_Region is found, phone mode shows the Reception_Indicator and nothing else. Amended by device-frame Requirement 5.1, 5.3 and 5.4: the Effects_Hook fits both treatments to the whole Device Screen, with no gap for the masthead or guide and no navigation left uncovered. The renderer options still support the behaviour described here.
- **Untracked pages.** While the Classification's intent is `untracked`, no effect is shown, even on a tracked host.
- **Figure in the static.** The brief faint figure appears only in TV mode, in the static of stages 4 and 5 (including the sign-off), for at most 250 ms, at most once in any 15 seconds.
- **Calm mode on the phone at stage 4.** The intermittent Searching_Panel is replaced by the static text "Searching for network…" next to the Reception_Indicator, with stronger dimming of the Feed_Region.
- **Pixel filter on, with a run-time guard.** The phone pixelation and LCD palette are SVG filters applied through `backdrop-filter: url(#…)` from inside the shadow root. The operator verified them in Chromium 159 through the browser-check fixture (hard-edged colour blocks at signal 50, LCD-palette blocks at 10, a flat LCD screen with "No Service" at 0). Chrome 120, the minimum version, was not checked. So the pixel filter is on by default in production (`PIXEL_FILTER_ENABLED` true), and a run-time capability check at mount decides whether this browser can use it. If the check fails (for example because `backdrop-filter` does not accept a filter reference in that Chrome version), phone mode uses the Pixel_Fallback: that stage's calm static quantities (blur, desaturation, dimming, grain) stand in for pixelation and the LCD palette.
- **Delayed posts are optional.** The design decides whether the stage 2 delayed posts can be done with overlays only (Requirement 21). If not, the design leaves them out and says so.
- **The sign-off** plays once each time the Displayed_Reading enters stage 5 on a page, then the Test_Card stays until the Displayed_Reading leaves stage 5. In calm mode there is no sign-off animation; the Test_Card fades in over at least 1000 ms.
- **Location of pure modules.** The Look_Functions, Schedules, Antenna_Controller, slew function and Bitmap_Font live in `src/content/` (for example `src/content/shared/`, `src/content/tv/` and `src/content/phone/`) and import no DOM, Chrome API, timer or clock, so the try-it page and Node tests can import them.

## Glossary

- **Effects**: everything this spec adds to `src/content/`: the Look_Functions, Schedules, renderers, controls, Selector_Module and the Effects_Hook body.
- **Effects_Hook**: the function `mountEffects` in `src/content/shared/mount.ts`, called once per Content_Script with the Mode and the Reading_Source. Amended by device-frame Requirement 10.1: `mountEffects` is `createEffectsHook()` with the defaults, and it also mounts the Device.
- **Content_Script**: one of the two content-script bundles from the extension-shell spec: YouTube (Mode `tv`) or social (Mode `phone`).
- **Reading_Source**: the object from the extension-shell spec that provides the live Signal_Reading, the Classification, the effect settings and `subscribe`.
- **Signal_Reading**: `{ signal, stage, stageProgress }` from `src/content/shared/reading.ts`.
- **Live_Reading**: the latest Signal_Reading from the Reading_Source.
- **Clear_Reading**: the Signal_Reading for signal 100: stage 0, `stageProgress` 0.
- **Displayed_Reading**: the Signal_Reading the renderers draw, built from the Live_Reading, the Antenna_Controller and the Slew_Rate.
- **Slew_Rate**: 50 signal points per second.
- **Burst_Onset_Rate**: 400 signal points per second.
- **Stage_Midpoints**: the signals 90, 70, 50, 30, 10 and 0, one per stage 0 to 5.
- **Calm_Flag**: true when `prefers-reduced-motion: reduce` matches or the stored `calmEffects` setting is true; otherwise false.
- **Calm_Mode**: the Effects while the Calm_Flag is true.
- **Look_Function**: a pure function from a Signal_Reading and the Calm_Flag to a Look. There is one for TV mode (TV_Look) and one for phone mode (Phone_Look).
- **Look**: the plain-data record of Look_Quantities a Look_Function returns.
- **Look_Quantity**: one number or flag in a Look.
- **Continuous_Quantity**: a Look_Quantity that is a number from 0 to its stated maximum.
- **Discrete_Quantity**: a Look_Quantity that is an integer count or a flag: the bar count, `testCard` and `noService`.
- **Animated_Quantity**: a Look_Quantity whose effect moves or changes over time: TV `snow`, `ghostStrength`, `rollRate`, `staticShare` and `figureRate`; phone `revealMs`, `postDelayMs` and `searchingShare`.
- **Static_Quantity**: a Look_Quantity whose effect is fixed in time: TV `colourBleed`, `scanlines`, `colourWash`, `vignette`, `blur`, `desaturation`, `dimming` and `grain`; phone `pixelation`, `monochrome`, `blur`, `desaturation`, `dimming` and `grain`; plus the Discrete_Quantities.
- **TV_Look**: the Look for TV mode, holding at least `snow`, `colourBleed`, `ghostOffset`, `ghostStrength`, `scanlines`, `colourWash`, `vignette`, `rollRate`, `staticShare`, `hissLevel`, `figureRate`, `blur`, `desaturation`, `dimming`, `grain` and `testCard`.
- **Phone_Look**: the Look for phone mode, holding at least `bars` (0 to 5), `pixelation`, `monochrome`, `revealMs`, `postDelayMs`, `searchingShare`, `blur`, `desaturation`, `dimming`, `grain` and `noService`.
- **Continuity_Step**: 0.1 of a Continuous_Quantity's maximum per signal point.
- **Schedule**: a pure function that, given a Seed, the parameters from a Look and a time in milliseconds, says whether a Scheduled_Element is showing at that time.
- **Seed**: a 32-bit unsigned integer chosen when the Effects mount on a page.
- **Scheduled_Element**: an effect that happens now and then: the vertical roll, the static covering the picture, the figure in the static, the Searching_Panel and the delayed-post cover.
- **Full_Frame_Element**: an effect element that covers the whole Screen or Feed_Region: the static covering the picture, the roll, the Searching_Panel, the No_Service_Panel, the sign-off and the Test_Card.
- **Fade**: a change of an element's opacity spread evenly over a stated duration.
- **Relative_Luminance**: the WCAG 2 relative luminance of a colour, from 0 (black) to 1 (white).
- **Noise_Frame**: one generated image of snow or static.
- **Noise_Canvas**: the small canvas a Noise_Frame is drawn into before it is scaled up to the Screen.
- **Noise_Luminance_Cap**: 0.3, the largest allowed Relative_Luminance difference between the darkest and brightest pixel of a Noise_Frame.
- **Saturated_Red**: a colour whose hue is from 330° to 30° and whose HSL saturation is above 0.6.
- **Visit**: the time from a Content_Script start until the page unloads.
- **Burst**: the period of Clear_Reading given by one antenna use, of the length `useAntenna` returns.
- **Ease_Duration**: 2000 ms.
- **Ease_Back**: the Ease_Duration after a Burst ends, during which the Antenna_Controller's target signal falls linearly from 100 to the Live_Reading's signal.
- **Antenna_Controller**: the pure model that holds the Visit's `AntennaState` and the current Burst, and gives the target reading at a given time.
- **Antenna_Control**: the rabbit-ears antenna button that TV mode draws at a top corner of the Screen.
- **Raise_Phone_Control**: the button in phone mode that raises the phone; it is the Reception_Indicator.
- **Reception_Indicator**: the hard-edged reception bars phone mode draws at the top of the Feed_Region.
- **Picture_Source**: what a renderer degrades: for the TV_Renderer an `HTMLVideoElement` or an `HTMLCanvasElement`; for the Phone_Renderer a scrolling element (the Feed_Region).
- **Mount_Point**: the host element under which a renderer adds its Shadow_Host.
- **Shadow_Host**: the one element the Effects add to the page for a renderer; all other injected nodes live in its shadow root.
- **TV_Renderer**: the module that draws TV mode on a Mount_Point from a Picture_Source and the Displayed_Reading.
- **Phone_Renderer**: the module that draws phone mode on a Mount_Point over a Feed_Region from the Displayed_Reading.
- **Screen**: the area TV mode degrades: the Player_Screen or the Viewport_Screen. In the device-frame spec, Screen means the area inside the Device's frame.
- **Player_Screen**: the YouTube player element and its video, on the `watch` and `shorts` Surfaces.
- **Viewport_Screen**: the YouTube page viewport minus the masthead and side guide, on every other tracked YouTube Surface. Amended by device-frame Requirement 5.1: as mounted by the Effects_Hook it is the whole Device Screen, on every YouTube page.
- **Player_Controls**: the YouTube player's own control elements (for example the bottom control bar and the top title bar), found through the Selector_Module.
- **Feed_Region**: the main feed column of a social page, found through the Selector_Module.
- **Navigation_Elements**: a host page's primary navigation (YouTube masthead and side guide; the X and Instagram navigation bars), found through the Selector_Module.
- **Selector_Module**: the module in `src/content/` that finds the player, video, Player_Controls, Feed_Region, Navigation_Elements and feed images for each tracked site, with fallbacks.
- **Picture_Canvas**: the canvas on which the TV_Renderer draws the video frames at reduced resolution.
- **Frame_Fallback**: the TV treatment used when video frames cannot be drawn: snow, scanlines and filters drawn by an overlay over the live video.
- **Hiss**: the noise sound TV mode generates in code with Web Audio.
- **Hiss_Max**: 0.3.
- **Sign_Off**: the short closing sequence TV mode plays on entering stage 5.
- **Test_Card**: the still test picture of our own design TV mode shows at stage 5 after the Sign_Off.
- **Searching_Panel**: the panel reading "Searching for network…" that covers the Feed_Region now and then at stage 4: an opaque LCD fill of the whole feed area with a centred, bordered inner panel holding a signal glyph row and the Message.
- **Picture_Box**: the box of the TV picture on the Screen (the Picture_Canvas's box in frame mode, the Screen's box otherwise).
- **Pixel_Filter_Check**: the run-time capability check the Phone_Renderer runs at mount to decide whether the pixelate and LCD SVG filters can be used through `backdrop-filter`.
- **Pixel_Fallback**: the phone treatment used when the Pixel_Filter_Check fails: the calm `blur`, `desaturation`, `dimming` and `grain` of the same reading stand in for pixelation and the LCD palette.
- **No_Service_Panel**: the panel reading "No Service" that covers the Feed_Region at stage 5.
- **Bitmap_Font**: the glyph table defined in code from which all lettering the Effects draw is built.
- **Message**: a fixed string the Effects draw on the page: the Sign_Off text, the Test_Card caption, "Searching for network…" and "No Service".
- **Host_DOM**: every node of the host page that the Effects did not create.

## Requirements

### Requirement 1: Look functions

**User Story:** As an effects author, I want how degraded a stage looks to be plain numbers from a pure function, so that the look can be tested without a browser and drawing code only renders numbers.

#### Acceptance Criteria

1. THE TV_Look Look_Function SHALL take a Signal_Reading and the Calm_Flag and return a TV_Look whose every Continuous_Quantity is a finite number from 0 to its stated maximum.
2. THE Phone_Look Look_Function SHALL take a Signal_Reading and the Calm_Flag and return a Phone_Look whose every Continuous_Quantity is a finite number from 0 to its stated maximum and whose `bars` is an integer from 0 to 5.
3. THE design SHALL state the maximum and the unit of every Continuous_Quantity.
4. THE Look_Functions SHALL compute their result from their arguments only, SHALL keep no state between calls, SHALL never throw for any Signal_Reading whose signal is a finite number from 0 to 100, and SHALL use no DOM, Chrome API, timer, clock or random number source.
5. WHEN the Signal_Reading is stage 0, THE TV_Look Look_Function SHALL return every Continuous_Quantity as 0 and `testCard` as false, in normal and in calm mode.
6. WHEN the Signal_Reading is stage 0, THE Phone_Look Look_Function SHALL return every Continuous_Quantity as 0, `bars` as 5 and `noService` as false, in normal and in calm mode.
7. THE TV_Renderer and the Phone_Renderer SHALL decide how degraded to draw only from the Look of the Displayed_Reading, the Schedules and the Seed, and SHALL read no storage and no wall clock to decide it.
8. THE Look_Functions SHALL derive stages only from `stageForSignal` and `STAGE_THRESHOLDS` in `src/content/shared/stages.ts`.

### Requirement 2: Gradual and monotonic degradation

**User Story:** As a user, I want the picture to get steadily worse as my signal drops, with no sudden jumps, so that it feels like real reception fading.

#### Acceptance Criteria

1. FOR ALL signals a and b with a > b, and both values of the Calm_Flag, every Continuous_Quantity of the Look for b SHALL be greater than or equal to the same quantity of the Look for a (a lower signal never looks better).
2. FOR ALL signals a and b with a > b, and both values of the Calm_Flag, the Phone_Look `bars` for b SHALL be less than or equal to `bars` for a, `testCard` true for a SHALL imply `testCard` true for b, and `noService` true for a SHALL imply `noService` true for b.
3. FOR ALL signals a and b from 0 to 100 and both values of the Calm_Flag, every Continuous_Quantity of the Look for a and the Look for b SHALL differ by at most the Continuity_Step × |a − b| of that quantity's maximum, including across stage boundaries.
4. FOR ALL pairs of adjacent Stage_Midpoints and both values of the Calm_Flag, the Look at the lower midpoint SHALL exceed the Look at the higher midpoint by at least 0.15 of maximum in at least one Continuous_Quantity, or differ in at least one Discrete_Quantity.
5. THE Phone_Look Look_Function SHALL return `bars` 5 for stage 0, 4 for stage 1, 3 for stage 2, 2 for stage 3, 1 for stage 4 and 0 for stage 5.
6. THE TV_Look Look_Function SHALL return `testCard` true exactly for stage 5, and THE Phone_Look Look_Function SHALL return `noService` true exactly for stage 5.

### Requirement 3: TV stages look like failing analog hardware

**User Story:** As a user on YouTube, I want each stage to look like a real TV losing its signal, so that I recognise it at a glance.

#### Acceptance Criteria

1. WHILE the Calm_Flag is false, THE TV_Look Look_Function SHALL return `snow` and `colourBleed` above 0 for every signal below 80, and `ghostStrength`, `ghostOffset`, `rollRate`, `staticShare` and `hissLevel` as 0 for every signal at or above 60.
2. WHILE the Calm_Flag is false, THE TV_Look Look_Function SHALL return `ghostStrength`, `ghostOffset`, `scanlines` and `colourWash` above 0 for every signal below 60, and `rollRate` and `hissLevel` as 0 for every signal at or above 40.
3. WHILE the Calm_Flag is false, THE TV_Look Look_Function SHALL return `rollRate` and `hissLevel` above 0 for every signal below 40, `snow` at signal 30 at least 2.5 times `snow` at signal 50, and `snow` at every signal at or below 30 at least 0.6, so that stage 3 shows clearly heavier snow than stage 2 even in a frame with no roll.
4. WHILE the Calm_Flag is false, THE TV_Look Look_Function SHALL return `staticShare` as 0 for every signal at or above 25, at least 0.5 for every signal at or below 15, at least 0.8 for every signal at or below 5, and at most 0.95 for every signal above 0, so that at stage 4 the picture is mostly static and breaks through briefly.
5. WHILE the Calm_Flag is false, THE TV_Look Look_Function SHALL return `figureRate` as 0 for every signal at or above 20.
6. WHILE the TV_Look `vignette` is above 0, THE TV_Renderer SHALL draw a curved-glass vignette with rounded corners, phosphor scanlines in proportion to `scanlines`, and whites shifted warm and slightly green in proportion to `colourWash`.
7. THE TV_Renderer SHALL draw snow as fine-grained monochrome noise, with no coloured noise pixels.
8. WHILE `ghostStrength` is above 0, THE TV_Renderer SHALL draw a second copy of the picture offset horizontally by `ghostOffset` at opacity `ghostStrength`.
9. WHEN the roll Schedule starts a roll, THE TV_Renderer SHALL move the picture vertically by one picture height, with a dark blanking bar between the copies, over at least 1000 ms.
10. THE TV_Renderer SHALL draw the ghost copy, the chroma bleed and the tearing bands only inside the Picture_Box, and SHALL leave no strip along any edge of the Picture_Box in which only some of the colour channels are drawn.
11. WHILE the rounded corners are drawn, THE TV_Renderer SHALL show only the corner mask colour outside the rounded corners, with no line of picture or fringe colour along the top, bottom, left or right edge of the Screen.

### Requirement 4: Phone stages look like a failing old mobile phone

**User Story:** As a user on a social feed, I want each stage to look like an old phone losing its network, so that I recognise it at a glance.

#### Acceptance Criteria

1. WHILE the Calm_Flag is false, THE Phone_Look Look_Function SHALL return `revealMs` above 0 for every signal below 80.
2. THE Phone_Look Look_Function SHALL return `pixelation` as 0 for every signal at or above 60 and above 0 for every signal below 60, in normal and in calm mode.
3. THE Phone_Look Look_Function SHALL return `monochrome` as 0 for every signal at or above 40, above 0 for every signal below 40, and at least 0.8 for every signal at or below 30, in normal and in calm mode.
4. WHILE the Calm_Flag is false, THE Phone_Look Look_Function SHALL return `searchingShare` as 0 for every signal at or above 20 and above 0 for every signal below 20.
5. THE Phone_Renderer SHALL draw the Reception_Indicator, all lettering and all panels with hard edges and flat colours, with no gradients and no shadows.
6. WHILE `pixelation` is above 0, THE Phone_Renderer SHALL show the Feed_Region as blocky pixels whose block size in CSS pixels grows with `pixelation`, as the design states.
7. WHILE `monochrome` is above 0 and the Pixel_Filter_Check has passed, THE Phone_Renderer SHALL shift the Feed_Region towards a green-grey LCD palette in proportion to `monochrome`, drawing the LCD layer at opacity `monochrome`.

### Requirement 5: Calm mode

**User Story:** As a user who is sensitive to motion, I want a calm version of every effect, so that I still get the friction without movement or flicker.

#### Acceptance Criteria

1. THE Effects SHALL set the Calm_Flag true exactly while `prefers-reduced-motion: reduce` matches or the Reading_Source's `calmEffects` setting is true, and false at all other times.
2. WHEN the `prefers-reduced-motion` match or the `calmEffects` setting changes, THE Effects SHALL apply the new Calm_Flag within 1000 ms.
3. WHILE the Calm_Flag is true, THE Look_Functions SHALL return every Animated_Quantity as 0 for every Signal_Reading.
4. WHILE the Calm_Flag is true, THE TV_Renderer SHALL draw grain as one fixed texture that does not change between frames.
5. FOR ALL signals a and b in different stages, THE Look_Functions with the Calm_Flag true SHALL give Looks that differ in at least one Static_Quantity.
6. WHILE the Calm_Flag is true and the Displayed_Reading is stage 1 to 4, THE TV_Look Look_Function SHALL return at least one of `blur`, `desaturation`, `dimming` and `grain` above 0.
7. WHILE the Calm_Flag is true and the Displayed_Reading is stage 4, THE Phone_Renderer SHALL show the static text "Searching for network…" next to the Reception_Indicator instead of the Searching_Panel.
8. WHILE the Calm_Flag is true, THE Effects SHALL show no figure in the static, no roll, no antenna wobble and no Sign_Off animation.
9. WHILE the Calm_Flag is true and the Displayed_Reading enters stage 5, THE TV_Renderer SHALL fade the Test_Card in over at least 1000 ms.

### Requirement 6: Schedules for intermittent effects

**User Story:** As a maintainer, I want everything that happens now and then to come from a pure seeded schedule, so that flash limits can be proved by tests.

#### Acceptance Criteria

1. THE Schedule for each Scheduled_Element SHALL be a pure function of a Seed, that element's Look parameters and a time in milliseconds, SHALL return whether the element is showing at that time, and SHALL use no DOM, timer, clock or random number source.
2. FOR ALL Seeds, Look parameters and times, THE Schedule SHALL return the same answer for the same arguments.
3. FOR ALL Seeds, Look parameters within their stated ranges and start times t, each Schedule SHALL change between showing and not showing at most 3 times in the window from t to t + 1000 ms.
4. WHEN a Scheduled_Element's Look parameter is 0, THE Schedule SHALL return not showing at every time.
5. THE Effects SHALL choose a new Seed each time they mount on a page.
6. WHILE the TV_Look `staticShare` is s, THE static Schedule SHALL show the static for a fraction of time within 0.05 of s over any 60000 ms window.
7. THE figure Schedule SHALL show the figure for at most 250 ms at a time and at most once in any 15000 ms window.

### Requirement 7: Flash and colour safety

**User Story:** As a user prone to seizures or migraines, I want the effects to stay within strict flash limits, so that the extension is safe to look at.

#### Acceptance Criteria

1. THE Effects SHALL change the shown state of each Full_Frame_Element at most 3 times in any 1000 ms window, including changes caused by stage changes, antenna Bursts and the Calm_Flag.
2. WHEN a Full_Frame_Element is shown or hidden, THE Effects SHALL do so with a Fade of at least 250 ms.
3. THE Effects SHALL draw a new Noise_Frame at most 12 times in any 1000 ms window.
4. FOR ALL Noise_Frames, the Relative_Luminance difference between the darkest and the brightest pixel SHALL be at most the Noise_Luminance_Cap.
5. THE Effects SHALL define no colour that is Saturated_Red.
6. THE Effects SHALL draw the figure in the static with a Relative_Luminance within the range of the surrounding Noise_Frame.
7. THE roll SHALL move the picture and SHALL change the Screen's mean Relative_Luminance by at most 0.2 while it moves.

### Requirement 8: Displayed reading

**User Story:** As a user, I want changes in the picture to be gradual even when the signal jumps, so that stages never cut over hard.

#### Acceptance Criteria

1. THE Effects SHALL compute the Displayed_Reading signal with a pure function of the previous displayed signal, the target signal and the elapsed milliseconds, which moves the displayed signal towards the target by at most the Slew_Rate × elapsed time, and SHALL take the stage and stage progress from `buildReading`'s rules for that signal.
2. WHEN a Burst starts, THE Effects SHALL move the displayed signal towards the target at up to the Burst_Onset_Rate until the displayed signal reaches 100.
3. THE target signal SHALL be the Antenna_Controller's target at the current time, which is the Live_Reading's signal outside a Burst and its Ease_Back.
4. FOR ALL previous signals, targets and non-negative elapsed times, THE slew function SHALL return a signal from 0 to 100 between the previous signal and the target, inclusive.
5. WHILE the document is visible, THE Effects SHALL update the Displayed_Reading at least once per animation frame that draws.

### Requirement 9: Antenna ritual

**User Story:** As a user, I want to fiddle with the antenna or raise the phone for a short burst of clear picture that gets shorter each time, so that I get relief without any change to my signal.

#### Acceptance Criteria

1. WHEN the Antenna_Control or the Raise_Phone_Control is used and no Burst is running, THE Antenna_Controller SHALL call `useAntenna` with the Visit's `AntennaState`, store the returned state, and start a Burst of the returned `burstMs`.
2. IF the Antenna_Control or the Raise_Phone_Control is used while a Burst is running, THEN THE Antenna_Controller SHALL ignore the use and leave the `AntennaState` unchanged.
3. WHILE a Burst is running, THE Antenna_Controller SHALL give the target signal 100 (the Clear_Reading).
4. WHILE the time is from 250 ms after a Burst starts until the Burst ends, THE Displayed_Reading SHALL be stage 0.
5. WHEN a Burst ends, THE Antenna_Controller SHALL give a target signal that falls linearly from 100 at the Burst end to the Live_Reading's signal at the Burst end plus the Ease_Duration.
6. FOR ALL sequences of uses in one Visit, every Burst with a non-zero length SHALL be strictly shorter than the Burst before it.
7. THE Antenna_Controller and the Effects SHALL send no message, write no storage and leave the stored signal unchanged.
8. WHEN a Content_Script starts, THE Antenna_Controller SHALL start a Visit with `newVisit`.
9. THE Effects SHALL show the shrinking Burst length only through the effect itself, with no numbers or text about the Burst.
10. WHEN the Antenna_Control is dragged by at least 12 CSS pixels with a pointer, THE TV_Renderer SHALL count one use of the Antenna_Control.
11. WHEN the Raise_Phone_Control is clicked or tapped, THE Phone_Renderer SHALL count one use of the Raise_Phone_Control.
12. THE Antenna_Controller SHALL be pure and SHALL use no DOM, Chrome API, timer or clock; times come in as arguments.

### Requirement 10: Antenna and raise-phone controls

**User Story:** As a keyboard or screen-reader user, I want the antenna and raise-phone controls to be reachable and named, so that I can use the ritual too.

#### Acceptance Criteria

1. THE Antenna_Control and the Raise_Phone_Control SHALL each be a button element reachable with the Tab key.
2. WHEN the Antenna_Control or the Raise_Phone_Control has keyboard focus and Enter or Space is pressed, THE Effects SHALL count one use of that control.
3. THE Antenna_Control SHALL have the accessible name "Adjust antenna", and THE Raise_Phone_Control SHALL have the accessible name "Raise phone".
4. WHILE the Antenna_Control or the Raise_Phone_Control has keyboard focus, THE Effects SHALL draw a visible focus outline on that control.
5. WHILE the Live_Reading is stage 1 or worse, or a Burst or Ease_Back is running, THE Effects SHALL show the control for the current mode; otherwise THE Effects SHALL hide the control and remove the control from the tab order. Amended by device-frame Decisions and Requirements 2.2 and 3.3: through the Effects_Hook the Device's own controls are always drawn and carry `aria-disabled="true"` while a use would not count; the renderers' controls are hidden. This clause still holds for the renderers mounted directly.
6. THE Antenna_Control SHALL sit at a top corner of the Screen and SHALL not overlap any Player_Controls element's box. Amended by device-frame Requirement 2.2: the Device's Antenna_Control stands on the cabinet's control strip, outside the Screen.
7. THE Effects SHALL call `focus()` on no element, so that keyboard focus moves to a control only when the user moves it there.
8. THE Effects SHALL mark every injected element other than the controls as hidden from assistive technology. Amended by device-frame Requirement 9.2: the Device's polite live region, which announces the block, is also exposed.

### Requirement 11: Renderers independent of Chrome and of host pages

**User Story:** As the try-it-page author, I want the renderers to take a mount point, a picture source and a reading, so that the same code runs in both content scripts and on a plain web page.

#### Acceptance Criteria

1. THE TV_Renderer SHALL take a Mount_Point, a Picture_Source that is an `HTMLVideoElement` or an `HTMLCanvasElement`, a way to receive the Displayed_Reading, the Calm_Flag, the mute setting and the Seed, and SHALL return a handle with an idempotent `destroy`.
2. THE Phone_Renderer SHALL take a Mount_Point, a Feed_Region that is any scrolling element, a way to receive the Displayed_Reading, the Calm_Flag and the Seed, and SHALL return a handle with an idempotent `destroy`.
3. THE TV_Renderer and the Phone_Renderer SHALL import nothing from `src/platform/`, `src/intent/` or the Selector_Module, and SHALL use no `chrome` global.
4. WHEN the TV_Renderer is given an `HTMLCanvasElement` as its Picture_Source, THE TV_Renderer SHALL degrade the canvas's picture by the same rules as a video, with no Hiss.
5. WHEN the Phone_Renderer is given an ordinary scrolling `div` as its Feed_Region, THE Phone_Renderer SHALL apply every phone treatment to that `div` by the same rules as a social feed.
6. WHEN `destroy` is called, THE renderer SHALL remove its Shadow_Host, every listener, observer, timer and animation frame request it started, and close its audio output.
7. THE box and geometry helpers in `src/content/` SHALL return no box field equal to −0, normalising any −0 to +0.

### Requirement 12: Host page safety

**User Story:** As a user, I want the extension to sit on top of the site without breaking it, so that the site keeps working exactly as before.

#### Acceptance Criteria

1. THE Effects SHALL add to the Host_DOM only Shadow_Hosts, one per renderer, and SHALL put every other injected node inside the shadow root of a Shadow_Host. Amended by device-frame Requirement 4.2 and 6.2: the Device adds two more fixed hosts with their own shadow roots, the frame host and, while Blocked, the Off_Air_Cover.
2. THE Effects SHALL remove, move, rewrite or change the attributes, classes or inline styles of no Host_DOM node.
3. THE Effects SHALL build every injected node with `createElement` (or `createElementNS`) and set text only through `textContent`, and SHALL use no `innerHTML`, `outerHTML`, `insertAdjacentHTML` or `document.write`.
4. THE Effects SHALL put every style rule they use inside a shadow root, so that no style rule applies to a Host_DOM node and no host style rule applies to an injected node other than the Shadow_Host itself.
5. THE Effects SHALL give every injected element `pointer-events: none` except the Antenna_Control and the Raise_Phone_Control. Amended by device-frame Requirement 4.3 and 6.2: this still holds for every renderer layer, but the Device's Frame_Strips and the Off_Air_Cover take pointer events.
6. WHILE the Displayed_Reading is stage 0, no Burst or Ease_Back is running and the Live_Reading is stage 0, THE Effects SHALL render nothing, so that the page is pixel-identical to the page without the extension. Amended by device-frame Requirement 4.1 and 4.4: the renderers still render nothing, but the Device frame is always drawn around the window; only the page inside the Screen is untouched.
7. THE Shadow_Host SHALL be absolutely or fixed positioned so that adding the Shadow_Host changes the layout of no Host_DOM node.

### Requirement 13: Never blocking

Amended by device-frame Requirements 6 to 8: at a Displayed_Signal of exactly 0 with no Burst the site is Blocked. The clauses below still hold for the renderers and, above zero, for the whole extension, except where each states otherwise.

**User Story:** As a user, I want the site to keep working at any signal, so that the extension is friction and never a wall.

#### Acceptance Criteria

1. WHILE the Displayed_Reading is any stage, THE Effects SHALL leave every Player_Controls element and every Navigation_Element visible and usable by pointer and keyboard. Amended by device-frame Requirements 4.3, 5 and 6.2: above zero no control of the site inside the Screen is disabled, though the effects may draw over it and the Device frame may cover the page's edges; while Blocked everything is covered.
2. WHILE the Displayed_Reading is stage 5, THE Effects SHALL leave the video playing, paused, muted or at the volume the user chose, and SHALL leave scrolling, links, forms and navigation working. Amended by device-frame Requirements 6 to 8: this holds in stage 5 above zero; while Blocked the site takes no input and its media is paused.
3. THE Effects SHALL pause, seek, mute or change the volume or playback rate of no media element. Amended by device-frame Requirement 8: the renderers still never do; the Device pauses playing media when the block starts, resumes what it paused when the block lifts, and leaves fullscreen.
4. THE Effects SHALL cancel, prevent or stop the propagation of no host page event. Amended by device-frame Requirement 7: while Blocked, the Device's Input_Filter stops input in the capture phase; at all other times this clause holds.

### Requirement 14: Finding elements and failing quietly

**User Story:** As a maintainer, I want site lookups in one place with fallbacks, so that when a site changes its markup the extension simply shows nothing instead of breaking.

#### Acceptance Criteria

1. THE Selector_Module SHALL find, for YouTube, the player element, its video, the Player_Controls, the masthead and the side guide; and for x.com, twitter.com and instagram.com, the Feed_Region, the Navigation_Elements and the images in the Feed_Region.
2. THE Selector_Module SHALL try two or more selectors in order for the player, the video and the Feed_Region, and SHALL return the first match that is connected to the document and has a non-empty box.
3. WHEN several video elements match, THE Selector_Module SHALL return the one with the largest box area inside the viewport.
4. IF no selector matches, THEN THE Selector_Module SHALL return nothing and THE Effects SHALL show no effect for that element, with no thrown error and no console message.
5. WHEN the Classification changes or a found element leaves the document, THE Effects SHALL look up the elements again within 1000 ms and move or rebuild the renderer.
6. WHILE a required element is not found, THE Effects SHALL look again at least once every 1000 ms while the document is visible.
7. IF any Effects code throws while drawing or handling an event, THEN THE Effects SHALL destroy the renderers for that page, raise no uncaught error and write no console message.

### Requirement 15: TV mode on the player

**User Story:** As a user watching a YouTube video, I want the degraded picture inside the player, so that it looks like the TV itself is failing, in fullscreen too, while the player still works.

#### Acceptance Criteria

1. WHILE the Classification's Surface is `watch` or `shorts` and the player is found, THE Effects SHALL mount the TV_Renderer with the player element as Mount_Point and the found video as Picture_Source.
2. THE TV_Renderer SHALL stack its Shadow_Host above the video and below the Player_Controls, so that the Player_Controls stay above every effect. Amended by device-frame Requirement 5.1 and 5.2: this holds for the player renderer; the Whole_Screen_Treatment above it covers the whole Screen, the Player_Controls included, and takes no pointer events.
3. WHILE the player is in fullscreen, THE TV_Renderer SHALL show the effects over the whole fullscreen picture.
4. WHILE video frames can be drawn, THE TV_Renderer SHALL draw the degraded picture on the Picture_Canvas from the video frames, at an internal width of at most 640 pixels and at most the video's own width.
5. IF the video has no current frame, drawing a frame throws, or the video has media keys set, THEN THE TV_Renderer SHALL use the Frame_Fallback until frames can be drawn again.
6. THE Frame_Fallback SHALL show every TV_Look quantity other than `ghostStrength`, `ghostOffset` and the roll, with snow, scanlines, colour wash and static drawn over the live video.
7. WHEN the video changes size or the player enters or leaves fullscreen, THE TV_Renderer SHALL fit the Picture_Canvas and overlays to the video's box within one animation frame.

### Requirement 16: TV mode on pages without a player

**User Story:** As a user browsing the YouTube home feed or search, I want the whole screen to look like a fading TV, so that drifting through thumbnails has friction too.

#### Acceptance Criteria

1. WHILE the Classification is tracked, the Mode is `tv` and the Surface is neither `watch` nor `shorts`, THE Effects SHALL mount the TV_Renderer on the Viewport_Screen with no Picture_Source frames. Amended by device-frame Requirement 5.1: the Effects_Hook mounts this treatment on every YouTube page, `watch` and `shorts` included.
2. THE Viewport_Screen treatment SHALL draw snow, scanlines, vignette, colour wash, dimming and the static of `staticShare` over the Viewport_Screen, and SHALL need no video frames.
3. THE Viewport_Screen SHALL exclude the boxes of the masthead and the side guide; IF the masthead is not found, THEN THE Viewport_Screen SHALL leave the top 56 CSS pixels of the viewport uncovered. Amended by device-frame Requirement 5.1: the Effects_Hook no longer looks up the masthead or guide and fits the treatment to the whole Device Screen; `viewportScreenBox` and the renderer's `screen` option still support the behaviour described here.
4. WHILE the Viewport_Screen treatment is shown, THE TV_Renderer SHALL draw no Hiss.

### Requirement 17: Sign-off and test card

**User Story:** As a user who has spent all their signal, I want the TV to close down for the night and show a test card, so that the picture is clearly gone while the page still works.

#### Acceptance Criteria

1. WHEN the Displayed_Reading enters stage 5, THE TV_Renderer SHALL play the Sign_Off once, lasting from 2000 ms to 6000 ms, and then show the Test_Card.
2. WHILE the Displayed_Reading is stage 5 and the Sign_Off has finished, THE TV_Renderer SHALL show the Test_Card over the whole Screen and below the Player_Controls. Amended by device-frame Requirement 5.1: on the Whole_Screen_Treatment the Test_Card covers the whole Screen, the Player_Controls included.
3. WHEN the Displayed_Reading leaves stage 5, THE TV_Renderer SHALL hide the Test_Card with a Fade of at least 250 ms.
4. THE Test_Card and the Sign_Off SHALL be our own design, with no real broadcaster, channel or network name or logo and no recognisable published test pattern.
5. THE Test_Card SHALL contain no Saturated_Red and no text other than Messages drawn with the Bitmap_Font.
6. WHILE the Test_Card is shown, THE Effects SHALL leave the video's audio playing as the user set it. Amended by device-frame Requirement 8: the TV_Renderer still never touches the audio, but while Blocked the Device pauses the video.

### Requirement 18: Hiss

**User Story:** As a user, I want a faint hiss when the picture gets bad, never louder than the video, so that the sound fits the failing TV without ever being unpleasant.

#### Acceptance Criteria

1. THE Hiss SHALL be noise generated in code with Web Audio and played through an audio output separate from the Picture_Source's audio.
2. THE Effects SHALL create or resume the audio output only after a trusted `pointerdown` or `keydown` event on the page.
3. THE Hiss gain SHALL be a pure function of `hissLevel`, the Picture_Source's volume, its muted and paused state and the `muteEffectsSound` setting, and SHALL equal at most Hiss_Max × `hissLevel` × the Picture_Source's volume, where `hissLevel` is from 0 to 1 and the volume is from 0 to 1.
4. WHILE the Picture_Source is muted or paused, or `muteEffectsSound` is true, THE Hiss gain SHALL be 0.
5. FOR ALL inputs, THE Hiss gain SHALL be at most the Picture_Source's own volume.
6. WHILE the document is hidden, THE Effects SHALL set the Hiss gain to 0 and suspend the audio output.
7. WHEN the Picture_Source's volume, muted or paused state changes, THE Effects SHALL apply the new Hiss gain within 100 ms.
8. WHEN the Hiss gain changes, THE Effects SHALL ramp the gain over at least 50 ms, so that the Hiss never clicks.

### Requirement 19: Phone overlay

**User Story:** As a user on a social feed, I want the feed to look like it is on a failing old phone without the site being touched, so that the site still works underneath.

#### Acceptance Criteria

1. WHILE the Classification is tracked and the Mode is `phone`, THE Effects SHALL mount the Phone_Renderer with a fixed-position Shadow_Host covering the viewport and the found Feed_Region. Amended by device-frame Requirement 5.3 and 5.4: the Effects_Hook also passes the Device Screen as the `screen` box and no navigation boxes to avoid.
2. THE Phone_Renderer SHALL apply pixelation, the LCD palette, blur, desaturation, dimming and grain only to the area of the Feed_Region, through elements inside its shadow root and filters defined inside the same shadow root, without changing any Host_DOM node. Amended by device-frame Requirement 5.4: when the `screen` option is given, that box replaces the Feed_Region's box as the area covered.
3. IF the Pixel_Filter_Check fails, THEN THE Phone_Renderer SHALL use the Pixel_Fallback: the calm `blur`, `desaturation`, `dimming` and `grain` of the same Displayed_Reading in place of the pixelation and the LCD palette, in normal mode too.
4. WHEN the Feed_Region moves, resizes or the page scrolls, THE Phone_Renderer SHALL fit its overlays to the Feed_Region's box within one animation frame.
5. IF no Feed_Region is found, THEN THE Phone_Renderer SHALL show only the Reception_Indicator.
6. THE production build SHALL turn the pixel filter on by default (`PIXEL_FILTER_ENABLED` true), and THE Phone_Renderer SHALL use the pixelate and LCD filters only when the Pixel_Filter_Check passes at mount.
7. THE Pixel_Filter_Check SHALL pass exactly when the pixel filter is enabled, `CSS.supports('backdrop-filter', 'blur(1px)')` is true, `CSS.supports('backdrop-filter', 'url(#br-pixelate)')` is true, both filter elements resolve by id inside the renderer's own shadow root, and none of these checks throws.

### Requirement 20: Reception indicator

**User Story:** As a user on a social feed, I want a small set of reception bars, so that I can see at a glance how bad my network is without it getting in the way.

#### Acceptance Criteria

1. WHILE the Live_Reading is stage 1 or worse, or a Burst or Ease_Back is running, THE Phone_Renderer SHALL show the Reception_Indicator with the Displayed_Reading's `bars` filled.
2. WHILE the Live_Reading and the Displayed_Reading are stage 0 and no Burst or Ease_Back is running, THE Phone_Renderer SHALL show no Reception_Indicator.
3. THE Reception_Indicator SHALL fit in a box of at most 64 × 24 CSS pixels at the top edge of the Feed_Region, or the top right of the viewport when no Feed_Region is found, and SHALL overlap no Navigation_Element's box.
4. THE Reception_Indicator SHALL draw 5 bars of rising height with hard edges, filled bars in a flat dark colour and empty bars as outlines.

### Requirement 21: Image reveal and delayed posts

**User Story:** As a user on a weak network, I want images to load line by line and new posts to arrive late, so that the feed feels like an old phone on a slow connection.

#### Acceptance Criteria

1. WHILE `revealMs` is above 0, WHEN a feed image of at least 64 × 64 CSS pixels first enters the viewport during the Visit, THE Phone_Renderer SHALL cover the image with an overlay that uncovers the image from top to bottom in rows of at least 4 CSS pixels over `revealMs`.
2. THE Phone_Renderer SHALL reveal each image element at most once per Visit, keyed by element identity.
3. THE reveal overlays SHALL track the image boxes as the page scrolls, within one animation frame.
4. THE Phone_Renderer SHALL read the Host_DOM to find images and new posts, and SHALL use observers that only read.
5. WHERE the design includes delayed posts, WHILE `postDelayMs` is above 0, WHEN a new post appears in the Feed_Region, THE Phone_Renderer SHALL cover the new post with an overlay for `postDelayMs` and then remove the overlay.
6. WHERE the design leaves out delayed posts, THE design SHALL state why, and THE Phone_Look Look_Function SHALL return `postDelayMs` as 0.

### Requirement 22: Searching and No Service panels

**User Story:** As a user whose phone is losing the network, I want the feed to be covered by "Searching for network…" on and off and by "No Service" at the end, so that the feed stops being worth scrolling.

#### Acceptance Criteria

1. WHILE the Calm_Flag is false and `searchingShare` is above 0, THE Phone_Renderer SHALL show the Searching_Panel over the Feed_Region whenever its Schedule says showing.
2. WHILE the Displayed_Reading is stage 5, THE Phone_Renderer SHALL show the No_Service_Panel over the Feed_Region.
3. THE Searching_Panel and the No_Service_Panel SHALL show their Messages in the Bitmap_Font, in flat LCD colours, with `pointer-events: none`.
4. THE Searching_Panel and the No_Service_Panel SHALL leave every Navigation_Element uncovered. Amended by device-frame Requirement 5.3: through the Effects_Hook both panels cover the whole Screen, navigation included.
5. THE Searching_Panel SHALL be an opaque flat #C4CCAE fill of the whole feed area with an inner panel centred in the feed area: a flat #C4CCAE plate with a #2B3326 border 1 or 2 CSS px wide that holds the signal glyph row above the Message, with padding on every side.
6. THE Searching_Panel's inner panel SHALL be sized from the glyph row and Message bitmap at one integer scale plus its padding and border, SHALL lie inside the feed area, and SHALL contain the glyph row and the Message entirely, so that no lettering or bar overflows the inner panel.
7. IF the inner panel does not fit inside the feed area at scale 1, THEN THE Phone_Renderer SHALL show the opaque fill without the inner panel.

### Requirement 23: Bitmap font

**User Story:** As a designer, I want all lettering to come from our own pixel font defined in code, so that the type matches the hardware and needs no font files.

#### Acceptance Criteria

1. THE Bitmap_Font SHALL be a glyph table in code in which every glyph is a grid of on and off pixels of one fixed height.
2. THE Bitmap_Font SHALL have a glyph for every character of every Message.
3. FOR ALL Messages, every character SHALL have a glyph in the Bitmap_Font (checked over the exported list of Messages).
4. WHEN text is drawn with a character that has no glyph, THE Bitmap_Font renderer SHALL draw a fixed replacement glyph and SHALL not throw.
5. THE Effects SHALL load no font file and no web font.
6. THE Bitmap_Font SHALL be pure data and functions with no DOM import, so that the popup and the try-it page can import it.

### Requirement 24: Diegetic feedback and original artwork

**User Story:** As a user, I want everything on the page to look like it comes from the TV or the phone, so that the effect is friction, not a nag.

#### Acceptance Criteria

1. THE Effects SHALL draw no text on the page other than Messages and the controls' accessible names. Amended by device-frame Requirements 2.2, 9.1 and 9.2: the Device also draws its maker's badge and the off-air line, and announces the block once.
2. THE Effects SHALL show no signal number, time, count, countdown, banner, pop-up or notification on the page.
3. THE Effects SHALL use only artwork, test cards, logos and lettering of our own or openly licensed, with no real broadcaster, phone maker or network marks.
4. THE Effects SHALL load no remote resource and make no network request.

### Requirement 25: Performance and hidden tabs

**User Story:** As a user, I want the page to stay smooth with the effects on, so that the friction comes from the look and not from lag.

#### Acceptance Criteria

1. THE Effects SHALL draw noise on a Noise_Canvas of at most 320 × 180 pixels and scale the Noise_Canvas up to the Screen.
2. THE Effects SHALL draw at most once per animation frame, through `requestAnimationFrame`.
3. WHILE the document is hidden, THE Effects SHALL request no animation frame, draw nothing, generate no Noise_Frame and run no timer other than the Reading_Source's.
4. WHEN the document becomes visible, THE Effects SHALL resume drawing within one animation frame.
5. WHILE the Displayed_Reading is stage 0, no Burst or Ease_Back is running and the Live_Reading is stage 0, THE Effects SHALL request no animation frame.
6. WHILE the Effects draw stage 4 on a 1920 × 1080 YouTube watch page in Chrome 120, THE Effects SHALL use at most 4 ms of main-thread time per animation frame on average over 10 seconds, measured with the Chrome performance panel.

### Requirement 26: Wiring the effects hook

**User Story:** As the operator, I want both content scripts to show their effects through the existing hook, so that tracking and effects stay separate.

#### Acceptance Criteria

1. WHEN `mountEffects` is called with Mode `tv`, THE Effects_Hook SHALL choose the Screen from the Reading_Source's Classification and mount the TV_Renderer by Requirements 15 and 16. Amended by device-frame Requirements 4 and 5: it also mounts the TV_Cabinet, fits the Viewport_Screen treatment to the Device Screen on every YouTube page, and adds the player renderer on `watch` and `shorts`.
2. WHEN `mountEffects` is called with Mode `phone`, THE Effects_Hook SHALL mount the Phone_Renderer by Requirement 19. Amended by device-frame Requirements 4 and 5: it also mounts the Handset and fits the feed layers to the Device Screen.
3. THE Effects_Hook SHALL subscribe to the Reading_Source and feed each Live_Reading into the Displayed_Reading.
4. WHILE the Classification's intent is `untracked`, THE Effects_Hook SHALL show no effect.
5. WHEN the cleanup function returned by the Effects_Hook is called, THE Effects_Hook SHALL unsubscribe from the Reading_Source and destroy every renderer, and calling the cleanup again SHALL do nothing.
6. WHEN the Reading_Source's `muteEffectsSound` setting changes, THE Effects SHALL apply the new Hiss gain within 1000 ms.
7. THE Effects_Hook SHALL keep the `EffectsHook` signature from the extension-shell spec, and the Content_Script entries SHALL keep calling `startContentScript` unchanged.

### Requirement 27: Purity and portability

**User Story:** As a maintainer, I want the logic that decides the look to run in plain tests, so that every safety and quality rule can be checked without a browser.

#### Acceptance Criteria

1. THE Look_Functions, the Schedules, the slew function, the Antenna_Controller, the Hiss gain function and the Bitmap_Font SHALL be importable in a plain Node Vitest environment without a DOM or Chrome.
2. THE lint step SHALL fail if the modules of criterion 1 use the globals `chrome`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance` or `Math.random`, or call `Date.now`.
3. THE lint step SHALL fail if the TV_Renderer or the Phone_Renderer modules import from `src/platform/` or `src/intent/`, or use the `chrome` global.
4. THE modules added by this spec SHALL use named exports only, SHALL have no `any` type, and SHALL have a doc comment on every public function that states its invariants.
5. THE Effects SHALL add no runtime dependency; any added package SHALL be a dev dependency.
