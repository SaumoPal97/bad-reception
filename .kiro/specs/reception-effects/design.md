# Design Document

## Overview

Reception effects are everything the user sees. On YouTube the picture becomes an old analog TV losing its signal; on x.com, twitter.com and instagram.com the feed becomes an old mobile phone losing its network. This spec fills in the body of the `mountEffects` Effects_Hook (`src/content/shared/mount.ts`) and adds the pure look logic, the two renderers, the controls, the sound and the Selector_Module, all under `src/content/`.

The work splits into three layers, so that every rule about how degraded a stage looks, and every safety limit, can be checked in plain Node tests:

1. **Pure decisions** (no DOM, Chrome, timer, clock or random source). The Look_Functions `tvLook` and `phoneLook` turn a Signal_Reading and the Calm_Flag into plain numbers. The Schedules turn a Seed, a Look parameter and a time into "showing or not". The Flash_Guard limits how often a Full_Frame_Element may change. The slew function and the Antenna_Controller build the Displayed_Reading. The Hiss gain function, the noise generator, the Bitmap_Font, the palette, the sign-off timeline and the box-layout functions are pure too.
2. **Renderers** (DOM, Canvas 2D, CSS, SVG, Web Audio). The TV_Renderer and the Phone_Renderer take a Mount_Point, a Picture_Source and a per-frame input function, and only draw what the pure layer returns. They import nothing from `src/platform/`, `src/intent/` or the Selector_Module, so the try-it page can hand the TV_Renderer a canvas and the Phone_Renderer a scrolling `div`.
3. **Wiring** (the Effects_Hook and the Selector_Module). The hook subscribes to the Reading_Source, holds the Visit's Antenna_Controller and the Displayed_Reading, finds the player, video, Feed_Region and navigation through the Selector_Module, and mounts or rebuilds the right renderer.

Design decisions, following the reasoning recorded in `requirements.md`:

