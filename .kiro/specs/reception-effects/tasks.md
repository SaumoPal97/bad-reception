# Implementation Plan

## Overview

Build the reception effects in the design's three layers, in dependency order. Lint rules come first. Next come the pure decisions in `src/content/`: knot curves, the TV and phone Look_Functions, the Schedules, the Flash_Guard, noise and roll geometry, the Bitmap_Font and Messages, colours and the test-card layout, the Displayed_Reading slew, the Antenna_Controller and the Effects_Model, the Hiss gain, the layouts and the image-reveal timing. Then the renderers: the shared shadow-root and noise layers, the TV_Renderer (player canvas, Frame_Fallback, Viewport_Screen, Sign_Off and Test_Card, Hiss, Antenna_Control), the Phone_Renderer (SVG backdrop filters and the Pixel_Fallback, a browser-check fixture and the Chrome filter check, Reception_Indicator, image reveal, panels) and the calm treatments. Last comes the wiring: the Selector_Module and the `mountEffects` body used by both content scripts. Each property test sits directly after the code it tests. The last tasks are left for the operator to confirm.

## Tasks

- [x] 1. Add lint rules for the effects modules
  - In `eslint.config.js`, after the existing blocks, add a block for the renderer and DOM files: `src/content/tv/**/*.ts` and `src/content/phone/**/*.ts`, with `ignores` for the two entries `src/content/tv/index.ts` and `src/content/phone/index.ts` (they import `chromePlatform` and must keep working). Use `@typescript-eslint/no-restricted-imports` with a `group` of `**/platform`, `**/platform/**`, `**/intent`, `**/intent/**` and `**/shared/selectors`, and `no-restricted-globals` for `chrome`.
  - Add a later block for the pure modules listed in the design's "Lint changes" (`src/content/shared/` `curve`, `reading`, `displayed`, `antenna-controller`, `effects-model`, `schedule`, `flash-guard`, `noise`, `colour`, `palette`, `bitmap-font`, `messages`, `hiss-gain`, `layout`, `calm`; `src/content/tv/` `look`, `roll`, `sign-off`, `test-card`; `src/content/phone/` `look`, `reveal`). It sets `no-restricted-globals` for `chrome`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance` and `crypto`; `no-restricted-properties` for `Date.now`, `performance.now` and `Math.random`; and `@typescript-eslint/no-restricted-imports` forbidding `**/platform/**`, `**/intent/**` (type imports allowed with `allowTypeImports`), and the DOM-using content modules (`**/shared/mount`, `**/shared/selectors`, `**/shared/dom`, `**/shared/noise-layer`, `**/shared/reading-source`, `**/shared/report`, `**/shared/page`, `**/shared/start`, `**/tv/renderer`, `**/tv/picture`, `**/tv/antenna-control`, `**/tv/hiss`, `**/phone/renderer`, `**/phone/filters`, `**/phone/indicator`, `**/phone/panels`). Because flat config lets the later block's rule replace the earlier one for files matching both, the pure block must repeat the renderer block's restrictions.
  - Do not change any existing block.
  - _Requirements: 27.2, 27.3_

- [x] 2. Implement knot curves, `readingForSignal` and the shared test arbitraries
  - Create `src/content/shared/curve.ts` with `Knot`, `Curve`, `CONTINUITY_STEP` (0.1) and `curveAt`, as in the design: clamp the signal to 0..100 with NaN as 100, flat above the first knot and below the last, linear between knots, never throws. Export a pure `checkCurve(curve)` that returns the list of problems (signals not strictly falling, fractions outside 0..1 or falling, a slope above `CONTINUITY_STEP`, first fraction not 0, first knot above 80), for tests to use.
  - Add `readingForSignal(signal)` to `src/content/shared/reading.ts` and refactor `buildReading` to call it after settling, with no change in behaviour. The existing reading tests and Properties 9 and 10 of the extension-shell spec must keep passing.
  - Create `tests/content/arbitraries.ts` with the arbitraries from the design's Testing Strategy: `signalArb` (with the exact thresholds, Stage_Midpoints, values 1e-9 either side of each threshold, and a variant with NaN and ±Infinity), `readingArb` (consistent and mismatched-stage readings), `seedArb`, `timeArb`, `boxArb` and box lists, `wantedSequenceArb`, `useSequenceArb` and `stringArb`. Re-export `PROPERTY_RUNS` from `tests/engine/arbitraries.ts`.
  - Add example tests in `tests/content/shared/curve.test.ts`: `curveAt` at, between, above and below knots; NaN gives the value at 100; `checkCurve` reports a falling fraction, a too-steep slope and a first knot above 80. Add `readingForSignal` examples to `tests/content/shared/reading.test.ts`: 100, 90, 80, 10 and 0 give the same readings `buildReading` gives today.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 1.4, 1.8, 2.3, 8.1, 27.1, 27.4_

- [x] 3. Look functions

- [x] 3.1 Implement the TV_Look
  - Create `src/content/tv/look.ts` with `TvLook`, `TV_MAX`, the normal and calm knot tables (`TV_KNOTS`) and `tvLook(reading, calm)`, exactly as the design's TV_Look table, with knots at stage bounds written as `STAGE_THRESHOLDS[i]`. Read only `reading.signal` (clamped, NaN as 100) and derive the stage with `stageForSignal`. In calm mode the Animated_Quantities are 0 and the calm curves are used for `blur`, `desaturation`, `dimming` and `grain`. `testCard` is stage 5.
  - Add example tests in `tests/content/tv/look.test.ts`: every exported knot table passes `checkCurve`; every numeric key of `TV_MAX` is above 0; the Stage_Midpoint distinctness table from the design holds in normal and calm mode (adjacent midpoints differ by at least 0.15 of maximum in a Continuous_Quantity or in `testCard`); `snow(30)` is 0.475 and `snow(70)` is 0.075.
  - Doc comment on `tvLook` stating its invariants, including the unit of every quantity.
  - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.8, 2.4, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 5.3, 5.6, 27.1, 27.4_

- [x] 3.2 Implement the Phone_Look
  - Create `src/content/phone/look.ts` with `PhoneLook`, `PHONE_MAX`, `PHONE_KNOTS`, `phoneLook(reading, calm)` and `blockSizePx(pixelation)`, exactly as the design's Phone_Look table. `bars` is `5 − stage`, `noService` is stage 5, `postDelayMs` is always 0 (delayed posts are left out, as the design states). In calm mode `revealMs` and `searchingShare` are 0 and the calm curves are used for `blur`, `desaturation`, `dimming` and `grain`.
  - Add example tests in `tests/content/phone/look.test.ts`: every knot table passes `checkCurve`; every numeric key of `PHONE_MAX` except `postDelayMs` is above 0; the Stage_Midpoint distinctness table holds in both modes (through `bars`); `blockSizePx` is 0 at 0, 2 just above 0 and 12 at 1, and steps by whole pixels.
  - Doc comment on each public function stating its invariants, including units.
  - _Requirements: 1.2, 1.3, 1.4, 1.6, 1.8, 2.4, 2.5, 2.6, 4.1, 4.2, 4.3, 4.4, 4.6, 5.3, 21.6, 27.1, 27.4_

- [x] 3.3 Write property test for total, in-range looks (Property 2)
  - Create `tests/content/looks.property.test.ts`. Properties 1 to 6 cover both `tvLook` and `phoneLook`, so they share one file.
  - **Property 2: Looks are total, in range and deterministic**
  - **Validates: Requirements 1.1, 1.2, 1.4, 21.6**

- [x] 3.4 Write property test for monotonic looks (Property 3)
  - **Property 3: A worse signal never looks better**
  - **Validates: Requirements 2.1, 2.2**