- **Every look is a knot curve.** Each Continuous_Quantity is a piecewise-linear curve through a short list of knots `(signal, fraction of maximum)`, flat above the first knot. Monotonic degradation (Requirement 2.1), continuity (2.3) and stage 0 being untouched (1.5, 1.6) then follow from three checks on the knot tables: values never fall as signal falls, every slope is at most the Continuity_Step, and every curve is 0 at signal 80 and above. Knots at stage bounds are written as `STAGE_THRESHOLDS[i]`, so the stage numbers live in one place (Requirement 1.8).
- **Displayed, not live.** The renderers draw the Displayed_Reading, which follows its target at no more than 50 points per second (400 during a Burst onset). A demo-mode jump from 100 to 0 therefore plays out over 2 seconds (Requirement 8).
- **Flash safety is structural.** Schedules never produce an on or off run shorter than 500 ms, and every Full_Frame_Element passes through a Flash_Guard that refuses a change within 500 ms of the last one, whatever caused it: a schedule, a stage change, a Burst or the Calm_Flag. Changes at least 500 ms apart give at most 3 changes in any 1000 ms window (Requirement 7.1). Every on/off change is drawn as a 300 ms linear opacity Fade computed from the guard's state (Requirement 7.2).
- **No pixel reads.** The TV picture is degraded with Canvas 2D drawing and compositing operations only (`drawImage`, `globalAlpha`, `globalCompositeOperation`, `ctx.filter` with CSS filter functions). The extension never calls `getImageData` on a canvas holding video, so it never matters whether the canvas is tainted by a cross-origin video ([HTML canvas security](https://html.spec.whatwg.org/multipage/canvas.html#security-with-canvas-elements)). Noise is generated as pixel data on our own canvas, which is never tainted.
- **The Shadow_Host exists only while something is drawn.** It is attached when the Effects leave the idle state and detached when they return to it, so stage 0 adds no node at all and the page is pixel-identical (Requirement 12.6). Amended by device-frame Requirement 4.1 and 4.4: the renderers still add no node at stage 0, but the Device frame is always present; only the page inside the Screen is untouched.
- **The Effects own no timers.** Drawing runs on `requestAnimationFrame`; lookups and settings checks ride on the Reading_Source's 250 ms notifications, which only run while the document is visible. Hidden tabs therefore cost nothing (Requirement 25.3).
- **Delayed posts are left out** (Requirement 21.6). The section "Delayed posts: left out" below gives the reasons. `postDelayMs` is always 0.

### Research findings

These facts shape the design. No browser or web access was available while writing it, so the facts come from the platform specifications and Chromium behaviour as known at the time of writing. The item marked *verified* was later confirmed by the operator in Chromium 159 through the browser-check fixture; Chrome 120 was not checked, so the Pixel_Filter_Check at run time is the guard for older versions.

- `backdrop-filter` is supported unprefixed in Chrome since version 76 and accepts the CSS filter functions (`blur`, `saturate`, `grayscale`, `sepia`, `brightness`, `contrast`, `hue-rotate`) ([MDN backdrop-filter](https://developer.mozilla.org/en-US/docs/Web/CSS/backdrop-filter), [Filter Effects 2](https://drafts.fxtf.org/filter-effects-2/#BackdropFilterProperty)). The TV Frame_Fallback, the Viewport_Screen treatment and every calm treatment use only these functions, so they do not depend on the open question below.
- `backdrop-filter: url(#id)` with an SVG filter is rendered by Chromium (it is the basis of the Chromium-only "liquid glass" demos) and not by Firefox or Safari. Chromium supports only same-document filter references, so a `data:` URL filter cannot be used. *Verified* in Chromium 159 by the operator through the fixture (`?mode=phone&pixelfilter=1`): a `url(#id)` reference written in a shadow root's adopted style sheet resolves to a `<filter>` inside the same shadow root, and the pixelate and LCD filters render (hard-edged colour blocks at signal 50, LCD-palette blocks at 10, a flat LCD screen at 0). Chrome 120 was not checked. The pixel filter is therefore on by default, and the Pixel_Filter_Check at mount falls back to the Pixel_Fallback where it fails (Requirement 19.3, 19.6, 19.7).
- The element that carries a `backdrop-filter` samples everything painted before it up to its Backdrop Root. An ancestor with `opacity` below 1, a `filter`, a `mask` or a `mix-blend-mode` becomes the Backdrop Root and cuts the page out of the backdrop. So no ancestor of a backdrop layer, including the Shadow_Host, may carry those properties; fades are applied as `opacity` on the backdrop layer itself.
- `drawImage` of a video with protected media (Encrypted Media Extensions) draws black. `HTMLMediaElement.mediaKeys` is non-null for such a video ([MDN mediaKeys](https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/mediaKeys)), which is the Frame_Fallback trigger (Requirement 15.5).
- Chrome's autoplay policy lets an `AudioContext` start only after user activation on the page ([Chrome autoplay policy](https://developer.chrome.com/blog/autoplay)). Once the page has sticky activation, `resume()` works outside an event handler.
- YouTube enforces Trusted Types for scripts ([Trusted Types](https://w3c.github.io/trusted-types/dist/spec/)). `createElement`, `createElementNS`, `textContent`, `setAttribute` on our own SVG nodes and `CSSStyleSheet.replaceSync` with `adoptedStyleSheets` are not Trusted Types sinks.
- WCAG 2.3.1 counts a flash as a pair of opposing luminance changes ([WCAG 2.1, 2.3.1](https://www.w3.org/TR/WCAG21/#three-flashes-or-below-threshold)); relative luminance is the WCAG 2 formula ([definition](https://www.w3.org/TR/WCAG21/#dfn-relative-luminance)). At most 3 changes per second is at most 1.5 flashes per second.

## Architecture

```
src/
  content/
    shared/
      stages.ts           (existing) STAGE_THRESHOLDS, Stage, stageForSignal
      reading.ts          (existing) SignalReading, buildReading; adds readingForSignal
      mount.ts            mountEffects: the Effects_Hook body (wiring, DOM)
      effects-model.ts    pure: per-frame model (display slew + antenna + idle/control rules)
      curve.ts            pure: Knot, curveAt, checks used by tests
      displayed.ts        pure: slewSignal, SLEW_RATE, BURST_ONSET_RATE
      antenna-controller.ts pure: AntennaController over engine newVisit/useAntenna
      schedule.ts         pure: hash32, dutySchedule, rollSchedule, figureSchedule, noiseTick
      flash-guard.ts      pure: FlashGuard, guardStep, fadeOpacity
      noise.ts            pure: mulberry32, noiseFrame, FigureMask, NOISE_GREY_MIN/MAX
      colour.ts           pure: relativeLuminance, toHsl, isSaturatedRed
      palette.ts          pure: TV_PALETTE, LCD_PALETTE, TEST_CARD_PALETTE
      bitmap-font.ts      pure: GLYPHS, REPLACEMENT_GLYPH, textBitmap
      messages.ts         pure: MESSAGES and the named Message constants
      hiss-gain.ts        pure: hissGain, HISS_MAX
      layout.ts           pure: Box, intersects, containRect, placeAntenna,
                          placeIndicator, cutAround, viewportScreenBox
      calm.ts             pure: calmFlag
      selectors.ts        DOM lookups per site + pure pickLargestVisible
      dom.ts              createElement helpers, shadow-host builder, style sheets
      noise-layer.ts      DOM: Noise_Canvas pool and drawing
      renderer-types.ts   FrameInput, RendererOptions, RendererHandle, RenderEnv
    tv/
      index.ts            (unchanged) YouTube entry
      look.ts             pure: tvLook, TV_KNOTS, TV_MAX
      roll.ts             pure: rollGeometry
      sign-off.ts         pure: signOffAt, SIGN_OFF_MS
      test-card.ts        pure: testCardLayout (rects and text runs)
      renderer.ts         TV_Renderer (DOM, Canvas 2D)
      picture.ts          Picture_Canvas pipeline (Canvas 2D)
      antenna-control.ts  Antenna_Control button (DOM, SVG)
      hiss.ts             Hiss audio graph (Web Audio)
    phone/
      index.ts            (unchanged) social entry
      look.ts             pure: phoneLook, PHONE_KNOTS, PHONE_MAX, blockSizePx
      reveal.ts           pure: revealCoverPx, RevealTracker
      filters.ts          SVG pixelate and LCD filters (DOM, createElementNS)
      renderer.ts         Phone_Renderer (DOM)
      indicator.ts        Reception_Indicator / Raise_Phone_Control (DOM)
      panels.ts           Searching_Panel, No_Service_Panel (DOM)
tests/
  content/
    shared/  tv/  phone/  mirror src; *.property.test.ts for properties
```

Dependency direction:

- The pure modules depend only on each other, on `stages.ts` and `reading.ts`, and on the engine's `newVisit`, `useAntenna`, `FIRST_BURST_MS` and `MIN_BURST_MS`. `reading.ts` already imports `settle` from the engine; `readingForSignal` uses only `stages.ts`.
- `tv/renderer.ts` and `phone/renderer.ts` depend on the pure modules, `dom.ts`, `noise-layer.ts`, `renderer-types.ts` and their own folder. They import nothing from `src/platform/`, `src/intent/` or `selectors.ts` (Requirement 11.3, 27.3).
- `mount.ts` depends on the renderers, `selectors.ts`, `effects-model.ts`, `calm.ts` and the `ReadingSource` and `Classification` types. It receives no `Platform`, so the Effects have no way to send a message or write storage (Requirement 9.7).

```mermaid
flowchart TD
  source[ReadingSource live reading, classification, settings] --> hook[mount.ts Effects_Hook]
  hook --> model[effects-model pure]
  model --> slew[displayed.ts slew]
  model --> antenna[antenna-controller]
  antenna --> engine[engine newVisit / useAntenna]
  hook --> selectors[selectors.ts]
  hook --> tvr[tv/renderer]
  hook --> phr[phone/renderer]
  tvr --> tvlook[tv/look]
  phr --> phlook[phone/look]
  tvlook --> curve[curve.ts]
  phlook --> curve
  tvlook --> stages[stages.ts]
  phlook --> stages
  tvr --> schedule[schedule.ts]
  phr --> schedule
  tvr --> guard[flash-guard.ts]
  phr --> guard
  tvr --> noise[noise.ts]
  tvr --> hissgain[hiss-gain.ts]
  tvr --> font[bitmap-font.ts]
  phr --> font
  tvr --> layout[layout.ts]
  phr --> layout
```

### Per-frame flow

```mermaid
sequenceDiagram
  participant RS as ReadingSource (250 ms, visible only)
  participant H as Effects_Hook
  participant M as Effects_Model (pure)
  participant R as Renderer (rAF)
  RS->>H: live Signal_Reading
  H->>H: check Classification, settings, found elements (re-find if needed)
  H->>R: wake()
  loop each animation frame while not idle and visible
    R->>H: frame(t)
    H->>M: modelFrame(model, live, t)
    M-->>H: displayed reading, phase, showControl, idle
    H-->>R: FrameInput
    R->>R: look = tvLook/phoneLook(reading, calm); schedules(seed, look, t); guards; draw
  end
  R->>H: onUse(t) (antenna drag, raise phone, Enter/Space)
  H->>M: useControl(antenna, t)
```

## Components and Interfaces

### shared/curve.ts

```ts
/** A knot: at `signal`, the quantity is `fraction` of its maximum. */
export interface Knot { readonly signal: number; readonly fraction: number; }

/** Knots ordered by strictly falling signal; fractions never fall; first fraction 0. */
export type Curve = readonly Knot[];

export const CONTINUITY_STEP = 0.1; // of maximum, per signal point

export function curveAt(curve: Curve, signal: number): number; // fraction 0..1
```

`curveAt` clamps the signal to 0..100 (NaN counts as 100), returns the first knot's fraction above the first knot, the last knot's fraction below the last knot, and interpolates linearly between knots. It is pure and never throws. Every curve in this spec has its first knot at or below 80, so every curve is 0 for signals at or above 80. A test checks every exported curve table: signals strictly falling, fractions in 0..1 and never falling, slope between neighbours at most `CONTINUITY_STEP`.

### shared/reading.ts (addition)

```ts
export function readingForSignal(signal: number): SignalReading;
```

`readingForSignal` is the part of `buildReading` after settling: clamp the signal to 0..100 (NaN to 100), `stage = stageForSignal(signal)`, `stageProgress` from the stage bounds. `buildReading` is refactored to call it, with no change in behaviour (its existing property tests keep passing). The Displayed_Reading is built with `readingForSignal`, so it follows `buildReading`'s rules (Requirement 8.1).

### tv/look.ts: the TV_Look

```ts
export interface TvLook {
  readonly snow: number; readonly colourBleed: number; readonly ghostOffset: number;
  readonly ghostStrength: number; readonly scanlines: number; readonly colourWash: number;
  readonly vignette: number; readonly rollRate: number; readonly staticShare: number;
  readonly hissLevel: number; readonly figureRate: number; readonly blur: number;
  readonly desaturation: number; readonly dimming: number; readonly grain: number;
  readonly testCard: boolean;
}

export const TV_MAX: { readonly [K in Exclude<keyof TvLook, 'testCard'>]: number };
export function tvLook(reading: SignalReading, calm: boolean): TvLook;
```

`tvLook` reads only `reading.signal` (clamped, NaN as 100) and derives the stage with `stageForSignal`, so an inconsistent `stage` field cannot change the result. Each quantity is `TV_MAX[q] × curveAt(curve, signal)`. In calm mode the Animated_Quantities (`snow`, `ghostStrength`, `rollRate`, `staticShare`, `figureRate`) are 0 and the calm curves are used for `blur`, `desaturation`, `dimming` and `grain`. `testCard` is `stage === 5`. T0 to T3 below are `STAGE_THRESHOLDS[0..3]` (80, 60, 40, 20).

| Quantity | Max | Unit and how it is drawn | Knots, normal (signal: fraction) | Calm |
|---|---|---|---|---|
| `snow` | 1 | Opacity factor of the snow layer; drawn opacity is 0.7 × `snow` | T0: 0, T1: 0.15, T2: 0.35, 30: 0.65, T3: 0.8, 0: 0.9 | 0 |
| `colourBleed` | 1 | Chroma offset as a fraction of 0.6 % of the Picture_Canvas width (about 4 px at 640) | T0: 0, T1: 0.3, T2: 0.6, T3: 0.85, 0: 1 | same |
| `ghostOffset` | 0.03 | Fraction of Screen width the ghost is shifted right | T1: 0, T2: 0.5, T3: 0.8, 0: 1 | same |
| `ghostStrength` | 0.5 | Opacity of the ghost copy | T1: 0, T2: 0.5, T3: 0.8, 0: 1 | 0 |
| `scanlines` | 1 | Opacity factor; dark line opacity is 0.35 × `scanlines` | T0: 0, T1: 0.2, T2: 0.6, T3: 0.85, 0: 1 | same |
| `colourWash` | 1 | 0 = true colours; 1 = saturation × 0.3 and whites multiplied by (0.94, 1, 0.86) | T1: 0, T2: 0.5, T3: 0.75, 0: 0.9 | same |
| `vignette` | 1 | Opacity of the curved-glass layer; corner radius 6 % × `vignette` of the shorter side | T0: 0, T1: 0.5, T2: 0.7, T3: 0.85, 0: 1 | same |
| `rollRate` | 6 | Rolls per minute | T2: 0, T3: 0.5, 0: 1 | 0 |
| `staticShare` | 1 | Fraction of time full static covers the picture | 25: 0, 15: 0.5, 5: 0.8, 0: 0.9 | 0 |
| `hissLevel` | 1 | Hiss loudness before volume scaling (see Hiss) | T2: 0, T3: 0.6, 0: 1 | same |
| `figureRate` | 2 | Figure appearances per minute | T3: 0, 10: 0.5, 0: 1 | 0 |
| `blur` | 1 | Fraction of 4 CSS px blur | always 0 | T0: 0, T1: 0.25, T2: 0.45, T3: 0.65, 0: 0.8 |
| `desaturation` | 1 | Fraction of full greyscale | always 0 | T0: 0, T1: 0.2, T2: 0.45, T3: 0.7, 0: 0.9 |
| `dimming` | 1 | Brightness is 1 − 0.6 × `dimming` | T2: 0, T3: 0.25, 0: 0.4 | T0: 0, T1: 0.1, T2: 0.25, T3: 0.45, 0: 0.6 |
| `grain` | 1 | Opacity factor of the fixed grain texture; drawn opacity is 0.35 × `grain` | always 0 | T0: 0, T1: 0.25, T2: 0.4, T3: 0.55, 0: 0.7 |
| `testCard` | flag | Test_Card shown | stage 5 | stage 5 |

How the tables meet the stage rules (all checked by Property 6):

- Stage 1: `snow`, `colourBleed`, `scanlines` and `vignette` start at 80. Ghost, roll, static and hiss are 0 at 60 and above (Requirement 3.1).
- Stage 2: `ghostStrength`, `ghostOffset` and `colourWash` start at 60; roll and hiss are 0 at 40 and above (3.2).
- Stage 3: `rollRate` and `hissLevel` start at 40. Snow climbs fastest just below 40: `snow(50)` is 0.25, `snow(40)` is 0.35, `snow(30)` is 0.65 and `snow(20)` is 0.8, so heavy snow at 30 is 2.6 times the stage-2 level at 50 and above 0.6 everywhere at or below 30 (3.3). Drawn snow opacity is 0.7 × `snow`, so about 0.175 at 50, 0.455 at 30 and at most 0.63 at 0; that stays below `STATIC_SNOW_OPACITY` (0.9) used under full static. The Noise_Luminance_Cap is a property of each Noise_Frame's pixels and does not change; a higher layer opacity is constant within a stage, so it adds no flashing (7.3, 7.4). The steepest snow slope is 0.03 of maximum per point, between 40 and 30.
- Stage 4: `staticShare` is 0 at 25 and above, 0.5 at 15, 0.8 at 5 and 0.9 at 0, so it is at most 0.9 above 0 (3.4). `figureRate` is 0 at 20 and above (3.5).
- The steepest slope is `staticShare` between 25 and 15, 0.05 of maximum per point, half the Continuity_Step.
- Adjacent Stage_Midpoints differ by at least 0.15 of maximum: 90 to 70 in `vignette` (0 to 0.25), 70 to 50 in `vignette` (0.25 to 0.6), 50 to 30 in `snow` (0.25 to 0.65), in `hissLevel` (0 to 0.3) and in calm `desaturation` (0.325 to 0.575), 30 to 10 in `snow` (0.65 to 0.85), in `staticShare` (0 to 0.65) and in calm `desaturation` (0.575 to 0.8), 10 to 0 in `testCard` (Requirement 2.4).
- In calm mode `vignette` falls strictly from 80 down to 0, so any two signals in different stages differ in a Static_Quantity (Requirement 5.5); calm `blur`, `desaturation`, `dimming` and `grain` are all above 0 below 80 (5.6).

### phone/look.ts: the Phone_Look

```ts
export interface PhoneLook {
  readonly bars: 0 | 1 | 2 | 3 | 4 | 5;
  readonly pixelation: number; readonly monochrome: number; readonly revealMs: number;
  readonly postDelayMs: number; readonly searchingShare: number; readonly blur: number;
  readonly desaturation: number; readonly dimming: number; readonly grain: number;
  readonly noService: boolean;
}

export const PHONE_MAX: { readonly [K in 'pixelation' | 'monochrome' | 'revealMs' | 'searchingShare' | 'blur' | 'desaturation' | 'dimming' | 'grain']: number };
export function phoneLook(reading: SignalReading, calm: boolean): PhoneLook;
export function blockSizePx(pixelation: number): number; // 0 when pixelation is 0, else 2 + round(10 × pixelation)
```

`bars` is `5 − stage` (Requirement 2.5); `noService` is `stage === 5` (2.6). In calm mode `revealMs` and `searchingShare` are 0 and the calm curves are used for `blur`, `desaturation`, `dimming` and `grain`.

| Quantity | Max | Unit and how it is drawn | Knots, normal | Calm |
|---|---|---|---|---|
| `bars` | 5 | Filled reception bars | 5 − stage | same |
| `pixelation` | 1 | Block size `blockSizePx` = 2 + round(10 × `pixelation`) CSS px, so 2 to 12 px | T1: 0, T2: 0.3, T3: 0.7, 0: 1 | same |
| `monochrome` | 1 | Opacity of the LCD palette layer | T2: 0, 30: 0.8, T3: 0.9, 0: 1 | same |
| `revealMs` | 3000 | Milliseconds an image takes to uncover | T0: 0, T1: 0.4, T2: 0.6, T3: 0.8, 0: 1 | 0 |
| `postDelayMs` | 0 | Delayed posts are left out | always 0 | 0 |
| `searchingShare` | 1 | Fraction of time the Searching_Panel shows | T3: 0, 10: 0.4, 0: 0.6 | 0 |
| `blur` | 1 | Fraction of 3 CSS px blur | always 0 | T0: 0, T1: 0.2, T2: 0.35, T3: 0.5, 0: 0.6 |
| `desaturation` | 1 | Fraction of full greyscale | always 0 | T0: 0, T1: 0.15, T2: 0.3, T3: 0.45, 0: 0.6 |
| `dimming` | 1 | Brightness is 1 − 0.6 × `dimming` | always 0 | T0: 0, T1: 0.15, T2: 0.3, T3: 0.5, 0: 0.8 |
| `grain` | 1 | Opacity factor of the fixed grain; drawn 0.35 × `grain` | always 0 | T0: 0, T1: 0.25, T2: 0.4, T3: 0.55, 0: 0.7 |
| `noService` | flag | No_Service_Panel shown | stage 5 | stage 5 |

`revealMs` (0.4 to 1 of 3000 ms) satisfies Requirement 4.1; `pixelation` is 0 at 60 and above (4.2); `monochrome` is 0 at 40 and above, starts just below 40 (0.08 at 39, 0.4 at 35) and reaches 0.8 at 30, then 0.9 at 20 and 1 at 0, so the shift to the LCD palette is clearly visible by the middle of stage 3 (4.3). Its slope from 40 to 30, 0.08 per point, is the steepest in this table and within the Continuity_Step. `monochrome` also separates the midpoints 50 and 30 (0 to 0.8); `searchingShare` starts at 20 (4.4). Every pair of adjacent stages differs in `bars`, in both modes (2.4, 5.5). Calm `dimming` rises to 0.5 at 20 and 0.8 at 0, which is the "stronger dimming" of calm stage 4.

### shared/displayed.ts and shared/antenna-controller.ts

```ts
export const SLEW_RATE = 50;        // signal points per second
export const BURST_ONSET_RATE = 400; // signal points per second
export const EASE_MS = 2000;

/** Moves `previous` towards `target` by at most rate × elapsed. */
export function slewSignal(previous: number, target: number, elapsedMs: number, ratePerSecond: number): number;

export interface AntennaController {
  readonly antenna: AntennaState;                                   // from the engine
  readonly burst: { readonly startMs: number; readonly endMs: number } | null; // the latest non-zero Burst
}
export type AntennaPhase = 'idle' | 'burst' | 'ease';

export function startAntenna(): AntennaController;                  // antenna: newVisit(), burst: null
export function useControl(c: AntennaController, nowMs: number): AntennaController;
export function antennaPhase(c: AntennaController, nowMs: number): AntennaPhase;
export function targetSignal(c: AntennaController, liveSignal: number, nowMs: number): number;
```

- `slewSignal` sanitises its inputs (non-finite or negative elapsed counts as 0, signals clamped to 0..100) and returns `previous + clamp(target − previous, −step, +step)` with `step = rate × elapsed / 1000`. The result is always between `previous` and `target` (Requirement 8.4).
- `useControl`: if a Burst is running (`startMs ≤ now < endMs`), the use is ignored and the controller is returned unchanged (Requirement 9.2). Otherwise it calls `useAntenna(c.antenna)`, stores the returned state, and if `burstMs > 0` records `{ startMs: now, endMs: now + burstMs }` (9.1). A zero-length result leaves `burst` as it was, so a running Ease_Back carries on and the picture is not cleared.
- `antennaPhase` is `burst` while `startMs ≤ now < endMs`, `ease` while `endMs ≤ now < endMs + EASE_MS`, and `idle` otherwise.
- `targetSignal` is 100 during `burst` (9.3); during `ease` it is `100 − (100 − live) × (now − endMs) / EASE_MS`, a straight line from 100 at the Burst end to the live signal at the end of the Ease_Back (9.5); otherwise the live signal (8.3). The live signal is read at each frame, so if the live signal moves during the Ease_Back the line ends where the live signal is.

Times are the renderer's frame timestamps and event timestamps (`performance.now()` based, monotonic), passed in as numbers (Requirement 9.12). Burst lengths come only from `useAntenna`, which halves on each counted use, and uses during a Burst are not counted, so each non-zero Burst is strictly shorter than the one before (9.6).

### shared/effects-model.ts

```ts
export interface EffectsModel {
  readonly antenna: AntennaController;
  readonly displayed: { readonly signal: number; readonly atMs: number } | null; // null before the first frame
}

export interface ModelFrame {
  readonly model: EffectsModel;
  readonly reading: SignalReading;     // the Displayed_Reading
  readonly phase: AntennaPhase;
  readonly showControl: boolean;
  readonly idle: boolean;
}

export function startModel(): EffectsModel;
export function modelFrame(model: EffectsModel, live: SignalReading, nowMs: number): ModelFrame;
export function modelUse(model: EffectsModel, nowMs: number): EffectsModel;
```

`modelFrame` computes the target with `targetSignal`, picks the rate (`BURST_ONSET_RATE` while the phase is `burst`, `SLEW_RATE` otherwise; Requirement 8.2), slews from the previous displayed signal over the time since the previous frame, and builds the reading with `readingForSignal`. On the first frame the displayed signal starts at the live signal. Because the Reading_Source reports signal 100 until its first storage read resolves, a page opened at a low signal fades into its stage over up to 2 seconds, like a set warming up.

From 250 ms after a Burst starts until it ends, the displayed signal is 100: any previous value is at least 0 and the onset rate covers 100 points in 250 ms (Requirement 9.4).

- `showControl` is `live.stage ≥ 1 || phase !== 'idle'` (Requirement 10.5, 20.1).
- `idle` is `live.stage === 0 && reading.stage === 0 && phase === 'idle'` (12.6, 20.2, 25.5).

### shared/schedule.ts

```ts
export function hash32(seed: number, a: number, b?: number): number; // integer mix, 0..2^32-1
export function unit(seed: number, a: number, b?: number): number;   // hash32 / 2^32, in [0, 1)

export const MIN_RUN_MS = 500;

/** Static and Searching_Panel: showing a `share` of the time, in runs of at least MIN_RUN_MS. */
export function dutySchedule(seed: number, share: number, nowMs: number, basePeriodMs: number): boolean;

/** Roll: null when not rolling, else progress 0..1 through the roll. */
export function rollSchedule(seed: number, rollsPerMinute: number, nowMs: number): number | null;

/** Figure: whether the figure shows in the static at this time. */
export function figureSchedule(seed: number, perMinute: number, nowMs: number): boolean;

export const NOISE_TICK_MS = 84;
export function noiseTick(nowMs: number): number; // floor(nowMs / NOISE_TICK_MS)
```

Each Schedule is a pure function of its arguments; it returns "not showing" for a parameter of 0, a non-finite time or a non-finite parameter (Requirement 6.1, 6.2, 6.4). Times below 0 are treated as 0.

**dutySchedule.** Let `m = min(share, 1 − share)`. The slot length is `P = max(basePeriodMs, MIN_RUN_MS / m)`, so each slot's shorter part is at least `MIN_RUN_MS`. Slot `k = floor(t / P)` is split into a showing part of `share × P` and a hidden part of `(1 − share) × P`; the bit `hash32(seed, k) & 1` decides whether the showing part comes first or last. Neighbouring slots can only merge runs, never shorten them, so every run lasts at least 500 ms and at most 3 changes fall in any 1000 ms window (6.3). Each whole slot shows exactly `share × P`. A window covers whole slots plus at most two partial slots at its ends, and a partial slot's showing time differs from `share` × its covered length by at most the slot's shorter part, which is at most `max(0.5 × basePeriodMs, MIN_RUN_MS)`. For the static (`basePeriodMs` 2000) that is 1000 ms per end, so over any 60 000 ms window the showing fraction is within 2000 / 60 000 ≈ 0.034 of `staticShare` (6.6). The Searching_Panel has no such accuracy requirement. A `share` of 1 shows always and a `share` of 0 never. The static uses `basePeriodMs` 2000, so at stage 4 the picture breaks through for a few hundred milliseconds every couple of seconds; the Searching_Panel uses 6000, so it stays up for several seconds at a time.

**rollSchedule.** The slot length is `S = 60 000 / rollsPerMinute` (at least 10 000 ms at the maximum of 6). A roll lasts `ROLL_MS = 1400` and starts at offset `unit(seed, k) × (S − ROLL_MS − MIN_RUN_MS)` in slot `k`. Rolls never overlap and at least 500 ms separates them, so a roll causes 2 changes, at least 1000 ms apart.

**figureSchedule.** Slots are `FIGURE_SLOT_MS = 30 000` long. Slot `k` holds one figure if `unit(seed, k, 1) < perMinute / 2`, starting at `unit(seed, k, 2) × (FIGURE_SLOT_MS − 15 250)` and lasting `FIGURE_MS = 250`. Any two figures are therefore at least 15 000 ms apart, and each lasts 250 ms (Requirement 6.7). The renderer shows the figure only while the static or the Sign_Off static is fully up, in TV mode, outside Calm_Mode.

**noiseTick.** A new Noise_Frame is drawn only when `noiseTick(t)` changes. Ticks 84 ms apart give at most 12 changes in any closed 1000 ms window, since 12 × 84 = 1008 > 1000 (Requirement 7.3).

### shared/flash-guard.ts

```ts
export const GUARD_GAP_MS = 500;
export const FADE_MS = 300;

export interface FlashGuard { readonly shown: boolean; readonly changedAtMs: number | null; }

export function startGuard(shown?: boolean): FlashGuard;                       // changedAtMs null
export function guardStep(g: FlashGuard, wanted: boolean, nowMs: number): FlashGuard;
export function fadeOpacity(g: FlashGuard, nowMs: number, fadeMs: number): number; // 0..1
```

`guardStep` returns `g` unchanged when `wanted === g.shown`, or when the last change was less than `GUARD_GAP_MS` ago; otherwise it returns `{ shown: wanted, changedAtMs: nowMs }`. `fadeOpacity` ramps linearly from the old to the new value over `fadeMs` after `changedAtMs`. Every Full_Frame_Element has its own guard: the static, the Searching_Panel, the No_Service_Panel, the Sign_Off slate and the Test_Card. Whatever its cause, a change of any of these elements is at least 500 ms after the previous one and is drawn over 300 ms (Requirement 7.1, 7.2); the calm Test_Card fades in over 1000 ms (5.9). A guard that is held back only defers the change, so the element reaches the wanted state within 500 ms once the wish stays stable.

The roll is a Full_Frame_Element that moves instead of fading. Its schedule spaces changes at least 1000 ms apart, and its offset eases in and out (see Roll), so it never cuts.

### shared/noise.ts

```ts
export const NOISE_GREY_MIN = 56;  // sRGB code, relative luminance ≈ 0.040
export const NOISE_GREY_MAX = 150; // sRGB code, relative luminance ≈ 0.305
export const NOISE_LUMINANCE_CAP = 0.3;
export const NOISE_MAX_WIDTH = 320;
export const NOISE_MAX_HEIGHT = 180;

export function mulberry32(seed: number): () => number; // seeded PRNG, [0, 1)

export interface FigureMask { readonly cx: number; readonly cy: number; readonly scale: number; }

export function noiseFrame(seed: number, index: number, width: number, height: number,
  figure: FigureMask | null): Uint8ClampedArray; // RGBA, width × height clamped to the maximums
```

Each pixel is grey (R = G = B), so snow is monochrome (Requirement 3.7). A pixel is `lo + (hi − lo) × v`, where `v` mixes 70 % fresh PRNG value with 30 % of the left neighbour's `v`. The mixing smears the grain slightly along the scan line, as analog snow does, and keeps every value inside [lo, hi]. The two codes give a luminance range of about 0.265, under the 0.3 cap (7.4). Alpha is 255.

The figure is our own procedural shape: a soft ellipse head over rounded shoulders, with two darker eye hollows. Inside the mask `v` is pulled 25 % towards 1, and inside the eyes 40 % towards 0, so the figure is drawn only with grey levels already in the frame (7.6). It sits off-centre and is subtle enough to doubt.

### shared/colour.ts and shared/palette.ts

```ts
export interface Rgb { readonly r: number; readonly g: number; readonly b: number; } // 0..255
export function relativeLuminance(c: Rgb): number;    // WCAG 2
export function toHsl(c: Rgb): { h: number; s: number; l: number };
export function isSaturatedRed(c: Rgb): boolean;      // hue in [330, 360) ∪ [0, 30], s > 0.6

export const TV_PALETTE: { readonly [name: string]: Rgb };        // phosphor white, blanking, slate, static backing, antenna metals, focus ring
export const LCD_PALETTE: { readonly dark: Rgb; readonly mid: Rgb; readonly light: Rgb; readonly pale: Rgb };
export const TEST_CARD_PALETTE: { readonly [name: string]: Rgb };
export const ALL_COLOURS: readonly Rgb[];             // every colour the Effects define
```

The LCD palette is a flat green-grey: `dark` #2B3326, `mid` #56634A, `light` #95A282, `pale` #C4CCAE. The TV phosphor white is #F2F5DC (warm, slightly green); the blanking bar is #101210; the Sign_Off slate is #15181A; the static backing is the mid noise grey #676767. The Test_Card palette is muted (HSL saturation at most 0.5): teal, ochre, slate blue, moss, plum, sand and a brick tone at hue 12° with saturation 0.45. Every colour any renderer uses, including CSS colours and the gradient stops of the vignette and scanlines, comes from `ALL_COLOURS`, so a property test can check that none is Saturated_Red (Requirement 7.5, 17.5).

### shared/bitmap-font.ts and shared/messages.ts

```ts
export const GLYPH_HEIGHT = 9; // 7 rows of cap height + 2 rows of descender

export interface Glyph { readonly width: number; readonly rows: readonly string[]; } // GLYPH_HEIGHT strings of '#' and '.'
export const GLYPHS: ReadonlyMap<string, Glyph>;
export const REPLACEMENT_GLYPH: Glyph; // a hollow box

export interface TextBitmap { readonly width: number; readonly height: number; readonly bits: Uint8Array; } // 1 = on
export function textBitmap(text: string, spacing?: number): TextBitmap;

export const SEARCHING = 'Searching for network…';
export const NO_SERVICE = 'No Service';
export const SIGN_OFF_LINES = ["THAT'S ALL FOR TONIGHT", 'GOODNIGHT'] as const;
export const TEST_CARD_CAPTION = 'PLEASE STAND BY';
export const MESSAGES: readonly string[]; // every Message above
```

The glyph table is data in code: printable ASCII from space to `~`, plus `…`. Glyphs are 1 to 5 pixels wide on a 9-row grid, in the chunky style of a 1990s phone display. `textBitmap` iterates over code points, uses `REPLACEMENT_GLYPH` for any character with no glyph, and never throws (Requirement 23.4). It joins glyphs with one blank column. Renderers paint the bitmap into a small canvas of their own with `fillRect` per pixel and show it scaled by an integer factor with `image-rendering: pixelated`, so the type stays hard-edged. No font file or web font is loaded (23.5). The module has no DOM import, so the popup and the try-it page can reuse it (23.6).

### shared/hiss-gain.ts

```ts
export const HISS_MAX = 0.3;
export interface HissInput { readonly hissLevel: number; readonly volume: number; readonly muted: boolean; readonly paused: boolean; readonly muteSetting: boolean; readonly visible: boolean; }
export function hissGain(input: HissInput): number;
```

The gain is 0 when `muted`, `paused`, `muteSetting` is set or the page is not `visible`. Otherwise it is `HISS_MAX × clamp01(hissLevel) × clamp01(volume)`, with non-finite values counted as 0. The result is never above `volume`, since `HISS_MAX × hissLevel ≤ 0.3` (Requirement 18.3–18.5).

### shared/layout.ts

```ts
export interface Box { readonly left: number; readonly top: number; readonly width: number; readonly height: number; }
export function intersects(a: Box, b: Box): boolean;               // positive-area overlap
export function containRect(box: Box, mediaWidth: number, mediaHeight: number): Box; // object-fit: contain
export function placeAntenna(screen: Box, controls: readonly Box[], size: number): Box | null;
export function placeIndicator(anchor: Box, navs: readonly Box[], viewport: Box, w: number, h: number): Box | null;
export function cutAround(area: Box, avoid: readonly Box[]): Box;  // largest rectangle left after cutting each avoid box away
export function viewportScreenBox(viewport: Box, masthead: Box | null, guide: Box | null): Box;
```

- `placeAntenna` tries, in order, the top-right and top-left corners of the Screen with an 8 px margin, then the same corners just below the lowest control box that touches the top edge. It returns the first candidate inside the Screen that overlaps no control box, or `null` (the control is then not shown) (Requirement 10.6).
- `placeIndicator` places a `w × h` box (40 × 20) at the anchor's top right with an 8 px margin, inside the viewport. If it overlaps a navigation box, it moves below that box. It returns `null` only if no position avoids every navigation box (20.3).
- `cutAround` shrinks the area, for each overlapping box, by the one side (top, bottom, left or right) that keeps the most area. The result overlaps no avoid box and may be empty. The phone feed layers and panels use it, so no Navigation_Element is covered (13.1, 22.4). Amended by device-frame Requirement 5.3: the Effects_Hook passes no boxes to avoid, so through the hook the feed layers and panels cover the whole Device Screen.
- `viewportScreenBox` starts with the viewport, moves its top below the masthead (or to 56 px if no masthead is found) and its left past the side guide (Requirement 16.3). Amended by device-frame Requirement 5.1: the Effects_Hook no longer uses it; it passes the Device Screen instead.
- **No negative zero** (Requirement 11.7). Every box field returned by these functions, and by the other box and geometry helpers in `src/content/` (`phoneFeedArea` in `phone/renderer.ts`, `fitViewportScreen` and `snapBox` in `tv/renderer.ts`, `antennaPlacement` in `tv/antenna-control.ts`, `indicatorPlacement` in `phone/indicator.ts`, `revealCoverBox`, and `panelLayout`, `searchingPanelLayout` and `calmLabelBox` in `phone/panels.ts`), is never −0. Snapping with `Math.ceil`, `Math.floor` or `Math.round` of a small negative value, or `0 * -1`, gives −0, which `toEqual(0)`-style checks reject. Each helper passes its results through one shared `noNegZero(v)` (`v === 0 ? 0 : v`, in `layout.ts`) before returning. The operator's test run failed three tests on this: `phoneFeedArea` "is the feed box when it lies in the viewport and nothing overlaps it" and "clips a long feed to the viewport" (top −0), and `fitViewportScreen` "moves every edge inwards to whole device pixels" (−0).

### shared/selectors.ts: the Selector_Module

```ts
export interface Candidate { readonly box: Box; readonly connected: boolean; }
export function pickLargestVisible<T extends Candidate>(candidates: readonly T[], viewport: Box): T | null;

export interface YouTubeElements { readonly player: HTMLElement; readonly video: HTMLVideoElement; readonly videoContainer: HTMLElement | null; readonly controls: readonly HTMLElement[]; }
export function findYouTubePlayer(doc: Document, surface: 'watch' | 'shorts'): YouTubeElements | null;
export function findYouTubeChrome(doc: Document): { readonly masthead: HTMLElement | null; readonly guide: HTMLElement | null };
export function findFeed(doc: Document, site: 'x' | 'instagram'): HTMLElement | null;
export function findNavigation(doc: Document, site: 'x' | 'instagram'): readonly HTMLElement[];
export function findFeedImages(feed: HTMLElement): readonly HTMLImageElement[];
```

Selectors are tried in order; the first match that is connected and has a non-empty box wins (Requirement 14.2). Videos are picked with `pickLargestVisible`, which takes the largest box area inside the viewport (14.3). Every function catches its own errors and returns `null` or an empty list, with no console output (14.4).

| Element | Selectors, in order |
|---|---|
| Watch player | `#movie_player`, `ytd-player .html5-video-player`, `.html5-video-player` |
| Shorts player | `ytd-reel-video-renderer[is-active] .html5-video-player`, `#shorts-player`, the `.html5-video-player` holding the largest visible video |
| Video | `video.html5-main-video` inside the player, then any `video` inside the player, by largest visible box |
| Video container | `.html5-video-container` inside the player |
| Player_Controls | `.ytp-chrome-bottom`, `.ytp-chrome-top`, `.ytp-paid-content-overlay`, `.ytp-ce-element` (end screen) inside the player |
| Masthead | `#masthead-container`, `ytd-masthead` |
| Side guide | `tp-yt-app-drawer#guide[opened]`, `ytd-mini-guide-renderer` (only when visible) |
| X feed | `[data-testid="primaryColumn"]`, `main[role="main"] section[role="region"]`, `main[role="main"]` |
| X navigation | `header[role="banner"]`, `nav[role="navigation"]`, `[data-testid="BottomBar"]` |
| Instagram feed | `main[role="main"] > div`, `main[role="main"]`, `main` |
| Instagram navigation | `nav`, `div[role="navigation"]`, `[role="tablist"]` at the viewport edge |
| Feed images | `img` inside the feed whose box is at least 64 × 64 CSS px |

The selector strings and the YouTube stacking constant (below) live in this module only, so a markup change is a one-file fix.

### shared/renderer-types.ts

```ts
export interface FrameInput {
  readonly reading: SignalReading;   // the Displayed_Reading at this frame
  readonly calm: boolean;
  readonly muteSound: boolean;
  readonly showControl: boolean;
  readonly idle: boolean;
}

export interface RenderEnv {
  requestFrame(cb: (nowMs: number) => void): number;
  cancelFrame(id: number): void;
  isVisible(): boolean;
  onVisibilityChange(listener: () => void): () => void;
  viewport(): Box;
}

export interface TvRendererOptions {
  readonly mount: HTMLElement;
  readonly picture: HTMLVideoElement | HTMLCanvasElement | null; // null: Viewport_Screen treatment
  readonly insertAfter?: Element | null;     // place the Shadow_Host right after this child of mount
  readonly screen?: () => Box | null;        // Viewport_Screen box, in viewport coordinates
  readonly avoid: () => readonly Box[];      // Player_Controls boxes, for the antenna
  readonly frame: (nowMs: number) => FrameInput;
  readonly onUse: (nowMs: number) => void;
  readonly seed: number;
  readonly env: RenderEnv;
}

export interface PhoneRendererOptions {
  readonly mount: HTMLElement;               // where the fixed Shadow_Host is added (document.documentElement)
  readonly feed: HTMLElement | null;         // any scrolling element
  readonly images: (feed: HTMLElement) => readonly HTMLImageElement[];
  readonly avoid: () => readonly Box[];      // Navigation_Element boxes
  readonly frame: (nowMs: number) => FrameInput;
  readonly onUse: (nowMs: number) => void;
  readonly seed: number;
  readonly env: RenderEnv;
}

export interface RendererHandle { wake(): void; destroy(): void; }
```

The renderers receive the Displayed_Reading, Calm_Flag and mute setting through `frame`, called once per animation frame, and report control uses through `onUse` (Requirement 11.1, 11.2). The try-it page supplies its own `frame` from a slider. `wake` restarts the animation loop after it stopped at idle. `destroy` is idempotent: it cancels the pending frame, removes every listener and observer, detaches the Shadow_Host and closes the `AudioContext` (11.6).

### Shared rendering rules (shared/dom.ts, both renderers)

- **One Shadow_Host per renderer.** It is an undefined custom element (`<bad-reception-tv>` or `<bad-reception-phone>`), so no host rule written for `div` matches it. It gets an inline style setting `all: initial`, its position, `pointer-events: none` and `contain: layout style`, and an open shadow root. Its styles come from one `CSSStyleSheet` adopted by the shadow root (Requirement 12.1, 12.4, 12.7). It carries no `opacity`, `filter` or `mask`, so backdrop layers inside it can see the page.
- **Every node** is made with `createElement` or `createElementNS`, and text is set only through `textContent`, so Trusted Types never fires (12.3).
- **Every element** except the two controls has `pointer-events: none` and sits inside a wrapper with `aria-hidden="true"`. The controls are siblings of that wrapper (10.8, 12.5). This still holds for the renderers; the Device's Frame_Strips and Off_Air_Cover take pointer events (amended by device-frame Requirement 4.3 and 6.2).
- **Attach on demand.** The Shadow_Host is attached when a frame is not idle and detached when a frame is idle (12.6). The animation loop stops at idle and while the document is hidden, and restarts on `wake()` or on becoming visible (25.2–25.5).
- **Read, then write.** Each frame first reads every box it needs (`getBoundingClientRect` of the picture, feed, images and avoid elements), then writes styles and draws only to its own nodes, so layout is calculated once per frame.
- **Errors.** Every frame callback and every event handler runs inside a guard. A throw destroys the renderer and reports to the hook through a callback, which then destroys every renderer for the page and mounts none until the next page load. Nothing is logged (14.7).
- **Host events.** The Effects add only passive listeners to host nodes and to `window`, and never call `preventDefault`, `stopPropagation` or `stopImmediatePropagation` on them (13.4). The one exception is events whose target is one of our own controls. Pointer, click and key events on the Antenna_Control and the Raise_Phone_Control stop propagating at the control, so dragging the antenna does not also toggle YouTube's play/pause and Space on a focused control does not reach YouTube's keyboard shortcuts. Those events are the extension's own, not host page events. Amended by device-frame Requirement 7: while Blocked, the Device's Input_Filter (`src/content/shared/device.ts`) stops host input in the capture phase; the renderers are unchanged.
- **Never block.** The Effects never pause, seek, mute, change the volume or playback rate of, or call `focus()` on any element (10.7, 13.3). Overlays pass every pointer event through, so scrolling, links, forms and navigation keep working at every stage (13.2). Amended by device-frame Requirements 6 to 8: this holds for the renderers; at a Displayed_Signal of 0 with no Burst the Device blocks the site, pauses its playing media (resuming it when the block lifts) and leaves fullscreen.

### tv/renderer.ts and tv/picture.ts: the TV_Renderer

**Placement on the Player_Screen.** The Shadow_Host is inserted as the next sibling of the player's `.html5-video-container` (or appended to the player if there is none), with `position: absolute; inset: 0; z-index: 11`. YouTube's video container sits at z-index 10, and its captions and controls stack above 11, so the effects sit above the video and below the Player_Controls (Requirement 15.2). The browser check confirms these values on the live site, and the constant lives in `selectors.ts`. The player element is what YouTube makes fullscreen, so the effects follow it into fullscreen with no extra work (15.3). Each frame reads the video's box and `videoWidth`/`videoHeight`, and fits the picture layers to `containRect` of that box relative to the player, so resizes and fullscreen changes are followed within one frame (15.7).

**Placement on the Viewport_Screen.** The Shadow_Host is `position: fixed` and appended to `document.documentElement`. Each frame it is fitted to `screen()`, which is `viewportScreenBox` with the masthead and guide boxes (Requirement 16.3). Its z-index is 2000: above page content, below YouTube's masthead (2020) and popup menus (2200). Amended by device-frame Requirement 5.1: the Effects_Hook mounts it on every YouTube page with `screen` set to the Device Screen and z-index 2147483646, so it also covers the masthead and guide.

**Layers, bottom to top, inside the shadow root:**

1. *Picture_Canvas* (frame mode only): an opaque canvas covering the video's content box. Its internal width is `min(640, videoWidth)` and its height follows the video's aspect ratio (Requirement 15.4). It is scaled up by CSS with smoothing on, so it reads as soft analog resolution. A second, off-screen canvas of the same size holds the current clean frame.
2. *Wash layer* (fallback and viewport modes only): a `div` with `backdrop-filter: saturate(…) sepia(…) brightness(…) blur(…)` built from `colourWash`, `dimming` and, in calm mode, `blur` and `desaturation`. CSS filter functions in `backdrop-filter` need no SVG reference.
3. *Edge bleed* (fallback and viewport modes only): two strips at the left and right edges, each 3 % × `colourBleed` of the width, with `backdrop-filter: blur(2px) saturate(1.6)`, which smear colour at the edges the way a mistuned set does.
4. *Snow layer*: the Noise_Canvas (at most 320 × 180, Requirement 25.1) scaled to the Screen with `mix-blend-mode: screen`, at opacity `max(0.7 × snow, staticOpacity)`. In Calm_Mode this layer shows the fixed grain texture instead, at 0.35 × `grain`, and never redraws (Requirement 5.4).
5. *Static backing*: a flat `#676767` plate under the snow layer, at `staticOpacity` (the static guard's `fadeOpacity`). With the backing up and the snow layer at full opacity, the picture is fully replaced by static.
6. *Scanlines*: a `repeating-linear-gradient` of dark lines 1 CSS px tall every 3 CSS px (2 px every 4 in fullscreen above 1440 px wide), at 0.35 × `scanlines`. A faint horizontal phosphor tint of #F2F5DC at 0.04 × `scanlines` on the lit rows makes the lines read as phosphor rows rather than a mesh.
7. *Curved glass*: a `radial-gradient` from transparent at 55 % to #000 at 0.65 opacity at the corners, at `vignette` opacity. `border-radius` of 6 % × `vignette` of the shorter side is drawn as dark corner masks, so the corners round off like a tube face. A soft diagonal sheen (white at 0.035) across the top-left third suggests curved glass.
8. *Sign_Off slate* and *Test_Card*: full-Screen canvases drawn once per size, each at its guard's `fadeOpacity`.
9. *Antenna_Control*: a `button` outside the `aria-hidden` wrapper.

**The picture pipeline, once per animation frame in frame mode:**

1. If the video has no current frame (`readyState < 2`), has `mediaKeys` set, or `drawImage` throws, switch to the Frame_Fallback for this frame and retry on the next reading notification (Requirement 15.5).
2. Draw the video into the clean canvas at reduced resolution.
3. *Roll and tearing.* When `rollSchedule` returns a progress `p`, the vertical offset is `y = H × ease(p)`, where `ease` is a smoothstep that starts and ends slowly. The clean frame is drawn at `y` and again at `y − H − bar`, with the blanking bar (8 % of H, #101210) between the copies (Requirement 3.9). During a roll, and during the first 300 ms after the static falls away, the frame is drawn in 12 horizontal bands, each shifted by `hash`-chosen offsets up to 4 % of the width that grow towards the bar. This is the horizontal hold slipping, so the picture tears where it rolls. Tearing needs frames, so the Frame_Fallback leaves it out with the roll.
4. *Colour wash.* `ctx.filter = saturate(1 − 0.7 × colourWash) contrast(1 − 0.15 × colourWash) brightness(1 − 0.6 × dimming)` (plus `blur` and `grayscale` from the calm quantities in Calm_Mode) when drawing the frame onto the Picture_Canvas. A `multiply` fill of (255 − 15w, 255, 255 − 36w) for `w = colourWash` then pushes the whites warm and slightly green, towards the #F2F5DC phosphor white (3.6).
5. *Chroma bleed* without reading pixels: on a scratch canvas, the frame is multiplied by pure red; on the Picture_Canvas the frame is multiplied by cyan; the red copy is then added back with `lighter`, shifted right by `colourBleed × 0.006 × W` px. The red channel separates from green and blue and smears to one side at edges, as it does on a mistuned set. This colour comes from the video, not our palette.
6. *Ghost.* The clean frame is drawn again at `globalAlpha = ghostStrength`, shifted right by `ghostOffset × W` (Requirement 3.8). The faint offset double image is the multipath echo of a weak aerial.
7. *Edges stay clean* (Requirement 3.10, 3.11). Every shifted draw (the chroma red copy, the ghost and its echo, the tearing bands and the horizontal softening) is clipped to the Picture_Canvas rectangle `0, 0, W, H`, and no draw uses a negative or fractional vertical offset outside the roll. Where a shift leaves a strip along an edge with no shifted copy (the left `colourBleed × 0.006 × W` px of the red copy, the left `ghostOffset × W` px of the ghost, the ends of a tearing band), that strip is filled from the edge-extended source: the copy's first column (or row) is stretched across the strip, so every picture pixel gets all three channels and no red-free cyan strip can appear. The Picture_Canvas's CSS box is exactly the device-pixel-snapped Picture_Box, and the canvas's internal size is rounded so its scaled image covers that box with no gap row or column. The rounded-corner mask is drawn over the whole Screen box, snapped outwards to whole device pixels, and lies above every picture, fringe and snow layer, so the area outside the rounded corners shows only the mask colour, with no 1 px seam along the top, bottom, left or right edge. The operator saw a 1 px bright cyan line along the top edge and a short one down the left edge at signals 50 and 30 (stages 2 and 3, not stage 1). The likely causes, to be confirmed in the code: the cyan-multiplied frame showing where the shifted red copy does not reach; a canvas size rounded below the Screen box; or a corner mask that stops inside the edge. Whatever the cause, the rules in this step are what the fix must meet.

**Frame_Fallback** (frames cannot be drawn). The Picture_Canvas is hidden and the live video shows through. The wash, edge-bleed, snow, static, scanline and glass layers apply every TV_Look quantity except `ghostStrength`, `ghostOffset` and the roll (Requirement 15.6). Tearing goes with the roll because it needs frames.

**Viewport_Screen treatment** (no player on the page). The same overlay stack as the Frame_Fallback, over the content area. There is no Picture_Canvas and no Hiss (Requirement 16.2, 16.4). The Test_Card also appears here at stage 5, because the Viewport_Screen is the Screen on these pages (17.2).

**Noise drawing (shared/noise-layer.ts).** The Noise_Canvas is `min(320, ceil(screenWidth / 4))` wide with the Screen's aspect ratio, capped at 180 high. A pool of 6 frames is generated lazily, at most one per animation frame, from `noiseFrame(seed, i, …)`. On each `noiseTick` change, one pool frame chosen by `hash32(seed, tick)` is drawn with a seeded wrap-around offset, so the pool never visibly loops. That draw is the new Noise_Frame (Requirement 7.3). When the figure schedule is on and the static is fully up, the tick's frame is generated fresh with the FigureMask instead. Nothing is generated or drawn while the document is hidden (25.3).

**Sign_Off and Test_Card (tv/sign-off.ts, tv/test-card.ts).** `signOffAt(elapsedMs)` gives the phase. From 0 to 1000 ms the static is up (with the figure possible). From 1000 to 3500 ms the slate shows: a dark #15181A card with our own emblem (a dot with three widening arcs above it, a broadcast-wave mark of our own design) in phosphor white, and the two `SIGN_OFF_LINES` in the Bitmap_Font at 4× scale, centred. From 3500 ms on, the Test_Card shows, so the sequence lasts 3800 ms including the last fade (Requirement 17.1). The Sign_Off plays when the Displayed_Reading enters stage 5. If a renderer is created while the reading is already stage 5, for example after an in-page navigation, it goes straight to the Test_Card. In Calm_Mode there is no Sign_Off and the Test_Card fades in over 1000 ms (5.8, 5.9).

`testCardLayout(width, height)` returns rectangles, circles and text runs for an original card that copies no published pattern (17.4). It is a 4 × 3 grid of tiles inside a rounded frame. The tiles hold an eight-step grey wedge, five muted colour blocks from `TEST_CARD_PALETTE`, a line-pair resolution grating at three spacings, and a centre tile with a line drawing of a small TV set with rabbit ears. `TEST_CARD_CAPTION` is set below in the Bitmap_Font. The card avoids vertical full-height colour bars (the SMPTE/EBU look), any circle over a grid (the PM5544 look) and any photograph. The Test_Card covers the whole Screen but stays below the Player_Controls, and the video keeps playing with its audio untouched (17.2, 17.6). Amended by device-frame Requirements 5.1 and 8: on the Whole_Screen_Treatment the Test_Card covers the Player_Controls too, and while Blocked the Device pauses the video; the renderer itself still never touches it. Leaving stage 5 fades it out over 300 ms (17.3).

**Antenna_Control (tv/antenna-control.ts).** A 40 × 40 `button` with `aria-label="Adjust antenna"` (10.3), drawn with SVG: a dark rounded base (#22241F at 0.7 opacity), two telescopic rods at ±25° from the base and small ball tips in brushed grey (#A7AA9C). It is placed by `placeAntenna` at a top corner of the Screen, clear of the Player_Controls (10.6). `touch-action: none` lets a touch drag work. On `pointerdown` the button takes pointer capture and adds up the pointer's path; when the path reaches 12 CSS px, one use is reported (Requirement 9.10) and the gesture counts no more. In normal mode the rods follow the drag by up to 15° and spring back over 600 ms (the wobble); in Calm_Mode they stay still (5.8). A `click` with `detail === 0` (Enter or Space) counts one use (10.2). `:focus-visible` draws a 2 px #F2F5DC outline with a 2 px #101210 outer ring, visible on light and dark video (10.4). When `showControl` is false the button gets `hidden`, which also takes it out of the tab order (10.5).

**Hiss (tv/hiss.ts).** No `AudioContext` exists until the first trusted `pointerdown` or `keydown` on the page (`event.isTrusted`, a passive capture listener on `window`) (Requirement 18.2). Only TV mode with an `HTMLVideoElement` Picture_Source on the Player_Screen has Hiss (11.4, 16.4). The graph is a 2-second looping `AudioBuffer` of noise from `mulberry32(seed)`, a band-pass filter at 3 kHz with Q 0.7 (the tinny hiss of a small TV speaker), a `GainNode` and the destination. It never touches the video's own audio path (18.1). Each frame, and on the video's `volumechange`, `play`, `pause` and `ended` events, the gain target is `hissGain(…)` from `hissLevel`, `video.volume`, `video.muted`, `video.paused`, the mute setting and visibility, applied with `setTargetAtTime` at a 20 ms time constant (about 60 ms to settle) (18.7, 18.8). The mute setting arrives through `FrameInput.muteSound`, which the hook refreshes on every reading notification (26.6). While the document is hidden the gain goes to 0 and the context is suspended (18.6).

### phone/renderer.ts: the Phone_Renderer

**Placement.** One `position: fixed; inset: 0` Shadow_Host on `document.documentElement` (the try-it page passes its own container) (Requirement 19.1). Each frame reads the Feed_Region's box, intersects it with the viewport, and passes it through `cutAround` with the navigation boxes to get the *feed area*. All feed layers are absolutely positioned to the feed area, so they follow scrolling and resizing within one frame (19.4). Amended by device-frame Requirement 5.3 and 5.4: with the new `screen` option the box comes from `screen()` instead of the Feed_Region; the Effects_Hook passes the Device Screen and no navigation boxes, so the feed area is the whole Screen.

**Layers in the feed area, bottom to top:**

1. *Pixel layer*: `backdrop-filter: url(#br-pixelate)` while `pixelation > 0`.
2. *LCD layer*: `backdrop-filter: url(#br-lcd)` at opacity `monochrome` while `monochrome > 0`. Its backdrop already includes the pixel layer's output, so the two compose. **Renderer check:** at signal 30 with the pixel filter on, the operator saw the feed still in full colour, although `monochrome(30)` was already 0.53 with the old knots. So the opacity of the LCD layer may not be following `monochrome`. The implementer must find out why before relying on the new knots, for example: the LCD layer painted below the pixel layer, or in a separate stacking context whose backdrop does not include the feed; the opacity written to a wrapper (which would make the wrapper the Backdrop Root and cut the page out) instead of the LCD layer itself; the opacity written only on change from a stale value; the filter `<svg>` built after the layer, so the reference did not resolve when the style was set; or the layer box being empty. With the fix, the LCD layer's computed opacity equals `monochrome` on every frame, and the four-tone palette is clearly visible at signal 30.
3. *Calm layer*: `backdrop-filter: blur(…) grayscale(…) brightness(…)` from the calm quantities, plus the fixed grain texture at 0.35 × `grain`. This layer is empty in normal mode, except when it stands in as the Pixel_Fallback.
4. *Reveal covers*: one flat `div` per revealing image.
5. *Searching_Panel* and *No_Service_Panel*: full-area flat panels, each at its guard's `fadeOpacity`.

Then, outside the `aria-hidden` wrapper, the *Reception_Indicator* button and, in calm stage 4, the calm searching label.

**SVG filters (phone/filters.ts).** An `<svg width="0" height="0">` inside the shadow root holds two `<filter>` elements built with `createElementNS`, each with `color-interpolation-filters="sRGB"`, `x="0" y="0" width="100%" height="100%"` and `primitiveUnits="userSpaceOnUse"`:

- `br-pixelate`, for block size `b = blockSizePx(pixelation)`: `feFlood` of a 1 × 1 opaque sample at (⌊b/2⌋, ⌊b/2⌋), `feComposite` to a `b × b` tile, `feTile` across the region, `feComposite operator="in"` with the backdrop to keep one sample pixel per block, then `feMorphology operator="dilate" radius=b/2` to grow each sample into a solid block. The attributes are rewritten only when `b` changes, which happens at most 10 times across the whole range. The result is hard-edged blocks, the low-resolution look of an early phone screen.
- `br-lcd`: `feColorMatrix` to luminance in all channels (0.2126, 0.7152, 0.0722), then `feComponentTransfer type="discrete"` with four-step tables per channel that map dark to light onto `LCD_PALETTE` dark, mid, light and pale. The result is a flat four-tone green-grey LCD with no gradients (Requirement 4.7).

**Pixel filter and Pixel_Fallback.** `PIXEL_FILTER_ENABLED` is `true` in production. The operator verified the pixelate and LCD filters in Chromium 159 through the fixture; Chrome 120 was not checked, so the Pixel_Filter_Check at run time is the guard. At mount the renderer builds the filter `<svg>` in its shadow root first, then runs the check. The decision is the pure function

```ts
export interface PixelFilterFacts {
  readonly enabled: boolean;          // PIXEL_FILTER_ENABLED
  readonly override?: boolean;        // the fixture's pixelfilter=1|0; undefined in the content scripts
  readonly supportsBlur: boolean;     // CSS.supports('backdrop-filter', 'blur(1px)')
  readonly supportsUrl: boolean;      // CSS.supports('backdrop-filter', 'url(#br-pixelate)')
  readonly filtersResolve: boolean;   // both ids resolve to SVG <filter> elements in the shadow root
}
export function pixelFilterDecision(facts: PixelFilterFacts): boolean;
```

`pixelFilterDecision` is true exactly when `override` is not `false`, `enabled || override === true`, and `supportsBlur`, `supportsUrl` and `filtersResolve` are all true. `pixelFilterUsable(root, override?)` gathers the facts: the two `CSS.supports` calls, and `root.getElementById('br-pixelate')` and `root.getElementById('br-lcd')` each returning an element whose `namespaceURI` is the SVG namespace and whose `localName` is `filter`. A missing `CSS` global, a missing element or any throw counts as false, so it never throws (Requirement 19.6, 19.7). If the decision is false, the renderer removes the filter `<svg>`, the pixel and LCD layers are not created, and the calm layer is filled from `phoneLook(reading, true)`'s `blur`, `desaturation`, `dimming` and `grain` instead, in normal mode too (19.3). The stages stay distinct through the bars and those calm quantities.

Limit of the check: it proves that the browser parses a filter reference in `backdrop-filter` and that the reference can resolve in the shadow root. It cannot prove that the browser paints the filter. A Chrome version that parses the reference but does not paint it would show stages 2 and 3 with no pixelation or LCD palette (bars, reveal covers and panels still show). Rendering on Chrome 120 is still for the operator to confirm when that version is available.

**Reception_Indicator / Raise_Phone_Control (phone/indicator.ts).** A `button` with `aria-label="Raise phone"` (10.3), 40 × 20 CSS px: a flat #C4CCAE plate with a 1 px #2B3326 border and no radius or shadow. Inside are 5 bars, 4 px wide with a 2 px gap, 4, 7, 10, 13 and 16 px tall, bottom-aligned. Filled bars are solid #2B3326 and empty bars are 1 px #2B3326 outlines (Requirement 20.4, 4.5). It is placed by `placeIndicator` at the top right of the feed area, or of the viewport when there is no Feed_Region, clear of the navigation (20.3). A `click`, from a tap, a mouse or Enter/Space, reports one use (9.11, 10.2). In normal mode the plate steps up 2 px for 300 ms as the phone is "raised"; in Calm_Mode it does not move. `:focus-visible` draws a 2 px #2B3326 outline offset 2 px, with a #C4CCAE ring between it and the plate (10.4). It is `hidden` when `showControl` is false, so stage 0 draws nothing (20.2).

**Panels (phone/panels.ts).** Both panels start with an opaque flat #C4CCAE fill of the whole feed area (the `cutAround` feed area), with every element given an explicit CSS `left`, `top`, `width` and `height` from the layout and `display: block`, so nothing is sized by its content, by `line-height` or by an inline canvas's baseline gap (the Shadow_Host has `all: initial`). The text is a Bitmap_Font canvas painted at 1× and shown at an integer scale with `image-rendering: pixelated`.

- *Searching_Panel* (Requirement 22.5–22.7). The operator saw a thin pale strip about 16 px tall across the feed at signal 10, with the lettering taller than the strip and the bars floating above it. The panel is instead: the full-feed-area fill, and centred in it a bordered inner panel, a flat #C4CCAE plate with a #2B3326 border (2 CSS px at scale 2 or 3, 1 CSS px at scale 1). The inner panel holds the content bitmap from `stackPanelBitmap`: the static one-bar signal glyph row, a gap of 3 bitmap pixels, then `SEARCHING`. The pure `searchingPanelLayout(feedArea, dpr)` picks the scale `s`: 3 on feed areas at least 360 px wide, else 2, then lower while the inner panel does not fit inside the feed area with an 8 px margin, down to 1. The inner panel's content box is the bitmap's width × `s` by height × `s`; the padding is 4 × `s` CSS px on every side; the border goes outside the padding. The inner panel is centred in the feed area and snapped to whole device pixels, and the content box is snapped inside it, so the glyph row and the Message never overflow it. If the inner panel does not fit at scale 1, the layout returns no inner panel and only the fill shows.
- *No_Service_Panel*. The operator found it good: the full-feed-area fill with the No Service glyph row and `NO_SERVICE` centred, at the same integer scales. It keeps that look, with the same rule that the glyph row and the Message lie inside the feed area.

The Searching_Panel shows when `dutySchedule(seed, searchingShare, t, 6000)` says so and `noService` is false (Requirement 22.1). The No_Service_Panel shows while `noService` is true (22.2). Each panel passes through its own Flash_Guard. In calm stage 4, instead of the panel, a 24 px tall #C4CCAE label with "Searching for network…" at 2× sits to the left of the indicator (5.7). If the label does not fit to the left without overlapping navigation, it goes below the indicator.

**Image reveal (phone/reveal.ts).**

```ts
export const REVEAL_ROW_PX = 4;
export function revealCoverPx(imageHeight: number, elapsedMs: number, revealMs: number): number; // cover height in px
export interface RevealTracker { readonly seen: ReadonlySet<number>; readonly active: ReadonlyMap<number, number>; } // key -> start ms
export function noteVisible(t: RevealTracker, key: number, nowMs: number, revealMs: number, bigEnough: boolean): RevealTracker;
export function pruneDone(t: RevealTracker, nowMs: number, revealMs: number): RevealTracker;
```

`revealCoverPx` uncovers in whole rows of `max(4, ceil(h / 40))` px from the top, so the cover's top edge steps down the image line by line and the cover is gone at `revealMs`. An image starts a reveal only the first time it is seen with `revealMs > 0` and a box of at least 64 × 64; every image seen is remembered, so each element is revealed at most once per Visit (Requirement 21.1, 21.2). The DOM side gives each image element a numeric key through a `WeakMap`, finds images with `findFeedImages` (passed in as `images`) when a `MutationObserver` on the feed reports added nodes, and watches them with an `IntersectionObserver`. Both observers only read (21.4). Each cover is a flat #C4CCAE `div` placed over the image's box each frame and clipped to the feed area, with its height from `revealCoverPx` (21.3). It is the grey placeholder of a phone loading a picture over a slow connection. At most 24 covers are active at once. If `revealMs` drops to 0, for example during a Burst, every cover is removed at once.

### Delayed posts: left out

The design leaves out the stage-2 delayed posts, and `phoneLook` returns `postDelayMs` as 0 (Requirement 21.5, 21.6). The reasons:

- X and Instagram feeds are virtualised: posts are added and removed as the user scrolls, and scrolling back re-creates old posts as new elements. An added `article` element does not mean a new post. Telling new posts from recycled ones would mean reading post ids out of host markup, which is the kind of selector the extension cannot keep working.
- The effect has to come from an overlay, because the Effects may not delay, hide or move host nodes. An overlay can only paint over a post that is already laid out and visible. To read as "not arrived yet" it has to be an opaque panel in the page's own background colour, which differs by theme and would have to be read from host styles. Otherwise it looks like a broken overlay, not a late post.
- The feed keeps scrolling under the cover, so a cover that tracks a post moves with it. It never reads as "the post appears later in its slot", which is what real late arrival looks like.

Stage 2 stays clearly distinct without it: 3 bars, and the whole feed area turning into hard-edged blocks.

### shared/calm.ts and mount.ts: the Effects_Hook

```ts
export function calmFlag(prefersReducedMotion: boolean, calmEffects: boolean): boolean; // a || b
export const mountEffects: EffectsHook; // same signature as before
```

`mountEffects(mode, source)`:

1. Chooses `seed` from `crypto.getRandomValues` (Requirement 6.5), and creates the Effects_Model with `startModel()`, which starts the Visit with `newVisit` (9.8). The model lives as long as the content script, so in-page navigation does not start a new Visit.
2. Subscribes to the Reading_Source (26.3). On each notification, which arrives every 250 ms while the page is visible:
   - stores the live reading;
   - recomputes the Calm_Flag from a `matchMedia('(prefers-reduced-motion: reduce)')` query, which also has a `change` listener, and from `source.settings().calmEffects` (5.1, 5.2);
   - stores `muteEffectsSound`;
   - reads `source.classification()`. While its intent is `untracked`, every renderer is destroyed and none is mounted (26.4);
   - works out the wanted Screen: for `tv`, the Player_Screen on `watch` and `shorts` and the Viewport_Screen elsewhere; for `phone`, the Feed_Region (26.1, 26.2, 15.1, 16.1, 19.1). Amended by device-frame Requirements 4 and 5: the hook also mounts the Device, fits the Viewport_Screen treatment (`tv`) or the feed layers (`phone`) to the Device Screen on every page, keeps the player renderer underneath on `watch` and `shorts`, and passes `showControl: false` to the renderers while the window frame is on;
   - if the wanted Screen kind changed, the found element left the document, or a needed element is missing and at least 1000 ms have passed since the last lookup, it looks the elements up again with the Selector_Module and rebuilds the renderer (14.5, 14.6). On `watch` and `shorts` with no player found, it shows nothing and keeps looking;
   - calls `wake()` on the current renderer.
3. Gives each renderer a `frame(t)` that runs `modelFrame(model, live, t)` and returns `{ reading, calm, muteSound, showControl, idle }`, and an `onUse(t)` that runs `modelUse` and wakes the renderer.
4. Returns a cleanup that unsubscribes, removes the media-query listener, and destroys every renderer. A second call does nothing (26.5).

The hook keeps the `EffectsHook` signature, and the two content-script entries keep calling `startContentScript` unchanged (26.7). The found elements are a discriminated union on `key` (the YouTube player elements or the feed elements); code that reads `feed` or `player` narrows on `key` first, so `tsc` in strict mode accepts it.

### Lint changes (eslint.config.js)

- A block for the pure modules (`curve`, `reading`, `displayed`, `antenna-controller`, `effects-model`, `schedule`, `flash-guard`, `noise`, `colour`, `palette`, `bitmap-font`, `messages`, `hiss-gain`, `layout`, `calm`, `tv/look`, `tv/roll`, `tv/sign-off`, `tv/test-card`, `phone/look`, `phone/reveal`). It forbids the globals `chrome`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance` and `crypto`, the properties `Date.now`, `performance.now` and `Math.random`, and imports of DOM-using content modules (Requirement 27.1, 27.2).
- A block for `src/content/tv/**` and `src/content/phone/**` (renderer files). It forbids imports matching `**/platform/**`, `**/intent/**` and `**/shared/selectors` and the `chrome` global (27.3). The existing `src/**` rule already forbids `chrome` outside `src/platform/`.

## Data Models

| Name | Shape | Notes |
|---|---|---|
| TvLook | 15 numbers + `testCard` | Every number in 0..`TV_MAX[q]`; built from `reading.signal` only |
| PhoneLook | `bars` 0..5, 9 numbers, `noService` | Every number in 0..`PHONE_MAX[q]`; `postDelayMs` always 0 |
| Knot / Curve | `{ signal, fraction }[]` | Signals strictly falling, fractions rising, slopes ≤ 0.1 |
| EffectsModel | `{ antenna: AntennaController, displayed: { signal, atMs } \| null }` | Per content script; plain data |
| AntennaController | `{ antenna: AntennaState, burst: { startMs, endMs } \| null }` | Wraps the engine's `AntennaState` |
| FlashGuard | `{ shown, changedAtMs }` | One per Full_Frame_Element per renderer |
| FrameInput | `{ reading, calm, muteSound, showControl, idle }` | What a renderer gets each frame |
| Box | `{ left, top, width, height }` | CSS px, viewport coordinates unless stated |
| Noise frame | `Uint8ClampedArray` RGBA, ≤ 320 × 180 | Grey pixels, luminance range ≤ 0.3 |
| Glyph / TextBitmap | rows of `#`/`.`; `{ width, height: 9, bits }` | Pure data |
| RevealTracker | `{ seen: Set<key>, active: Map<key, startMs> }` | Keys from a `WeakMap<Element, number>` on the DOM side |
| Seed | 32-bit unsigned integer | New on every mount of the Effects_Hook |

Nothing in this spec is stored. The Effects read the Stored_State only through the Reading_Source, and never write it.

## Correctness Properties

A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.

Unless stated otherwise: "any reading" means `readingForSignal(s)` for any `s` in 0..100, and also readings whose `stage` field does not match the signal; "both modes" means the Calm_Flag false and true; "fraction" means a quantity divided by its maximum (`TV_MAX` or `PHONE_MAX`), with `postDelayMs` (maximum 0) checked to be exactly 0; "any Seed" means any 32-bit unsigned integer; times are any finite numbers of milliseconds, including negative values. Every property runs in Node with no DOM or Chrome.

### Property 1: Stage 0 is untouched

For any signal from 80 to 100 and both modes, every Continuous_Quantity of `tvLook` and of `phoneLook` is exactly 0, `testCard` and `noService` are false and `bars` is 5. For any live and displayed readings that are both stage 0 and any antenna controller whose phase is `idle`, `modelFrame` reports `idle` true and `showControl` false.

**Validates: Requirements 1.5, 1.6, 12.6, 20.2, 25.5**

### Property 2: Looks are total, in range and deterministic

For any reading and both modes, `tvLook` and `phoneLook` return without throwing; every Continuous_Quantity is a finite number from 0 to its maximum; `bars` is an integer from 0 to 5; `postDelayMs` is 0; calling again with an equal reading gives an equal Look; the reading passed in is not changed; and the Look for a reading equals the Look for `readingForSignal(reading.signal)`, so only the signal matters.

**Validates: Requirements 1.1, 1.2, 1.4, 21.6**

### Property 3: A worse signal never looks better

For any signals `a > b` and both modes, every Continuous_Quantity of the Look for `b` is at least the same quantity for `a`; `bars` for `b` is at most `bars` for `a`; `testCard` and `noService` true for `a` imply true for `b`.

**Validates: Requirements 2.1, 2.2**

### Property 4: Looks change gradually, across stage boundaries too

For any signals `a` and `b` from 0 to 100 and both modes, every Continuous_Quantity's fraction for `a` and for `b` differs by at most `0.1 × |a − b|` (plus 1e-9 for rounding). The generator puts `a` and `b` on either side of each threshold in `STAGE_THRESHOLDS` and of 0 in at least a quarter of runs.

**Validates: Requirements 2.3**

### Property 5: Each stage's signature appears where the brief puts it

For any signal `s` and normal mode: `snow` and `colourBleed` are above 0 when `s < 80`; `ghostStrength`, `ghostOffset`, `rollRate`, `staticShare` and `hissLevel` are 0 when `s ≥ 60`; `ghostStrength`, `ghostOffset`, `scanlines` and `colourWash` are above 0 when `s < 60`; `rollRate` and `hissLevel` are 0 when `s ≥ 40` and above 0 when `s < 40`; `staticShare` is 0 when `s ≥ 25`, at least 0.5 when `s ≤ 15`, at least 0.8 when `s ≤ 5` and at most 0.95 when `s > 0`; `figureRate` is 0 when `s ≥ 20`; `revealMs` is above 0 when `s < 80`; `searchingShare` is 0 when `s ≥ 20` and above 0 when `s < 20`. `snow` at 30 is at least 2.5 times `snow` at 50, and `snow` is at least 0.6 when `s ≤ 30`. In both modes: `pixelation` is 0 when `s ≥ 60` and above 0 below; `monochrome` is 0 when `s ≥ 40`, above 0 below and at least 0.8 when `s ≤ 30`; `bars` is `5 − stageForSignal(s)`; `testCard` and `noService` are true exactly when `stageForSignal(s)` is 5.

**Validates: Requirements 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 4.1, 4.2, 4.3, 4.4**

### Property 6: Calm mode is still and stays legible

For any reading with the Calm_Flag true, every Animated_Quantity (TV `snow`, `ghostStrength`, `rollRate`, `staticShare`, `figureRate`; phone `revealMs`, `postDelayMs`, `searchingShare`) is 0. For any two signals in different stages, the calm Looks differ in at least one Static_Quantity. For any signal in stages 1 to 4, at least one of the calm TV `blur`, `desaturation`, `dimming` and `grain` is above 0.

**Validates: Requirements 5.3, 5.5, 5.6, 5.8**

### Property 7: Schedules are deterministic, quiet at zero and slow

For any Seed, any parameter within its stated range and any times, `dutySchedule`, `rollSchedule` and `figureSchedule` return the same answer for the same arguments, and return "not showing" at every time when the parameter is 0. For any start time `t`, sampling each Schedule over `[t, t + 1000]` at every run boundary it defines (computed from the slot arithmetic, not by fixed-step sampling) finds at most 3 changes between showing and not showing. Every showing or hidden run of `dutySchedule` lasts at least 500 ms (except where `share` is 0 or 1), and every roll lasts 1400 ms.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 3.9**

### Property 8: The Flash_Guard keeps every full-frame change slow and faded

For any starting guard, any sequence of wanted states and any non-decreasing times, the times at which `guardStep` changes `shown` are at least 500 ms apart, so any closed 1000 ms window holds at most 3 changes. `fadeOpacity` stays in 0..1, moves monotonically from the old value to the new one, changes by at most `elapsed / fadeMs` between any two times, and reaches the new value exactly `fadeMs` after the change. If the wanted state stays the same for 500 ms, `shown` equals it by the end.

**Validates: Requirements 7.1, 7.2, 5.9, 17.3**

### Property 9: Static covers the share of time the Look asks for

For any Seed, any `staticShare` from 0 to 1 and any window start `t`, the total time `dutySchedule(seed, share, ·, 2000)` shows during `[t, t + 60 000)`, computed exactly from the run boundaries, divided by 60 000, is within 0.05 of `share`.

**Validates: Requirements 6.6**

### Property 10: The figure is brief and rare

For any Seed, any `figureRate` from 0 to 2 and any window, every showing run of `figureSchedule` lasts at most 250 ms, and the start times of any two runs are at least 15 000 ms apart, so any 15 000 ms window holds at most one figure.

**Validates: Requirements 6.7**

### Property 11: Noise stays dim, grey, small and slow

For any Seed, frame index, width and height (including 0, negative and oversized values) and with or without a FigureMask, `noiseFrame` returns at most 320 × 180 pixels; every pixel has R = G = B and alpha 255; and the difference between the largest and smallest Relative_Luminance of its pixels is at most 0.3, so a figure is drawn only with grey levels from the frame's own range. For any start time `t`, `noiseTick` takes at most 13 distinct values on `[t, t + 1000]`, so at most 12 new Noise_Frames are drawn in that window.

**Validates: Requirements 3.7, 7.3, 7.4, 7.6, 25.1**

### Property 12: The roll moves the picture and does not strobe it

For any picture height `H > 0` and any roll progress `p` from 0 to 1, `rollGeometry(p, H)` gives an offset from 0 to `H + bar` that never decreases as `p` grows, is 0 at `p = 0` and `H + bar` at `p = 1`, and a blanking bar no taller than `0.1 × H`. For any picture with mean Relative_Luminance `m` in 0..1 and the bar's luminance `b`, the mean luminance of the rolled Screen differs from `m` by at most `0.1 × |m − b| ≤ 0.2`.

**Validates: Requirements 3.9, 7.7**

### Property 13: The Displayed_Reading follows its target at a bounded rate

For any previous signal, target, elapsed time (including negative and non-finite values) and rate, `slewSignal` returns a signal from 0 to 100 that lies between the (clamped) previous signal and target inclusive, and differs from the previous signal by at most `rate × max(0, elapsed) / 1000`. For any sequence of live readings and frame times with no antenna use, the displayed signal never moves faster than 50 points per second and the displayed `stage` and `stageProgress` equal `readingForSignal` of the displayed signal.

**Validates: Requirements 8.1, 8.3, 8.4**

### Property 14: An antenna Burst gives a clear picture, then eases back

For any live readings, any frame times at most 100 ms apart and any use at time `u` that starts a Burst of length `L`: `targetSignal` is 100 for every time in `[u, u + L)`; `modelFrame` gives a displayed signal of 100, so stage 0, for every frame time in `[u + 250, u + L)`; for every time `t` in `[u + L, u + L + 2000)` the target is `100 − (100 − live) × (t − u − L) / 2000`; and from `u + L + 2000` on, the target is the live signal. While the phase is `burst`, the displayed signal never moves away from 100.

**Validates: Requirements 8.2, 9.3, 9.4, 9.5**

### Property 15: Bursts shrink and never touch the signal

For any sequence of control uses at non-decreasing times in one Visit, starting from `startAntenna()`: a use while a Burst is running leaves the controller unchanged; every other use advances the engine's `AntennaState` exactly as `useAntenna` does; every Burst with a non-zero length is strictly shorter than the Burst before it; and the controller's functions take and return no Stored_State and no live signal value other than the one passed in, so the same live reading passed before and after any uses is unchanged.

**Validates: Requirements 9.1, 9.2, 9.6, 9.7**

### Property 16: The control shows exactly when it is useful

For any live reading, previous model and frame time, `modelFrame`'s `showControl` is true exactly when the live stage is at least 1 or the antenna phase is `burst` or `ease`, and `idle` is true exactly when the live and displayed stages are both 0 and the phase is `idle`.

**Validates: Requirements 10.5, 12.6, 20.1, 20.2, 25.5**

### Property 17: Hiss is never louder than the picture and silent when it should be

For any `hissLevel`, volume, muted, paused, mute-setting and visibility values (including non-finite and out-of-range numbers), `hissGain` is a finite number from 0 to `min(volume clamped to 0..1, 0.3 × hissLevel clamped to 0..1)`; it is 0 whenever the picture is muted or paused, the mute setting is on or the page is hidden; and otherwise it equals `0.3 × hissLevel × volume` for in-range values.

**Validates: Requirements 18.3, 18.4, 18.5, 18.6**

### Property 18: The bitmap font covers every message and never fails

For every Message in `MESSAGES`, every code point has a glyph in `GLYPHS`. For any string, including unpaired surrogates, emoji and control characters, `textBitmap` returns without throwing a bitmap of height `GLYPH_HEIGHT` whose width is the sum of its glyph widths plus the spacing, uses `REPLACEMENT_GLYPH` for exactly the code points with no glyph, and gives the same bits for the same string. Every glyph has exactly `GLYPH_HEIGHT` rows of equal length made only of `#` and `.`.

**Validates: Requirements 23.1, 23.2, 23.3, 23.4**

### Property 19: No colour we define is saturated red

For every colour in `ALL_COLOURS`, and every colour in `testCardLayout(w, h)` for any size `w × h` from 1 × 1 to 7680 × 4320, `isSaturatedRed` is false. For any RGB colour, `isSaturatedRed` is true exactly when its HSL hue is from 330° to 30° and its saturation is above 0.6. Every text run in any `testCardLayout` is one of `MESSAGES`.

**Validates: Requirements 7.5, 17.5, 24.1**

### Property 20: Controls, indicator and panels stay clear of the site's own controls

For any Screen box, any list of control boxes and any size, `placeAntenna` returns `null` or a box inside the Screen that overlaps no control box. For any anchor box, navigation boxes and viewport, `placeIndicator` returns `null` or a box no larger than 64 × 24 inside the viewport that overlaps no navigation box. For any area and boxes to avoid, `cutAround` returns a box inside the area that overlaps none of them. For any viewport and optional masthead and guide boxes, `viewportScreenBox` overlaps neither box and, when the masthead is missing, starts at least 56 px from the top of the viewport. For any inputs, including boxes at or straddling 0 and device pixel ratios from 0.5 to 4, no field of a box returned by these functions or by `phoneFeedArea`, `fitViewportScreen` or `searchingPanelLayout` is −0 (`Object.is(v, -0)` is false). For any feed area and device pixel ratio, `searchingPanelLayout` returns either no inner panel, exactly when the inner panel does not fit at scale 1, or an inner panel that lies inside the feed area, is centred in it to within one device pixel, uses an integer scale from 1 to 3, and contains the scaled glyph-row-and-Message box with at least 4 × scale CSS px of padding on every side.

**Validates: Requirements 10.6, 11.7, 13.1, 16.3, 20.3, 22.4, 22.5, 22.6, 22.7**

### Property 21: The largest visible video wins

For any list of candidates with random boxes and connected flags and any viewport, `pickLargestVisible` returns `null` exactly when no candidate is connected with a non-empty box; otherwise it returns a connected, non-empty candidate whose box area inside the viewport is at least that of every other connected, non-empty candidate, choosing the earliest in the list on a tie.

**Validates: Requirements 14.2, 14.3**

### Property 22: Images uncover top down, row by row, once

For any image height from 64 to 4000 px, any `revealMs` from 1 to 3000 and any elapsed times, `revealCoverPx` is `h` at elapsed 0, 0 from `revealMs` on, never grows as elapsed grows, and is always `h` minus a whole number of rows, each row at least 4 px. For any sequence of `noteVisible` calls with any keys, times and sizes, each key enters `active` at most once in the Visit; a key that was seen while `revealMs` was 0 or the image was smaller than 64 × 64 never enters `active`; and a key whose reveal finished never re-enters it.

**Validates: Requirements 21.1, 21.2**

## Error Handling

| Problem | Behaviour |
|---|---|
| Signal NaN, infinite or out of range in a Look_Function, `slewSignal` or `readingForSignal` | NaN counts as 100; others are clamped to 0..100; nothing throws (Requirement 1.4) |
| Reading whose `stage` does not match its `signal` | Ignored; the Look follows the signal (Property 2) |
| Non-finite time or parameter in a Schedule | "Not showing" (Requirement 6.4) |
| Elapsed time negative or non-finite in the slew | Counts as 0; the displayed signal stays where it is |
| Intent `untracked` | Every renderer destroyed; nothing drawn (Requirement 26.4) |
| Player, video or Feed_Region not found | No renderer for it (the phone shows only the Reception_Indicator); look again at most every 1000 ms on reading notifications; no error, no console output (Requirement 14.4, 14.6, 19.5) |
| Found element leaves the document, or the Classification changes | Looked up again on the next reading notification (within 250 ms) and the renderer is rebuilt; the Visit and the Displayed_Reading carry on (Requirement 14.5) |
| Video has no frame, has `mediaKeys`, or `drawImage` throws | Frame_Fallback; frames retried on the next reading notification (Requirement 15.5) |
| Pixel_Filter_Check fails (`backdrop-filter` without `blur()` or `url()` support, a filter id that does not resolve in the shadow root, a missing `CSS` global, a throw, or the fixture override set to off) | Pixel_Fallback: calm blur, desaturation, dimming and grain stand in for pixelation and the LCD palette (Requirement 19.3, 19.7) |
| No placement for the antenna clear of the Player_Controls | Antenna_Control not shown for that frame; the picture effects still draw (Requirement 10.6) |
| No trusted gesture yet, or `AudioContext` creation fails | No Hiss; everything else unchanged (Requirement 18.2) |
| A character with no glyph | `REPLACEMENT_GLYPH` (Requirement 23.4) |
| Any throw inside a frame callback or event handler | That page's renderers are destroyed, no renderer is mounted until the next page load, nothing is logged, no uncaught error (Requirement 14.7) |
| Extension context invalidated | `startContentScript` runs the hook's cleanup, which unsubscribes and destroys every renderer (Requirement 26.5) |
| Document hidden | No animation frame, no drawing, no Noise_Frame, Hiss gain 0 and the audio context suspended; the Reading_Source stops notifying, so the hook does no lookups (Requirement 18.6, 25.3) |

No pure function in this spec throws: `tvLook`, `phoneLook`, `curveAt`, `readingForSignal`, `slewSignal`, the antenna and model functions, the Schedules, `guardStep`, `fadeOpacity`, `noiseFrame`, `hissGain`, `textBitmap`, the colour functions and the layout functions are total over their declared argument types.

## Testing Strategy

- **Tools.** Vitest in the Node environment and fast-check, at least 200 runs per property (`numRuns: 200`), the `PROPERTY_RUNS = 200` convention of the existing suites. No DOM library is added.
- **Property tests.** Each Correctness Property above is one test in a `*.property.test.ts` file under `tests/content/` (mirroring `src/content/`), titled with its number and the requirements it validates. Tag format in a comment above each test: **Feature: reception-effects, Property {number}: {property_text}**.
- **Arbitraries** in `tests/content/arbitraries.ts`: `signalArb` (uniform 0..100, plus the exact values 0, 20, 25, 40, 60, 80, 100, the Stage_Midpoints, the values 1e-9 either side of each threshold, NaN and ±Infinity for the total-function properties); `readingArb` (consistent readings from `readingForSignal`, plus readings with a mismatched `stage`); `seedArb` (`fc.integer({ min: 0, max: 2 ** 32 - 1 })`); `timeArb` (values in a 0..2^40 ms range plus negatives and non-finite values); `boxArb` and box lists; `wantedSequenceArb` (wanted states with non-decreasing times, including bursts of changes inside 100 ms); `useSequenceArb` (antenna uses at non-decreasing times, dense inside Bursts and Ease_Backs); `stringArb` (`fc.fullUnicodeString()` and `fc.string()` with lone surrogates).
- **Exact run boundaries.** The Schedule properties (7, 9, 10) do not sample at fixed steps. Each Schedule module exports the run boundaries it uses (`dutyRuns`, `rollRuns`, `figureRuns` for a time range), and the tests check those boundaries against the Schedule function at and between them, then count changes and showing time exactly.
- **Example tests** cover the finite cases: the Stage_Midpoint distinctness table in both modes (Requirement 2.4); `TV_MAX` and `PHONE_MAX` have a positive maximum for every numeric key except `postDelayMs` (1.3); every curve table passes the knot checks; `calmFlag`'s truth table (5.1); the calm grain texture is the same bytes on every draw (5.4); `signOffAt` puts the Test_Card at 3500 ms with the full sequence inside 2000 to 6000 ms, and in calm mode the hook skips it and uses a 1000 ms fade (17.1, 5.9); `startModel()` holds `newVisit()` (9.8); `containRect` for letterboxed and pillarboxed videos; the Picture_Canvas width is `min(640, videoWidth)` (15.4); `blockSizePx` steps from 2 to 12 px.
- **Source scans** (with `tests/source-scan.ts`) over `src/content/**`, apart from the existing shell files: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` or `new Function` (12.3); no `.focus(` (10.7); no `.pause(`, `.play(`, `.currentTime =`, `.volume =`, `.muted =` or `.playbackRate =` (13.3); `preventDefault`, `stopPropagation` and `stopImmediatePropagation` appear only in `tv/antenna-control.ts` and `phone/indicator.ts` (13.4); no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`, `@font-face`, `FontFace` or `url(http` (23.5, 24.4); no `localStorage` or `chrome.storage` (1.7); no `classList`, `setAttribute`, `style`, `remove()` or `replaceWith` applied to a value from `selectors.ts` (12.2); text set with `textContent` only from `messages.ts` constants (24.1, 24.2); renderer files import nothing from `platform/`, `intent/` or `shared/selectors` (11.3, 27.3); pure modules import no DOM-using module (27.1). The lint blocks above enforce the restricted globals (27.2). Amended by device-frame Testing Strategy: `shared/device.ts` is also allowed `.pause(`, `.play(`, `preventDefault` and `stopImmediatePropagation`, for the off-air block (device-frame Requirements 7 and 8).
- **Browser check (effects-artist agent, Chrome 120 and current Chrome).** Load the built extension and a local fixture page. The fixture is a page with a `<video>` from a local file, a `<canvas>` Picture_Source and a scrolling feed `div`, driven by a signal slider through the same `frame` interface the try-it page will use. Take screenshots at each Stage_Midpoint in normal and calm mode for TV (player, fullscreen, Frame_Fallback, Viewport_Screen) and phone. The check confirms:
  - each stage reads as the hardware in `effects-style.md`, and each is worse than the one before;
  - the YouTube stacking (`z-index` 11 after `.html5-video-container`) keeps every Player_Control above the effects;
  - the pixelate and LCD SVG filters render through `backdrop-filter: url(#…)` from inside the shadow root. Result: verified by the operator in Chromium 159 through the fixture; Chrome 120 not checked. `PIXEL_FILTER_ENABLED` is `true`, and the Pixel_Filter_Check guards versions where the filter reference is not supported. The finding is recorded in `docs/build-log.md`;
  - stage 0 is pixel-identical to the page with the extension disabled, compared by screenshot diff (amended by device-frame Requirement 4.4: inside the Device Screen; the frame is always drawn);
  - keyboard reach, names and focus outlines of both controls;
  - the antenna drag does not toggle play/pause;
  - Hiss starts only after a gesture and follows mute, pause and volume.
- **Performance check (manual, Chrome performance panel).** Record 10 s at stage 4 on a 1920 × 1080 YouTube watch page and check the average main-thread time per frame is at most 4 ms (Requirement 25.6). If the SVG backdrop filters cost too much while scrolling on the phone sites, set `PIXEL_FILTER_ENABLED` to `false`; that gives the Pixel_Fallback everywhere.
- **Example tests for the operator-verification fixes.** `pixelFilterDecision` over its truth table (each fact false on its own gives false; the override `false` forces false; the override `true` with `enabled` false and every support fact true gives true); `pixelFilterUsable` with a missing `CSS` global, a throwing `CSS.supports`, and a fake root whose ids are missing or resolve to a non-SVG element gives false; `PIXEL_FILTER_ENABLED` is `true`; `snow` at 50, 40, 30, 20 and 0 is 0.25, 0.35, 0.65, 0.8 and 0.9; `monochrome` at 39, 35, 30, 20 and 0 is 0.08, 0.4, 0.8, 0.9 and 1; the chroma, ghost and tearing draw plans in `tv/picture.ts` stay inside `0, 0, W, H` and fill every edge strip a shift leaves; the corner mask box covers the Screen box; `searchingPanelLayout` at a 600 px, a 340 px and a too-small feed area; the three negative-zero cases from the operator's run give +0.
- **The reviewer agent** checks the finished code against `accessibility.md`, the Manifest V3 rules and the product principles before the spec is closed.