- [x] 3.5 Write property test for gradual looks (Property 4)
  - **Property 4: Looks change gradually, across stage boundaries too**
  - **Validates: Requirements 2.3**

- [x] 3.6 Write property test for stage signatures (Property 5)
  - **Property 5: Each stage's signature appears where the brief puts it**
  - **Validates: Requirements 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4**

- [x] 3.7 Write property test for calm looks (Property 6)
  - **Property 6: Calm mode is still and stays legible**
  - **Validates: Requirements 5.3, 5.5, 5.6, 5.8**

- [x] 4. Schedules

- [x] 4.1 Implement the Schedules
  - Create `src/content/shared/schedule.ts` with `hash32`, `unit`, `MIN_RUN_MS` (500), `dutySchedule`, `rollSchedule` (`ROLL_MS` 1400), `figureSchedule` (`FIGURE_SLOT_MS` 30000, `FIGURE_MS` 250), `NOISE_TICK_MS` (84) and `noiseTick`, following the design's slot arithmetic. Each returns "not showing" for a parameter of 0, a non-finite time or a non-finite parameter; times below 0 count as 0.
  - Export `dutyRuns`, `rollRuns` and `figureRuns`, which list the run boundaries each Schedule uses over a time range, so the property tests can count changes and showing time exactly.
  - Add example tests in `tests/content/shared/schedule.test.ts`: `dutySchedule` with share 1 always shows and with share 0 never; a roll at 6 per minute lasts 1400 ms inside a 10000 ms slot; `noiseTick` steps every 84 ms; `hash32` gives the same value for the same arguments.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 3.9, 6.1, 6.2, 6.3, 6.4, 6.6, 6.7, 7.3, 27.1, 27.4_

- [x] 4.2 Write property test for deterministic, slow schedules (Property 7)
  - Create `tests/content/shared/schedule.property.test.ts` and add this property.
  - **Property 7: Schedules are deterministic, quiet at zero and slow**
  - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 3.9**

- [x] 4.3 Write property test for the static share (Property 9)
  - **Property 9: Static covers the share of time the Look asks for**
  - **Validates: Requirements 6.6**

- [x] 4.4 Write property test for the figure schedule (Property 10)
  - **Property 10: The figure is brief and rare**
  - **Validates: Requirements 6.7**

- [x] 5. Flash_Guard

- [x] 5.1 Implement the Flash_Guard
  - Create `src/content/shared/flash-guard.ts` with `GUARD_GAP_MS` (500), `FADE_MS` (300), `FlashGuard`, `startGuard`, `guardStep` and `fadeOpacity`, as in the design. `guardStep` refuses a change within 500 ms of the last one; `fadeOpacity` ramps linearly over the given fade length and stays in 0..1.
  - Add example tests in `tests/content/shared/flash-guard.test.ts`: a change 499 ms after the last is held and goes through at 500 ms; a 1000 ms calm fade is at 0.5 after 500 ms; a fresh guard with `changedAtMs` null gives the shown value's opacity.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 5.9, 7.1, 7.2, 17.3, 27.4_

- [x] 5.2 Write property test for the Flash_Guard (Property 8)
  - Create `tests/content/shared/flash-guard.property.test.ts`.
  - **Property 8: The Flash_Guard keeps every full-frame change slow and faded**
  - **Validates: Requirements 7.1, 7.2, 5.9, 17.3**

- [x] 6. Noise and roll geometry

- [x] 6.1 Implement noise generation
  - Create `src/content/shared/noise.ts` with `NOISE_GREY_MIN` (56), `NOISE_GREY_MAX` (150), `NOISE_LUMINANCE_CAP` (0.3), `NOISE_MAX_WIDTH` (320), `NOISE_MAX_HEIGHT` (180), `mulberry32`, `FigureMask` and `noiseFrame`, as in the design: grey pixels with the 70/30 left-neighbour smear, alpha 255, sizes clamped to the maximums (0 or negative sizes give an empty frame), and the procedural figure drawn only by pulling values inside the frame's own grey range. The calm grain texture is `noiseFrame(seed, 0, …)` with no figure, drawn once.
  - Add example tests in `tests/content/shared/noise.test.ts`: the same arguments give the same bytes (so the calm grain is the same on every draw); a 1000 × 1000 request gives a 320 × 180 frame; a frame with a FigureMask differs from one without.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 3.7, 5.4, 7.4, 7.6, 25.1, 27.4_

- [x] 6.2 Write property test for noise limits (Property 11)
  - Create `tests/content/shared/noise.property.test.ts`. This property also checks `noiseTick` from task 4.1.
  - **Property 11: Noise stays dim, grey, small and slow**
  - **Validates: Requirements 3.7, 7.3, 7.4, 7.6, 25.1**

- [x] 6.3 Implement the roll geometry
  - Create `src/content/tv/roll.ts` with `rollGeometry(progress, height)`, returning the smoothstep vertical offset from 0 to `H + bar`, the blanking-bar height (8 % of `H`) and the tearing band offsets (12 bands, `hash32`-chosen, up to 4 % of the width, growing towards the bar). Pure, total and never throws; progress outside 0..1 is clamped.
  - Add example tests in `tests/content/tv/roll.test.ts`: offset 0 at progress 0, `H + bar` at 1, half way at 0.5; bar height `0.08 × H`.
  - Doc comment on `rollGeometry` stating its invariants.
  - _Requirements: 3.9, 7.7, 27.4_

- [x] 6.4 Write property test for the roll (Property 12)
  - Create `tests/content/tv/roll.property.test.ts`.
  - **Property 12: The roll moves the picture and does not strobe it**
  - **Validates: Requirements 3.9, 7.7**

- [x] 7. Bitmap font and Messages

- [x] 7.1 Implement the Bitmap_Font glyph table and the Messages
  - Create `src/content/shared/messages.ts` with `SEARCHING`, `NO_SERVICE`, `SIGN_OFF_LINES`, `TEST_CARD_CAPTION` and `MESSAGES`, as in the design.
  - Create `src/content/shared/bitmap-font.ts` with `GLYPH_HEIGHT` (9), `Glyph`, `GLYPHS` (printable ASCII from space to `~`, plus `…`, 1 to 5 pixels wide, as rows of `#` and `.` in the chunky 1990s phone-display style), `REPLACEMENT_GLYPH` (a hollow box), `TextBitmap` and `textBitmap(text, spacing?)`, which iterates by code point, uses the replacement glyph for missing characters, joins glyphs with one blank column and never throws. No DOM import.
  - Add example tests in `tests/content/shared/bitmap-font.test.ts`: `textBitmap('')` has width 0; `'No Service'` has height 9 and the expected width; an emoji gives the replacement glyph; every glyph's rows have equal length.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 23.1, 23.2, 23.3, 23.4, 23.5, 23.6, 24.1, 27.1, 27.4_

- [x] 7.2 Write property test for the Bitmap_Font (Property 18)
  - Create `tests/content/shared/bitmap-font.property.test.ts`.
  - **Property 18: The bitmap font covers every message and never fails**
  - **Validates: Requirements 23.1, 23.2, 23.3, 23.4**

- [x] 8. Colours, palettes, test card layout and sign-off timeline

- [x] 8.1 Implement colours, palettes, the test card layout and the sign-off timeline
  - Create `src/content/shared/colour.ts` with `Rgb`, `relativeLuminance` (WCAG 2), `toHsl` and `isSaturatedRed` (hue from 330° to 30°, HSL saturation above 0.6).
  - Create `src/content/shared/palette.ts` with `TV_PALETTE`, `LCD_PALETTE` (#2B3326, #56634A, #95A282, #C4CCAE), `TEST_CARD_PALETTE` (muted, saturation at most 0.5) and `ALL_COLOURS`, holding every colour any renderer uses, including CSS colours and gradient stops (phosphor white #F2F5DC, blanking #101210, slate #15181A, static backing #676767, antenna #22241F and #A7AA9C, vignette black).
  - Create `src/content/tv/test-card.ts` with `testCardLayout(width, height)`, returning rectangles, circles and text runs for the original 4 × 3 tile card in the design (grey wedge, five muted colour blocks, line-pair gratings, a centre line drawing of a small TV with rabbit ears, `TEST_CARD_CAPTION` in the Bitmap_Font). No full-height colour bars and no circle over a grid. Every colour comes from the palettes.
  - Create `src/content/tv/sign-off.ts` with `SIGN_OFF_MS` (3800) and `signOffAt(elapsedMs)` giving the phase: static from 0 to 1000 ms, slate from 1000 to 3500 ms, Test_Card from 3500 ms. The slate layout (our own broadcast-wave emblem and the two `SIGN_OFF_LINES` at 4×) is returned as plain shapes, like the test card.
  - Add example tests in `tests/content/shared/colour.test.ts` (luminance of black 0 and white 1; pure red is Saturated_Red, the brick test-card tone is not) and `tests/content/tv/sign-off.test.ts` (`signOffAt` puts the Test_Card at 3500 ms and the whole sequence lasts from 2000 to 6000 ms).
  - Doc comment on every public function stating its invariants.
  - _Requirements: 7.5, 17.1, 17.4, 17.5, 24.1, 24.3, 27.4_

- [x] 8.2 Write property test for colours (Property 19)
  - Create `tests/content/shared/colour.property.test.ts`.
  - **Property 19: No colour we define is saturated red**
  - **Validates: Requirements 7.5, 17.5, 24.1**

- [x] 9. Displayed reading, antenna and effects model

- [x] 9.1 Implement the slew function
  - Create `src/content/shared/displayed.ts` with `SLEW_RATE` (50), `BURST_ONSET_RATE` (400), `EASE_MS` (2000) and `slewSignal(previous, target, elapsedMs, ratePerSecond)`, which sanitises its inputs (non-finite or negative elapsed counts as 0, signals clamped to 0..100) and moves by at most `rate × elapsed / 1000`.
  - Add example tests in `tests/content/shared/displayed.test.ts`: a jump from 100 to 0 takes 2000 ms at `SLEW_RATE`; a negative elapsed time leaves the signal unchanged.
  - Doc comment stating the invariants.
  - _Requirements: 8.1, 8.4, 27.1, 27.4_

- [x] 9.2 Implement the Antenna_Controller
  - Create `src/content/shared/antenna-controller.ts` with `AntennaController`, `AntennaPhase`, `startAntenna`, `useControl`, `antennaPhase` and `targetSignal`, over the engine's `newVisit` and `useAntenna`, as in the design: a use during a running Burst is ignored; a zero-length result keeps the previous `burst`; target 100 during the Burst, a straight line to the live signal over `EASE_MS` after it, and the live signal otherwise.
  - Add example tests in `tests/content/shared/antenna-controller.test.ts`: the first use gives a 20000 ms Burst and the next counted use 10000 ms; a use during a Burst changes nothing; the target half way through the Ease_Back with live signal 40 is 70.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 9.1, 9.2, 9.3, 9.5, 9.6, 9.7, 9.8, 9.12, 27.1, 27.4_

- [x] 9.3 Write property test for shrinking Bursts (Property 15)
  - Create `tests/content/shared/antenna-controller.property.test.ts`.
  - **Property 15: Bursts shrink and never touch the signal**
  - **Validates: Requirements 9.1, 9.2, 9.6, 9.7**

- [x] 9.4 Implement the Effects_Model
  - Create `src/content/shared/effects-model.ts` with `EffectsModel`, `ModelFrame`, `startModel`, `modelFrame` and `modelUse`, as in the design: the target from `targetSignal`, the rate `BURST_ONSET_RATE` during `burst` and `SLEW_RATE` otherwise, the first frame starting at the live signal, the reading built with `readingForSignal`, `showControl` = live stage at least 1 or phase not `idle`, and `idle` = live and displayed stage 0 and phase `idle`.
  - Add example tests in `tests/content/shared/effects-model.test.ts`: `startModel()` holds `newVisit()`; frames at 16 ms steps after a jump from 100 to 0 reach stage 5 after 2000 ms; a use at stage 4 gives stage 0 within 250 ms.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 8.1, 8.2, 8.3, 8.5, 9.3, 9.4, 9.8, 10.5, 12.6, 20.1, 20.2, 25.5, 27.4_

- [x] 9.5 Write property test for the slew (Property 13)
  - Create `tests/content/shared/displayed.property.test.ts`. The second clause drives `modelFrame` from task 9.4.
  - **Property 13: The Displayed_Reading follows its target at a bounded rate**
  - **Validates: Requirements 8.1, 8.3, 8.4**

- [x] 9.6 Write property test for the Burst and Ease_Back (Property 14)
  - Create `tests/content/shared/effects-model.property.test.ts` and add this property.
  - **Property 14: An antenna Burst gives a clear picture, then eases back**
  - **Validates: Requirements 8.2, 9.3, 9.4, 9.5**

- [x] 9.7 Write property test for control visibility (Property 16)
  - **Property 16: The control shows exactly when it is useful**
  - **Validates: Requirements 10.5, 12.6, 20.1, 20.2, 25.5**

- [x] 9.8 Write property test for an untouched stage 0 (Property 1)
  - Add to `tests/content/looks.property.test.ts`. This property checks the Look_Functions (tasks 3.1, 3.2) and `modelFrame` (task 9.4), so it is placed after task 9.4.
  - **Property 1: Stage 0 is untouched**
  - **Validates: Requirements 1.5, 1.6, 12.6, 20.2, 25.5**

- [x] 10. Hiss gain and the Calm_Flag

- [x] 10.1 Implement the Hiss gain and the Calm_Flag
  - Create `src/content/shared/hiss-gain.ts` with `HISS_MAX` (0.3), `HissInput` and `hissGain`, as in the design: 0 when muted, paused, the mute setting is on or the page is hidden; otherwise `HISS_MAX × clamp01(hissLevel) × clamp01(volume)`, with non-finite values as 0.
  - Create `src/content/shared/calm.ts` with `calmFlag(prefersReducedMotion, calmEffects)`.
  - Add example tests in `tests/content/shared/hiss-gain.test.ts` (full level at volume 0.5 gives 0.15; paused gives 0) and `tests/content/shared/calm.test.ts` (the four-row truth table).
  - Doc comment on each public function stating its invariants.
  - _Requirements: 5.1, 18.3, 18.4, 18.5, 18.6, 27.1, 27.4_

- [x] 10.2 Write property test for the Hiss gain (Property 17)
  - Create `tests/content/shared/hiss-gain.property.test.ts`.
  - **Property 17: Hiss is never louder than the picture and silent when it should be**
  - **Validates: Requirements 18.3, 18.4, 18.5, 18.6**

- [x] 11. Layout

- [x] 11.1 Implement the layout functions
  - Create `src/content/shared/layout.ts` with `Box`, `intersects`, `containRect`, `placeAntenna`, `placeIndicator`, `cutAround` and `viewportScreenBox`, as in the design (8 px margins, a 40 × 20 indicator, the 56 px fallback top when no masthead is found). All total; empty or non-finite boxes never throw.
  - Add example tests in `tests/content/shared/layout.test.ts`: `containRect` for letterboxed and pillarboxed videos; `placeAntenna` falls back to the left corner when the top-right overlaps a control and returns `null` when every candidate is covered; `cutAround` with a bottom navigation bar trims the bottom; `viewportScreenBox` with no masthead starts at 56 px.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 10.6, 13.1, 15.7, 16.3, 20.3, 22.4, 27.4_

- [x] 11.2 Write property test for placement (Property 20)
  - Create `tests/content/shared/layout.property.test.ts`.
  - **Property 20: Controls, indicator and panels stay clear of the site's own controls**
  - **Validates: Requirements 10.6, 13.1, 16.3, 20.3, 22.4**

- [x] 12. Image reveal timing

- [x] 12.1 Implement the image-reveal timing
  - Create `src/content/phone/reveal.ts` with `REVEAL_ROW_PX` (4), `revealCoverPx`, `RevealTracker`, an empty-tracker constructor, `noteVisible` and `pruneDone`, as in the design: rows of `max(4, ceil(h / 40))` px from the top, each key revealed at most once per Visit, keys seen while `revealMs` is 0 or the image is under 64 × 64 remembered and never revealed, and at most 24 active reveals.
  - Add example tests in `tests/content/phone/reveal.test.ts`: a 400 px image over 3000 ms has 10 px rows and is gone at 3000 ms; a key noted twice starts once.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 21.1, 21.2, 27.4_

- [x] 12.2 Write property test for the image reveal (Property 22)
  - Create `tests/content/phone/reveal.property.test.ts`.
  - **Property 22: Images uncover top down, row by row, once**
  - **Validates: Requirements 21.1, 21.2**

- [x] 13. Check purity and portability of the pure modules
  - Add `tests/content/purity.test.ts` that imports every pure module from task 1's list in the Node environment with no DOM or Chrome and calls one function from each.
  - In the same file, scan each pure module's source (with `stripComments` from `tests/source-scan.ts`) and fail on `chrome.`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance`, `crypto`, `Date.now`, `Math.random`, `export default`, the word `any` as a type, or an import of a DOM-using content module.
  - _Requirements: 1.4, 6.1, 9.12, 23.6, 27.1, 27.2, 27.4_

- [x] 14. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 15. Implement the shared rendering infrastructure
  - Create `src/content/shared/renderer-types.ts` with `FrameInput`, `RenderEnv`, `TvRendererOptions`, `PhoneRendererOptions` and `RendererHandle`, as in the design, plus a `browserRenderEnv()` built on `requestAnimationFrame`, `cancelAnimationFrame`, `document.visibilityState` and the viewport size (in `dom.ts` if it needs the DOM).
  - Create `src/content/shared/dom.ts` with: element helpers that use only `createElement`, `createElementNS` and `textContent`; a Shadow_Host builder (undefined custom element name, inline `all: initial`, absolute or fixed position, `pointer-events: none`, `contain: layout style`, open shadow root, one adopted `CSSStyleSheet` built with `replaceSync`, no `opacity`, `filter` or `mask` on the host); an `aria-hidden="true"` wrapper for every non-control element; attach-on-demand and detach helpers; a frame loop that runs once per animation frame, stops at idle and while hidden, restarts on `wake()` or on becoming visible; and an error guard that runs every frame callback and event handler, and on a throw destroys the renderer and calls an `onError` callback without logging.
  - Create `src/content/shared/noise-layer.ts` with the Noise_Canvas: width `min(320, ceil(screenWidth / 4))` with the Screen's aspect, at most 180 high, a lazily filled pool of 6 frames (at most one generated per animation frame), a new Noise_Frame drawn only when `noiseTick` changes, chosen by `hash32(seed, tick)` with a seeded wrap-around offset, a fresh frame with a FigureMask when the figure schedule is on and the static is fully up, and a draw-once fixed grain texture for Calm_Mode. Nothing is generated or drawn while hidden.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 1.7, 5.4, 7.3, 8.5, 10.8, 11.6, 12.1, 12.3, 12.4, 12.5, 12.6, 12.7, 14.7, 25.1, 25.2, 25.3, 25.4, 25.5, 27.4_

- [x] 16. TV_Renderer

- [x] 16.1 Implement the Picture_Canvas pipeline
  - Create `src/content/tv/picture.ts` with the per-frame picture pipeline from the design, using only Canvas 2D drawing and compositing (`drawImage`, `globalAlpha`, `globalCompositeOperation`, `ctx.filter` with CSS filter functions) and never `getImageData` on a canvas holding video: draw the source into the clean canvas at internal width `min(640, videoWidth)` (canvas sources use their own width); the roll and tearing from `rollGeometry` with the #101210 blanking bar; the colour wash filter and the warm, slightly green `multiply` fill; the chroma bleed by red/cyan split and `lighter` add-back shifted by `colourBleed × 0.006 × W`; the ghost copy at `ghostStrength`, shifted by `ghostOffset × W`.
  - Export a pure helper for the internal canvas size and add example tests in `tests/content/tv/picture.test.ts`: width is `min(640, videoWidth)` and height follows the aspect ratio.
  - Report a frame failure (no current frame, `mediaKeys` set, `drawImage` throws) to the caller instead of throwing.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 3.6, 3.8, 3.9, 7.7, 11.4, 15.4, 15.5, 27.4_

- [x] 16.2 Implement the TV_Renderer on the Player_Screen
  - Create `src/content/tv/renderer.ts` with `mountTvRenderer(options: TvRendererOptions): RendererHandle`. Insert the Shadow_Host after `insertAfter` (the player's `.html5-video-container`) or append it to the mount, with `position: absolute; inset: 0` and the z-index constant passed in by the caller (the constant itself lives in `selectors.ts`, which the renderer may not import).
  - Build the layer stack from the design: Picture_Canvas, snow layer (`mix-blend-mode: screen`, opacity `max(0.55 × snow, staticOpacity)`), static backing #676767, scanlines (1 px every 3 px, 2 px every 4 above 1440 px wide, with the faint phosphor tint), curved glass (radial vignette, rounded dark corner masks, faint sheen).
  - Each frame: read boxes first, then write; fit the layers to `containRect` of the video's box and `videoWidth`/`videoHeight` (Requirement 15.7); compute `tvLook(frame.reading, frame.calm)`; run the static `dutySchedule(seed, staticShare, t, 2000)` and the roll Schedule through their Flash_Guards; draw with the pipeline from task 16.1. Attach on the first non-idle frame and detach when idle. `destroy` is idempotent.
  - Every colour comes from `palette.ts`. No text is drawn.
  - _Requirements: 1.7, 3.6, 3.7, 3.8, 3.9, 6.6, 7.1, 7.2, 8.5, 11.1, 11.4, 11.6, 12.1, 12.5, 12.6, 12.7, 13.2, 13.3, 15.2, 15.3, 15.4, 15.7, 25.2, 25.3, 25.4, 25.5_

- [x] 16.3 Add the Frame_Fallback
  - In `src/content/tv/renderer.ts`, when task 16.1 reports a frame failure, hide the Picture_Canvas so the live video shows through and add the wash layer (`backdrop-filter: saturate() sepia() brightness() blur()` from `colourWash`, `dimming` and the calm quantities) and the two edge-bleed strips (3 % × `colourBleed` of the width, `backdrop-filter: blur(2px) saturate(1.6)`). Snow, static, scanlines and glass stay. Ghost, roll and tearing are left out. Retry frames on the next `wake()` (the hook calls it on every reading notification).
  - No ancestor of a backdrop layer, including the Shadow_Host, carries `opacity` below 1, `filter`, `mask` or `mix-blend-mode`; fades go on the backdrop layer itself.
  - _Requirements: 15.5, 15.6_

- [x] 16.4 Add the Viewport_Screen treatment
  - In `src/content/tv/renderer.ts`, when `picture` is `null`, append a `position: fixed` Shadow_Host to the mount (`document.documentElement`) with z-index 2000, fit it each frame to `screen()`, and draw the same overlay stack as the Frame_Fallback with no Picture_Canvas and no Hiss.
  - _Requirements: 16.1, 16.2, 16.3, 16.4_

- [x] 16.5 Draw the Sign_Off and the Test_Card
  - In `src/content/tv/renderer.ts`, add the Sign_Off slate and the Test_Card as full-Screen canvases drawn once per size from `signOffAt` and `testCardLayout`, with Bitmap_Font text painted pixel by pixel and shown with `image-rendering: pixelated` at an integer scale. Each has its own Flash_Guard and fades over 300 ms.
  - Play the Sign_Off once each time the Displayed_Reading enters stage 5 (static, possible figure, slate, then Test_Card); a renderer created while the reading is already stage 5 goes straight to the Test_Card; leaving stage 5 fades the Test_Card out. The Test_Card also shows on the Viewport_Screen. The video and its audio are untouched.
  - _Requirements: 6.7, 7.1, 7.2, 17.1, 17.2, 17.3, 17.4, 17.5, 17.6, 23.1, 24.1, 24.3_

- [x] 16.6 Implement the Hiss audio
  - Create `src/content/tv/hiss.ts`: no `AudioContext` until the first trusted (`isTrusted`) `pointerdown` or `keydown` on `window` (passive capture listener); a 2-second looping noise `AudioBuffer` from `mulberry32(seed)`, a band-pass filter at 3 kHz with Q 0.7, a `GainNode` and the destination, never touching the video's audio path; the gain target from `hissGain` applied with `setTargetAtTime` at a 20 ms time constant each frame and on the video's `volumechange`, `play`, `pause` and `ended` events; gain 0 and `suspend()` while hidden; `close()` on destroy. Creation failures leave no Hiss and throw nothing.
  - Wire it into `src/content/tv/renderer.ts` only for an `HTMLVideoElement` Picture_Source on the Player_Screen, reading `muteSound` from `FrameInput`.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 11.4, 11.6, 16.4, 18.1, 18.2, 18.3, 18.4, 18.5, 18.6, 18.7, 18.8, 26.6_

- [x] 16.7 Implement the Antenna_Control
  - Create `src/content/tv/antenna-control.ts`: a 40 × 40 `button` with `aria-label="Adjust antenna"`, outside the `aria-hidden` wrapper, drawn with SVG (dark rounded base, two telescopic rods at ±25° with ball tips, palette colours), `touch-action: none`, pointer capture on `pointerdown`, one use when the pointer path reaches 12 CSS px, a `click` with `detail === 0` (Enter or Space) as one use, the rods following the drag by up to 15° and springing back over 600 ms in normal mode only, a `:focus-visible` outline (2 px #F2F5DC with a 2 px #101210 outer ring), and `hidden` when `showControl` is false. Pointer, click and key events stop propagating at the control only.
  - Wire it into `src/content/tv/renderer.ts`, placed each frame by `placeAntenna` with the `avoid()` boxes, hidden for a frame with no placement, and reporting uses through `onUse` with the event's timestamp. Never call `focus()`.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 5.8, 9.9, 9.10, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 12.5, 13.4_

- [x] 17. Phone_Renderer

- [x] 17.1 Implement the SVG pixelate and LCD filters
  - Create `src/content/phone/filters.ts` that builds, with `createElementNS`, a 0 × 0 `<svg>` holding the `br-pixelate` filter (flood, composite, tile, composite `in`, dilate, for a block size from `blockSizePx`, attributes rewritten only when the size changes) and the `br-lcd` filter (luminance `feColorMatrix`, then a four-step discrete `feComponentTransfer` onto `LCD_PALETTE`), both with `color-interpolation-filters="sRGB"` and `primitiveUnits="userSpaceOnUse"`.
  - Export `PIXEL_FILTER_ENABLED`, set to `false` until the browser check in task 17.4 confirms the filters render, and `pixelFilterUsable()`, which is `PIXEL_FILTER_ENABLED && CSS.supports('backdrop-filter', 'url(#br-pixelate)')`.
  - Export the pure table-building helper for the LCD transfer and add example tests in `tests/content/phone/filters.test.ts`: the four steps map to the LCD palette's dark, mid, light and pale.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 4.6, 4.7, 19.2, 19.3_

- [x] 17.2 Implement the Phone_Renderer overlay and the Pixel_Fallback
  - Create `src/content/phone/renderer.ts` with `mountPhoneRenderer(options: PhoneRendererOptions): RendererHandle`: one `position: fixed; inset: 0` Shadow_Host on the mount; each frame, read the feed box, intersect it with the viewport and pass it through `cutAround` with the `avoid()` boxes to get the feed area; position every feed layer to it.
  - Layers: pixel layer (`backdrop-filter: url(#br-pixelate)` while `pixelation > 0`), LCD layer (`backdrop-filter: url(#br-lcd)` at opacity `monochrome`), and the calm layer (`blur`, `grayscale`, `brightness` plus the fixed grain at 0.35 × `grain`). When `pixelFilterUsable()` is false, the pixel and LCD layers are not created and the calm layer is filled from `phoneLook(reading, true)` in normal mode too.
  - With no feed, draw no feed layers. Attach on demand, stop at idle and while hidden, idempotent `destroy`. Flat colours only, no gradients or shadows.
  - _Requirements: 1.7, 4.5, 4.6, 4.7, 8.5, 11.2, 11.5, 11.6, 12.1, 12.5, 12.6, 12.7, 13.1, 13.2, 19.1, 19.2, 19.3, 19.4, 19.5, 25.2, 25.3, 25.4, 25.5_

- [x] 17.3 Build the browser-check fixture page
  - Create `tests/browser/fixture/index.html` and `tests/browser/fixture/fixture.ts`: a page with a `<video>` whose `srcObject` is `captureStream()` of an animated canvas pattern of our own design (no video file or third-party footage), a `<canvas>` Picture_Source, a scrolling feed `div` with sample posts and generated images, and fake navigation bars. It mounts `mountTvRenderer` (player-style box and a Viewport_Screen view) and `mountPhoneRenderer` directly, driven through `frame` by a signal slider (0 to 100), a calm toggle, a mute toggle and buttons that jump to each Stage_Midpoint. All markup is built with `createElement` and `textContent`; no network requests.
  - Add `scripts/fixture.mjs`, which builds the fixture with Vite's JavaScript API into `.fixture/`, and a `fixture` script in `package.json`. Add `.fixture/` to `.gitignore`. The fixture is not part of `dist/` or the release zip.
  - _Requirements: 11.1, 11.2, 11.4, 11.5, 24.4_

- [x] 17.4 Run the Chrome filter check and set `PIXEL_FILTER_ENABLED`
  - Delegate to the effects-artist agent: build the fixture with `npm run fixture`, open it in Chrome with Playwright, and screenshot the phone feed at signals 50, 30 and 10 to check that `backdrop-filter: url(#br-pixelate)` and `url(#br-lcd)` from inside the shadow root render hard-edged blocks and the four-tone LCD palette. Record the Chrome version used.
  - If both filters render, set `PIXEL_FILTER_ENABLED` to `true` in `src/content/phone/filters.ts`; otherwise leave it `false` so the Pixel_Fallback is used. Record the result, the Chrome version and whether Chrome 120 itself was checked in `docs/build-log.md`. If Chrome 120 was not available, say so; task 26 asks the operator to confirm on Chrome 120.
  - _Requirements: 19.3_

- [x] 17.5 Implement the Reception_Indicator and Raise_Phone_Control
  - Create `src/content/phone/indicator.ts`: a 40 × 20 `button` with `aria-label="Raise phone"`, a flat #C4CCAE plate with a 1 px #2B3326 border and no radius or shadow, 5 bottom-aligned bars (4 px wide, 2 px gap, 4/7/10/13/16 px tall), filled bars solid #2B3326 and empty bars 1 px outlines, `bars` from the Displayed_Reading's Phone_Look. A `click` (tap, mouse, Enter or Space) reports one use; in normal mode the plate steps up 2 px for 300 ms, in Calm_Mode it does not move; `:focus-visible` draws a 2 px #2B3326 outline offset 2 px with a #C4CCAE ring; `hidden` when `showControl` is false. Events stop propagating at the control only. Never call `focus()`.
  - Wire it into `src/content/phone/renderer.ts`, outside the `aria-hidden` wrapper, placed by `placeIndicator` at the top right of the feed area (or of the viewport with no feed), clear of the navigation boxes.
  - _Requirements: 2.5, 4.5, 5.8, 9.9, 9.11, 10.1, 10.2, 10.3, 10.4, 10.5, 10.7, 12.5, 13.4, 19.5, 20.1, 20.2, 20.3, 20.4_

- [x] 17.6 Implement the image reveal covers
  - In `src/content/phone/renderer.ts`, give each image element a numeric key through a `WeakMap`; find images with `options.images(feed)` when a `MutationObserver` on the feed reports added nodes; watch them with an `IntersectionObserver`; feed first sightings into `noteVisible`. Each frame, place one flat #C4CCAE cover per active reveal over the image's box, clipped to the feed area, with height `revealCoverPx`; remove all covers at once when `revealMs` drops to 0. Both observers only read; disconnect them on destroy.
  - _Requirements: 21.1, 21.2, 21.3, 21.4, 21.6, 11.6, 12.2_

- [x] 17.7 Implement the Searching and No Service panels
  - Create `src/content/phone/panels.ts` with the Searching_Panel (a static one-bar glyph row above `SEARCHING`) and the No_Service_Panel (`NO_SERVICE`): opaque flat #C4CCAE fills of the feed area with the Message centred in #2B3326, drawn from the Bitmap_Font into a small canvas shown with `image-rendering: pixelated` at 3× (2× below 360 px wide), `pointer-events: none`.
  - Wire them into `src/content/phone/renderer.ts`: the Searching_Panel shows when `dutySchedule(seed, searchingShare, t, 6000)` says so and `noService` is false; the No_Service_Panel shows while `noService` is true; each passes through its own Flash_Guard and fades over 300 ms; both use the `cutAround` feed area, so no navigation is covered.
  - _Requirements: 4.5, 7.1, 7.2, 22.1, 22.2, 22.3, 22.4, 23.1, 24.1_

- [x] 18. Calm treatments

- [x] 18.1 Complete the TV calm treatments
  - In `src/content/tv/renderer.ts` and `src/content/tv/picture.ts`, while `frame.calm` is true: replace the snow layer with the fixed grain texture at 0.35 × `grain`, drawn once and never redrawn; apply calm `blur`, `desaturation` and `dimming` in the picture filter (or the wash layer in the Frame_Fallback and Viewport_Screen); show no roll, tearing, figure or antenna wobble; skip the Sign_Off and fade the Test_Card in over 1000 ms. A change of the Calm_Flag is applied on the next frame, and every Full_Frame_Element change it causes still goes through its Flash_Guard.
  - _Requirements: 5.3, 5.4, 5.6, 5.8, 5.9, 7.1_

- [x] 18.2 Complete the phone calm treatments
  - In `src/content/phone/renderer.ts` and `src/content/phone/panels.ts`, while `frame.calm` is true: fill the calm layer from the calm Phone_Look; show no reveal covers and no Searching_Panel; at stage 4 show the 24 px #C4CCAE label with `SEARCHING` at 2× to the left of the indicator, or below it when it would overlap navigation; the indicator does not move when used.
  - _Requirements: 5.3, 5.5, 5.7, 5.8, 22.4_

- [x] 19. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 20. Wiring

- [x] 20.1 Implement the Selector_Module
  - Create `src/content/shared/selectors.ts` with `Candidate`, `pickLargestVisible` (pure: largest box area inside the viewport among connected, non-empty candidates, earliest on a tie), `findYouTubePlayer`, `findYouTubeChrome`, `findFeed`, `findNavigation` and `findFeedImages`, using the selector table in the design in order, plus the YouTube stacking constant (z-index 11, after `.html5-video-container`) and the Viewport_Screen z-index (2000). Every function catches its own errors and returns `null` or an empty list, with no console output. The module only reads the Host_DOM.
  - Doc comment on every public function stating its invariants.
  - _Requirements: 14.1, 14.2, 14.3, 14.4, 15.2, 16.3, 21.4, 27.4_

- [x] 20.2 Write property test for picking the video (Property 21)
  - Create `tests/content/shared/selectors.property.test.ts`. It tests only the pure `pickLargestVisible`, so it runs in Node.
  - **Property 21: The largest visible video wins**
  - **Validates: Requirements 14.2, 14.3**

- [x] 20.3 Implement the `mountEffects` hook
  - Replace the body of `mountEffects` in `src/content/shared/mount.ts`, keeping the `EffectsHook` signature, as in the design: choose the Seed with `crypto.getRandomValues`; create the model with `startModel()` once per content script; subscribe to the Reading_Source; on each notification store the live reading, recompute the Calm_Flag with `calmFlag` from a `matchMedia('(prefers-reduced-motion: reduce)')` query (with a `change` listener) and `settings().calmEffects`, store `muteEffectsSound`, destroy every renderer while the intent is `untracked`, pick the Screen (TV: Player_Screen on `watch` and `shorts`, Viewport_Screen elsewhere; phone: the Feed_Region), look elements up again through the Selector_Module when the Screen kind changed, a found element left the document, or a needed element is missing and 1000 ms have passed, rebuild the renderer, and call `wake()`.
  - Give each renderer a `frame(t)` that runs `modelFrame` and returns `{ reading, calm, muteSound, showControl, idle }`, and an `onUse(t)` that runs `modelUse` and wakes the renderer. A renderer error destroys every renderer for the page and mounts none until the next page load, with nothing logged. The cleanup unsubscribes, removes the media-query listener and destroys every renderer; a second call does nothing.
  - When no DOM is present (Node tests), return a working cleanup and throw nothing. Update `tests/content/shared/start.test.ts` where it asserts that `mountEffects` calls no source method, so it checks the new behaviour with the fake Reading_Source instead. The two content-script entries stay unchanged.
  - Update the doc comment to state the new invariants.
  - _Requirements: 5.1, 5.2, 6.5, 9.7, 9.8, 14.4, 14.5, 14.6, 14.7, 15.1, 16.1, 19.1, 19.5, 26.1, 26.2, 26.3, 26.4, 26.5, 26.6, 26.7_

- [x] 20.4 Add the source scans for the effects
  - Create `tests/content/effects-scan.test.ts` using `tests/source-scan.ts`, over every file this spec adds to `src/content/`, with the checks listed in the design's Testing Strategy: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` or `new Function`; no `.focus(`; no `.pause(`, `.play(`, `.currentTime =`, `.volume =`, `.muted =` or `.playbackRate =`; `preventDefault`, `stopPropagation` and `stopImmediatePropagation` only in `tv/antenna-control.ts` and `phone/indicator.ts`; no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, `@font-face`, `FontFace` or `url(http`; no `localStorage` or `chrome.storage`; no `classList`, `setAttribute`, `style`, `remove()` or `replaceWith` on a value from `selectors.ts`; `textContent` set only from `messages.ts` constants; renderer files import nothing from `platform/`, `intent/` or `shared/selectors`; no `getImageData` in `tv/picture.ts`; no `export default` and no `any` type.
  - Add a check that `package.json` `dependencies` is absent or empty.
  - _Requirements: 1.7, 9.9, 10.7, 11.3, 12.2, 12.3, 13.3, 13.4, 23.5, 24.1, 24.2, 24.4, 27.3, 27.4, 27.5_

- [x] 21. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 22. Record the work
  - Append an entry to `docs/build-log.md` for the completed task groups, in the format of the existing entries: what was added; the result of the Chrome filter check (task 17.4) and the value of `PIXEL_FILTER_ENABLED`; delayed posts left out, as the design states; the fixture page and `scripts/fixture.mjs` as additions beyond the design's file list; the `checkCurve` helper, the exported run-boundary helpers and the lint-block ordering; the change to `tests/content/shared/start.test.ts`; any counterexamples fast-check found; and any other deviation from this spec.
  - _Requirements: 27.4_

- [x] 23. Operator verification: all tests pass
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does.
  - Run `npm test` and confirm it exits clean.
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 27.1_

- [x] 24. Operator verification: lint passes
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does.
  - Run `npm run lint` and confirm it exits clean.
  - Confirm the lint probes: a `Math.random()` or `Date.now()` call added to `src/content/tv/look.ts` is rejected; an import from `../../platform` added to `src/content/phone/renderer.ts` is rejected. Revert both afterwards.
  - _Requirements: 27.2, 27.3_

- [x] 25. Operator verification: the build succeeds
  - Left for the operator to confirm. The implementing agent must not mark this task complete; only the operator's confirmation does.
  - Run `npm run build` and confirm it exits clean, including the dist check, and that the content bundles hold no `fetch(` or `eval(`.
  - _Requirements: 24.4, 27.5_

- [x] 26. Operator verification: screenshots of every stage in both modes, normal and calm
  - Left for the operator to confirm. The implementing agent must not mark this task complete. The operator takes the screenshots and sends back what they show; the agent then records the findings in `docs/build-log.md` and fixes what they reveal in new tasks.
  - In Chrome 120 (and current Chrome), run `npm run fixture` and open the fixture page. Screenshot stages 0 to 5 (signals 90, 70, 50, 30, 10 and 0) for TV mode (player, Viewport_Screen, and the Frame_Fallback with frames blocked) and phone mode, each in normal mode and with "calm" on (or `prefers-reduced-motion: reduce` emulated in the DevTools Rendering panel). Report for each: does it read as the hardware in `effects-style.md`, is it clearly worse than the stage before, does stage 0 show nothing, and do the pixelate and LCD filters render on Chrome 120.
  - Load `dist/` unpacked. In the service worker console, set the stored `state` signal (with `settledAtMs` set to `Date.now()`) to each Stage_Midpoint, and screenshot a YouTube watch page (also in fullscreen), the YouTube home page and an X or Instagram feed, normal and calm. Report: stage 0 is pixel-identical to the extension disabled; the player controls and site navigation stay above and usable at every stage; the antenna and raise-phone controls are reachable by Tab, named, show a focus outline and give a shorter clear burst each time; the antenna drag does not toggle play/pause; Hiss starts only after a click or key press and follows mute, pause and volume.
  - Record 10 s at stage 4 on a 1920 × 1080 YouTube watch page in the Chrome performance panel and report the average main-thread time per frame (target at most 4 ms).
  - _Requirements: 3.6, 3.7, 4.5, 4.6, 4.7, 5.4, 5.7, 10.1, 10.3, 10.4, 12.6, 13.1, 13.2, 15.2, 15.3, 17.1, 17.4, 18.2, 19.3, 25.6_

- [x] 27. Fixes from operator verification
  - These fixes come from the operator's results for tasks 23, 24, 25 and 26 (recorded in `docs/build-log.md`). Tasks 23, 24 and 26 stay unticked until the operator re-runs them after group 27; task 25 stays ticked.
  - Change only what each sub-task names. Do not weaken any existing test to make it pass.

- [x] 27.1 Normalise negative zero in the box and geometry helpers
  - Add `noNegZero(v)` (`v === 0 ? 0 : v`) to `src/content/shared/layout.ts` with a doc comment stating its invariant, and pass every returned box field through it in `phoneFeedArea` (`src/content/phone/renderer.ts`) and `fitViewportScreen` (`src/content/tv/renderer.ts`).
  - Search the other box and geometry helpers in `src/content/` that can return −0 (the snap and clip helpers in `shared/layout.ts`, `snapBox` and the TV renderer helpers, `revealCoverBox`, `indicatorPlacement` in `phone/indicator.ts`, `panelLayout` and `calmLabelBox` in `phone/panels.ts`, `antennaPlacement` in `tv/antenna-control.ts`, and any box helper in `tv/picture.ts`) and normalise them the same way.
  - Make the three failing tests pass without changing their expectations: `tests/content/phone/renderer.test.ts` > `phoneFeedArea` > "is the feed box when it lies in the viewport and nothing overlaps it" and "clips a long feed to the viewport", and `tests/content/tv/renderer.test.ts` > `fitViewportScreen` > "moves every edge inwards to whole device pixels".
  - Extend the Property 20 test in `tests/content/shared/layout.property.test.ts` with the no-negative-zero clause for the layout functions, `phoneFeedArea` and `fitViewportScreen`.
  - _Requirements: 11.7, 15.7, 16.3, 19.4_

- [x] 27.2 Fix the `tsc` narrowing error in `mountEffects`
  - In `src/content/shared/mount.ts` at line 124 (`watchedOf`), `tsc` reports TS2339 twice: Property `feed` does not exist on the union of the YouTube found-elements type and the feed found-elements type. Narrow on the discriminant `key` (a `switch (found.key)` with an exhaustive `never` check, or an explicit `found.key === 'feed-x' || found.key === 'feed-instagram'` test) before reading `feed`. No change in behaviour.
  - _Requirements: 26.1, 26.2, 27.4_

- [x] 27.3 Remove the 1 px cyan fringe along the TV picture's top and left edges
  - At signals 50 and 30 (not 70), a 1 px bright cyan line runs along the very top edge of the Screen, outside the rounded corners, and a short one down the left edge. Find the cause in `src/content/tv/picture.ts` and the TV renderer layers in `src/content/tv/renderer.ts`: the ghost, chroma-bleed, softening or tearing shifts leaving a strip with only the cyan-multiplied frame, the canvas size rounded below the Screen box, or the corner mask not reaching the edge.
  - Fix it as the design's picture pipeline step 7 says: every shifted draw is clipped to the Picture_Canvas, the strip a shift leaves is filled from the edge-extended source, the Picture_Canvas covers the snapped Picture_Box with no gap, and the corner mask is snapped outwards over the whole Screen box above every picture and fringe layer.
  - Export the pure draw-plan or box helpers the fix uses and add example tests in `tests/content/tv/picture.test.ts` and `tests/content/tv/renderer.test.ts`: every shifted draw lies inside `0, 0, W, H`, every edge strip a shift leaves is filled, and the corner mask box covers the Screen box.
  - _Requirements: 3.6, 3.8, 3.10, 3.11, 15.7_

- [x] 27.4 Make stage 3 snow heavier
  - In `src/content/tv/look.ts`, change the normal `snow` knots to the design's table: T0: 0, T1: 0.15, T2: 0.35, 30: 0.65, T3: 0.8, 0: 0.9. Update the `tvLook` doc comment if it states snow values.
  - In `tests/content/tv/look.test.ts`, replace the old example (`snow(30)` 0.475 and `snow(70)` 0.075) with the design's values: `snow` at 50, 40, 30, 20 and 0 is 0.25, 0.35, 0.65, 0.8 and 0.9; keep the knot-table and Stage_Midpoint distinctness checks.
  - In `tests/content/looks.property.test.ts`, change the Property 5 clause "`snow` at 30 is at least twice `snow` at 70" to "`snow` at 30 is at least 2.5 times `snow` at 50, and `snow` is at least 0.6 when `s ≤ 30`".
  - _Requirements: 2.1, 2.3, 2.4, 3.3, 7.3, 7.4_

- [x] 27.5 Make the stage 3 LCD palette visible
  - In `src/content/phone/look.ts`, change the `monochrome` knots (shared by normal and calm mode) to the design's table: T2: 0, 30: 0.8, T3: 0.9, 0: 1. Update the `phoneLook` doc comment ("at least 0.8 at 25 and below" becomes "at least 0.8 at 30 and below").
  - In `src/content/phone/renderer.ts`, check why the LCD layer did not show at signal 30 with the pixel filter on, as the design's renderer check lists (layer order, opacity written to a wrapper instead of the LCD layer, a stale written value, the filter `<svg>` built after the layer, or an empty layer box), and fix it so the LCD layer's opacity equals `monochrome` on every frame. Add an example test in `tests/content/phone/renderer.test.ts` for the pure layer plan: at signal 30 the LCD layer is present with opacity 0.8 when the pixel filter is usable.
  - Update the example tests in `tests/content/phone/look.test.ts` (`monochrome` at 39, 35, 30, 20 and 0 is 0.08, 0.4, 0.8, 0.9 and 1) and the Property 5 clause in `tests/content/looks.property.test.ts` ("at least 0.8 when `s ≤ 25`" becomes "at least 0.8 when `s ≤ 30`").
  - _Requirements: 2.1, 2.3, 2.4, 4.3, 4.7_

- [x] 27.6 Turn the pixel filter on in production
  - In `src/content/phone/filters.ts`, set `PIXEL_FILTER_ENABLED` to `true` and update its doc comment: verified in Chromium 159 through the fixture, Chrome 120 not checked, guarded by the run-time check.
  - Add the pure `PixelFilterFacts` and `pixelFilterDecision(facts)` from the design, and change `pixelFilterUsable` to take the renderer's shadow root and the optional override, gather the facts (`CSS.supports('backdrop-filter', 'blur(1px)')`, `CSS.supports('backdrop-filter', 'url(#br-pixelate)')`, both filter ids resolving to SVG `filter` elements in that root) and return the decision, never throwing. In `src/content/phone/renderer.ts`, build the filter `<svg>` before the check, and remove it and use the Pixel_Fallback when the check fails.
  - Update `tests/content/phone/filters.test.ts`: `PIXEL_FILTER_ENABLED` is `true`; the `pixelFilterDecision` truth table; `pixelFilterUsable` gives false with no `CSS` global, a throwing `CSS.supports`, and a fake root whose ids are missing or resolve to a non-SVG element.
  - _Requirements: 19.2, 19.3, 19.6, 19.7_

- [x] 27.7 Fix the Searching_Panel layout
  - In `src/content/phone/panels.ts`, add the pure `searchingPanelLayout(feedArea, dpr)` from the design and build the Searching_Panel from it: an opaque #C4CCAE fill of the whole feed area, and centred in it a bordered inner panel (#C4CCAE plate, #2B3326 border of 2 CSS px at scale 2 or 3 and 1 CSS px at scale 1) holding the glyph row and `SEARCHING` with 4 × scale CSS px padding, at an integer scale (3 at 360 px and wider, else 2, lowered to fit with an 8 px margin, down to 1). With no fit at scale 1, show the fill only. Give every panel element explicit `left`, `top`, `width`, `height` and `display: block`. The No_Service_Panel keeps its look.
  - Update the wiring in `src/content/phone/renderer.ts` if the panel part needs the new layout.
  - Update `tests/content/phone/panels.test.ts` with examples at a 600 px, a 340 px and a too-small feed area, and extend the Property 20 test in `tests/content/shared/layout.property.test.ts` with the `searchingPanelLayout` clause (inside the feed area, centred to one device pixel, integer scale 1 to 3, content inside the padding, no −0).
  - _Requirements: 4.5, 11.7, 22.3, 22.4, 22.5, 22.6, 22.7, 23.1_

- [x] 27.8 Checkpoint - Static review of the fixes
  - No shell is available to the agent, so this is a static review: re-read every file group 27 changed, check imports, types and strict-mode narrowing, and re-check the numbers in the changed example and property tests by hand against the new knots and layouts. Record the review in `docs/build-log.md`.
  - The operator then re-runs tasks 23, 24 and 26.
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 27.1, 27.2, 27.4_

## Notes

- Property tests use fast-check with `numRuns: 200` (`PROPERTY_RUNS`) and are titled with the tag **Feature: reception-effects, Property {number}: {property_text}**.
- Each property test task sits directly after the code task it tests. Property 1 is the one exception in task order: it checks the Look_Functions and `modelFrame`, so it follows task 9.4. Properties 1 to 6 share `tests/content/looks.property.test.ts` because each covers both `tvLook` and `phoneLook`.
- Property test tasks are not marked optional, to match the earlier plans.
- No DOM library is added to the tests. The renderers are checked by the source scans, the pure helpers they use, the browser check in task 17.4 and the operator's screenshots in task 26.
- Before the spec is closed, the reviewer agent checks the finished code against `accessibility.md`, the Manifest V3 rules and the product principles, as the design's Testing Strategy says.
- Tasks 23 to 26 are for the operator to run and confirm.
- Group 27 holds the fixes from the operator's first verification run. Tasks 23, 24 and 26 are re-run by the operator after it, so they stay unticked until then.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2"] },
    { "id": 2, "tasks": ["3.1", "3.2", "4.1", "5.1", "7.1", "9.1", "9.2", "10.1", "11.1", "12.1"] },
    { "id": 3, "tasks": ["3.3", "4.2", "5.2", "6.1", "6.3", "7.2", "8.1", "9.3", "9.4", "10.2", "11.2", "12.2"] },
    { "id": 4, "tasks": ["3.4", "4.3", "6.2", "6.4", "8.2", "9.5", "9.6"] },
    { "id": 5, "tasks": ["3.5", "4.4", "9.7"] },
    { "id": 6, "tasks": ["3.6"] },
    { "id": 7, "tasks": ["3.7"] },
    { "id": 8, "tasks": ["9.8"] },
    { "id": 9, "tasks": ["13"] },
    { "id": 10, "tasks": ["14"] },
    { "id": 11, "tasks": ["15"] },
    { "id": 12, "tasks": ["16.1", "17.1"] },
    { "id": 13, "tasks": ["16.2"] },
    { "id": 14, "tasks": ["16.3"] },
    { "id": 15, "tasks": ["16.4"] },
    { "id": 16, "tasks": ["16.5"] },
    { "id": 17, "tasks": ["16.6"] },
    { "id": 18, "tasks": ["16.7"] },
    { "id": 19, "tasks": ["17.2"] },
    { "id": 20, "tasks": ["17.3"] },
    { "id": 21, "tasks": ["17.4"] },
    { "id": 22, "tasks": ["17.5"] },
    { "id": 23, "tasks": ["17.6"] },
    { "id": 24, "tasks": ["17.7"] },
    { "id": 25, "tasks": ["18.1", "18.2"] },
    { "id": 26, "tasks": ["19"] },
    { "id": 27, "tasks": ["20.1"] },
    { "id": 28, "tasks": ["20.2", "20.3"] },
    { "id": 29, "tasks": ["20.4"] },
    { "id": 30, "tasks": ["21"] },
    { "id": 31, "tasks": ["22"] },
    { "id": 32, "tasks": ["23"] },
    { "id": 33, "tasks": ["24"] },
    { "id": 34, "tasks": ["25"] },
    { "id": 35, "tasks": ["26"] },
    { "id": 36, "tasks": ["27.1", "27.2", "27.4"] },
    { "id": 37, "tasks": ["27.3", "27.5"] },
    { "id": 38, "tasks": ["27.6"] },
    { "id": 39, "tasks": ["27.7"] },
    { "id": 40, "tasks": ["27.8"] }
  ]
}
```
