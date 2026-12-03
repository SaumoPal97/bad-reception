# Design Document

## Overview

The try-it page is a standalone web page in `src/demo/` that shows both modes of Bad Reception without the extension: an old television drawn in CSS showing our own late-night Broadcast, an old phone drawn in CSS showing an invented Sample_Feed, and one Signal_Slider that drives both. It runs the real code. The signal changes only through `advanceSignal`, stages come only from `stageForSignal`, readings only from `readingForSignal`, and the two Devices are drawn by the unchanged `mountTvRenderer` and `mountPhoneRenderer`, each fed by its own Effects_Model through `modelFrame` and `modelUse`, exactly as the content scripts feed them.

The work splits the same way as the reception-effects and popup specs, so every rule about what the page shows can be checked in plain Node tests:

1. **Pure decisions** (no DOM, Chrome, timer, clock or random source), all in `src/demo/`: the Options_Parser and Options_Formatter, the Playback_Function and the Playback_Clock step, the Page_Model, the Stage_Announcer, the Rule_Texts, the Scene_Model of the Broadcast, the Broadcast draw gate, the Sample_Post data, the Avatar and Feed_Photo geometry, the Page_Palette and the repository links. These are the Pure_Demo_Modules.
2. **Thin DOM** (`src/demo/`): a static `index.html` holding the text that must show without scripts, one stylesheet, and an entry module that builds the Devices and controls with `createElement`, runs one page frame loop, paints the Broadcast, the Avatars and the Feed_Photos with one shape painter, and mounts the two renderers.
3. **Build, check and deploy**: `scripts/demo.mjs` (the Demo_Build and the Demo_Server), `scripts/demo-check.mjs` (the Demo_Check) and `.github/workflows/pages.yml` (the Pages_Workflow). One small change outside `src/demo/`: `scripts/dist-check.mjs` exports its `FORBIDDEN_CODE` list, so the Demo_Check uses the same patterns instead of a copy.

Design decisions, following the reasoning already recorded in `requirements.md`:

- **One view per animation frame.** The page frame loop and both renderers' `frame` callbacks all ask one function, `viewFor(nowMs)`, for the page's view. It steps the Playback_Clock and builds the Page_Model only the first time it is called with a given rAF timestamp, and returns the cached view to every later caller with that timestamp. Every `requestAnimationFrame` callback of one frame receives the same timestamp, so the TV and the phone always draw from the same Live_Reading in the same frame, whichever loop runs first (Requirement 7.6, 7.8).
- **No timers at all.** Everything that waits (the 2000 ms wait for the Broadcast_Video, the Stage_Announcer's 1000 ms spacing, the Broadcast's draw cap, the Playback_Clock) is measured on rAF timestamps in the page frame loop. A hidden document gets no animation frames, and the shared `startFrameLoop` cancels its pending frame on `visibilitychange`, so a hidden page runs nothing (Requirement 19.2). The page calls no `setTimeout` or `setInterval`.
- **The engine decides the playback.** The Playback_Function computes every sample from the start of its phase with one `advanceSignal` call, never by summing steps, so sampling at any times gives the same values, and monotonicity follows from the engine's own guarantees. The durations are computed as `(100 × 60 000) / (rate × demoMultiplier)` in that order, so DEFAULT_CONFIG gives exactly 25 000 ms and 100 000 ms with no floating-point remainder (Requirement 8.7).
- **Static text in the HTML, checked against the code.** The headline, the explanation sentence, How_It_Works and the Install_Steps are written in `index.html`, so they show when scripts do not run (Requirement 16.9). At load the script writes `ruleTexts(DEFAULT_CONFIG)` and `decayNote(DEFAULT_CONFIG)` into their nodes through `textContent` (Requirement 4.2, 4.6), and a test asserts the static HTML already holds exactly that text, so the two cannot drift.
- **The `scripting` media feature chooses the headline.** Chrome 120 supports `@media (scripting: none)`. By default the `h1` is visually hidden and the Bitmap_Font headline canvas is shown; under `scripting: none` the `h1` is shown as plain text, and the drawn headline and the empty demonstration area are hidden. There is no flash of the plain headline while the module script loads.
- **The accessible name sits beside the picture, not around the antenna.** ARIA makes the children of `role="img"` presentational, so `role="img"` on the TV_Screen itself would hide the Antenna_Control, which the TV_Renderer adds inside the TV_Screen, from assistive technology (Requirement 16.1). The TV_Screen stays the Mount_Point; inside it a Screen_Label element (an empty `div` with `role="img"` and the accessible name "Television showing a late-night broadcast", filling the screen under the Shadow_Host) carries the name, and the Broadcast_Video is `aria-hidden`. Requirement 16.3 has been reworded to describe this element (see Decisions taken in design).
- **The phone renderer mounts inside the handset.** `mountPhoneRenderer` accepts a page container as `mount`. The page passes the Phone_Screen element, so the Raise_Phone_Control comes right after the Sample_Feed in the tab order (Requirement 16.1) instead of after the footer. Its Shadow_Host is `position: fixed`, so no ancestor may create a containing block or break the backdrop layers: the Device CSS uses no `transform`, `filter`, `perspective`, `contain`, `will-change`, `backdrop-filter`, `mask`, `mix-blend-mode` or `opacity` below 1 on any ancestor of either Mount_Point. The cabinet, glass and keypad are drawn with borders, `border-radius`, `box-shadow` and solid backgrounds only.
- **One shape painter.** The Scene_Model, the Avatar generator and the Feed_Photo generator return plain lists of shapes (rectangles, ellipses, polygons and Bitmap_Font text) with colours from the Page_Palette. One DOM module paints such a list on a Canvas 2D context. Every geometry and colour decision is therefore pure and property-tested, and the painter only renders.
- **The Demo_Check reuses the Dist_Check's list.** `scripts/dist-check.mjs` gains `export` on `FORBIDDEN_CODE`, with no behaviour change for the Build. The Demo_Check adds its own patterns for Chrome APIs, storage, URLs, fonts, inline scripts and the page policy (Requirement 2.6, 2.7).
- **REPO_URL is read from source text by the build script.** `scripts/demo.mjs` is a Node program and does not import TypeScript, so it reads `src/demo/links.ts` as text and extracts the one `export const REPO_URL = '…';` line with a strict pattern. A missing or malformed line, or an empty value, is a Demo_Check problem (Requirement 5.5).

## Architecture

```
.github/
  workflows/
    pages.yml             Pages_Workflow: test, lint, build:demo, deploy to GitHub Pages
package.json              add "build:demo" and "demo" scripts
.gitignore                add dist-demo/
eslint.config.js          ignore dist-demo/**; add the src/demo blocks (Requirement 21.2-21.4)
scripts/
  demo.mjs                Demo_Build; with --serve also the Demo_Server at 127.0.0.1:4174
  demo-check.mjs          Demo_Check: checkDemo(dir, repoUrl), readRepoUrl(source)
  demo-check.d.mts        types for the tests
  dist-check.mjs          export FORBIDDEN_CODE (the only change)
  dist-check.d.mts        declare FORBIDDEN_CODE
src/
  popup/
    try-it.ts             TRY_IT_URL (created here if the popup spec has not created it yet)
  demo/
    index.html            static page: CSP meta, icon link, headline, sentence, How_It_Works,
                          Install_Steps, noscript line, empty demo area; loads main.ts by src
    styles.css            the Devices in CSS, layout, calm rules, focus rings
    -- pure (the Pure_Demo_Modules) --
    options.ts            parseOptions, formatOptions, PageOptions, OPENING_SIGNAL
    playback.ts           playbackTimes, playbackAt, stepPlaybackClock, HOLD_MS, MAX_CLOCK_STEP_MS
    page-model.ts         pageModel, shownSignal, stageName, STAGE_NAMES, PageState, PageView
    announcer.ts          startStageAnnouncer, announceStage, STAGE_ANNOUNCE_INTERVAL_MS
    device-frame.ts       deviceFrame: one Device's FrameInput from modelFrame and the PageView
    rules.ts              ruleTexts, decayNote, decimalText
    scene.ts              sceneAt, BROADCAST_LOOP_MS, CALM_SCENE_MS, BROADCAST_SIZE, CAPTION
    draw-gate.ts          shouldDrawBroadcast, BROADCAST_MIN_INTERVAL_MS, STILL_REFRESH_MS
    shapes.ts             the Shape types (types only)
    feed-data.ts          SAMPLE_POSTS, SamplePost, PhotoKind
    avatar.ts             avatarShapes, hashHandle
    photo.ts              photoShapes, PHOTO_SIZE
    palette.ts            PAGE_PALETTE, PAGE_COLOURS, TEXT_PAIRS, FOCUS_PAIRS
    links.ts              REPO_URL, isRepoUrl, pagesUrlFor
    -- DOM --
    painter.ts            paintShapes: renders a shape list on a Canvas 2D context
    broadcast.ts          startBroadcast: Broadcast_Canvas, captureStream, Broadcast_Video
    feed.ts               buildSampleFeed: articles, Avatars and Feed_Photos as data: images
    page.ts               buildPage: Devices, Signal_Panel, switches, notes, Source_Link
    devices.ts            mountDevices: Effects_Models, Seeds, renderers, onUse, onError
    main.ts               entry: reads location, matchMedia, crypto; wires and starts everything
tests/
  demo/                   mirrors src/demo/; *.property.test.ts for the properties
  scripts/demo-check.test.ts
```

Dependency direction:

- The Pure_Demo_Modules depend only on each other, on `src/engine/` (`advanceSignal`, `sanitiseSignal`, `DEFAULT_CONFIG`, `SIGNAL_MIN`, `SIGNAL_MAX`, `stageForSignal` and types), and on the pure shared modules `src/content/shared/stages.ts`, `reading.ts`, `effects-model.ts`, `calm.ts`, `hiss-gain.ts`, `bitmap-font.ts`, `colour.ts` and `layout.ts` (types). They import no DOM-using content module such as `dom.ts` or a renderer (Requirement 21.1, 21.2).
- The DOM modules (`painter.ts`, `broadcast.ts`, `feed.ts`, `page.ts`, `devices.ts`, `main.ts`) may also import `src/content/shared/dom.ts` (`browserRenderEnv`, `startFrameLoop`, `createErrorGuard`, `createEl`, `setText`), `src/content/tv/renderer.ts` and `src/content/phone/renderer.ts`. Only `main.ts` reads `location`, `matchMedia` and `crypto`, and passes what it read to the others as arguments (Requirement 21.6).
- Nothing in `src/demo/` imports `src/platform/`, `src/background/`, `src/intent/`, `src/popup/` or `src/content/shared/selectors.ts`, or uses `chrome` (Requirement 21.3). The agreement between REPO_URL and TRY_IT_URL is checked by a test that imports both modules, not by code.

```mermaid
flowchart TD
  main[demo/main] --> page[demo/page]
  main --> devices[demo/devices]
  main --> broadcast[demo/broadcast]
  main --> feed[demo/feed]
  main --> options[demo/options]
  main --> pm[demo/page-model]
  main --> pb[demo/playback]
  main --> ann[demo/announcer]
  main --> gate[demo/draw-gate]
  main --> dom[content/shared/dom]
  devices --> tvr[content/tv/renderer]
  devices --> phr[content/phone/renderer]
  devices --> em[content/shared/effects-model]
  broadcast --> scene[demo/scene]
  broadcast --> painter[demo/painter]
  feed --> data[demo/feed-data]
  feed --> avatar[demo/avatar]
  feed --> photo[demo/photo]
  feed --> painter
  page --> rules[demo/rules]
  page --> links[demo/links]
  page --> font[content/shared/bitmap-font]
  painter --> font
  pm --> reading[content/shared/reading]
  pm --> stages[content/shared/stages]
  pm --> calm[content/shared/calm]
  pb --> engine[engine advanceSignal]
  rules --> engine
  scene --> palette[demo/palette]
  avatar --> palette
  photo --> palette
```

### One animation frame

```mermaid
sequenceDiagram
  participant B as Browser (rAF, timestamp T)
  participant L as Page frame loop
  participant V as viewFor(T)
  participant TV as TV_Renderer frame(T)
  participant PH as Phone_Renderer frame(T)
  B->>L: step(T)
  L->>V: viewFor(T)
  V->>V: first call at T: stepPlaybackClock, playbackAt, pageModel
  V-->>L: PageView
  L->>L: write slider, Stage_Name, status, notes (only on change); Stage_Announcer; Broadcast draw gate
  L->>TV: wake() and phone wake() when liveReading changed
  B->>TV: frame(T)
  TV->>V: viewFor(T) (cached)
  TV->>TV: modelFrame(tvModel, view.liveReading, T)
  B->>PH: frame(T)
  PH->>V: viewFor(T) (cached)
  PH->>PH: modelFrame(phoneModel, view.liveReading, T)
```

The renderers' frame loops and the page loop are separate `startFrameLoop` loops on the same `browserRenderEnv(window)`. Whichever runs first at timestamp T computes the view; the others reuse it.

### Playback

```mermaid
stateDiagram-v2
  [*] --> Stopped
  Stopped --> Drain: Decay_Button (signal := 100, clock := 0)
  Drain --> Hold: clock >= Drain_Duration
  Hold --> Refill: clock >= Drain_Duration + Hold_Duration
  Refill --> Stopped: clock >= Playback_Duration (phase done, signal := 100)
  Drain --> Stopped: Decay_Button "Stop" or slider input
  Hold --> Stopped: Decay_Button "Stop" or slider input
  Refill --> Stopped: Decay_Button "Stop" or slider input
```

## Components and Interfaces

### demo/options.ts: the Options_Parser and Options_Formatter

```ts
export type DisplayMode = 'both' | 'tv' | 'phone';

/** The options read from the URL. `signal` is a whole number 0..100 or null. */
export interface PageOptions {
  readonly signal: number | null;
  readonly calm: boolean;
  readonly mode: DisplayMode;
}

/** The signal the page opens at when the URL gives none: 45, stage 2 (Poor). */
export const OPENING_SIGNAL = 45;

/** The Signal_Grammar, anchored: optional sign, digits with optional fraction, or a bare fraction. */
export const SIGNAL_GRAMMAR = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

/**
 * Reads the Page_Options from a Query_String (the Options_Parser).
 *
 * Invariants:
 * - pure and total: never throws for any string, including lone surrogates, malformed
 *   percent escapes and very long digit runs; reads no DOM or `location`;
 * - accepts the string with or without one leading `?`; splits on `&`; each entry's
 *   name is the text before its first `=` and its value the text after it (the empty
 *   string when there is no `=`); name and value are each percent-decoded with
 *   `decodeURIComponent`, and a part that fails to decode is used as written; `+` is not
 *   turned into a space;
 * - for each of `signal`, `calm` and `mode` only the first entry with exactly that name
 *   (case-sensitive) counts; every other name is ignored;
 * - signal: when the first value matches SIGNAL_GRAMMAR, `Number(value)` clamped to
 *   0..100 (an overflow to ±Infinity clamps too) and rounded half up with
 *   `Math.floor(x + 0.5)`, with -0 written as 0; otherwise, or with no entry, null;
 * - calm is true exactly when the first value is `1`;
 * - mode is `tv` or `phone` exactly when the first value is that string, else `both`.
 */
export function parseOptions(query: string): PageOptions;

/**
 * Writes Page_Options back as a Query_String (the Options_Formatter).
 *
 * Invariants:
 * - pure and total; entries appear in the order signal, calm, mode, joined by `&`,
 *   after one leading `?`; `signal=N` only when signal is not null (N in base-10
 *   digits), `calm=1` only when calm is true, `mode=tv` or `mode=phone` only when mode
 *   is not `both`; the empty string when there is no entry;
 * - a signal that is not a whole number 0..100 is first sanitised as the parser would
 *   (clamped, rounded half up, NaN as null), so the result always parses back;
 * - parseOptions(formatOptions(o)) equals o for every valid PageOptions.
 */
export function formatOptions(options: PageOptions): string;
```

`main.ts` calls `parseOptions(location.search)` once, before any renderer is mounted and before the Broadcast is first drawn, and never writes the URL (Requirement 6.11, 6.13). The operator's screenshot list (`?mode=tv&signal=90`, … one per Stage_Midpoint per mode, plus `calm=1` variants) is generated with `formatOptions` in a test, so every listed address is known to parse to the intended state.

### demo/playback.ts: the Playback_Function and the Playback_Clock

```ts
import type { EngineConfig } from '../engine';

export type PlaybackPhase = 'drain' | 'hold' | 'refill' | 'done';

/** Hold_Duration: long enough for the TV's Sign_Off (2000 to 6000 ms) to finish. */
export const HOLD_MS = 8000;

/** The most the Playback_Clock advances in one frame, so a stalled tab cannot skip a phase. */
export const MAX_CLOCK_STEP_MS = 250;

/** The phase boundaries of a Playback, in Playback_Clock milliseconds. */
export interface PlaybackTimes {
  readonly drainMs: number;   // Drain_Duration
  readonly holdEndMs: number; // Drain_Duration + Hold_Duration
  readonly totalMs: number;   // Playback_Duration (Infinity when awayRefillPerMinute is 0)
}

/**
 * The Drain_Duration, Hold end and Playback_Duration for a configuration.
 *
 * Invariants: pure and never throws for a valid configuration; drainMs is
 * (100 × 60000) / (passiveDrainPerMinute × demoMultiplier), finite and above 0; the
 * Refill_Duration is (100 × 60000) / (awayRefillPerMinute × demoMultiplier), or
 * Infinity when that rate is 0 or the quotient overflows; holdEndMs = drainMs + HOLD_MS;
 * totalMs = holdEndMs + Refill_Duration; DEFAULT_CONFIG gives 25000, 33000 and 133000.
 */
export function playbackTimes(config: EngineConfig): PlaybackTimes;

/** One sample of a Playback. */
export interface PlaybackSample {
  readonly signal: number; // finite, 0..100
  readonly phase: PlaybackPhase;
}

/**
 * The Demo_Signal and phase at a Playback_Clock reading (the Playback_Function).
 *
 * Invariants:
 * - pure and total: never throws; uses no DOM, timer, clock or random source; a
 *   negative or NaN reading counts as 0, +Infinity as at or after totalMs;
 * - t < drainMs: phase drain and signal advanceSignal({ signal: 100, context:
 *   'passive', elapsedMs: t, demoMode: true }, config);
 * - drainMs <= t < holdEndMs: phase hold and signal 0;
 * - holdEndMs <= t < totalMs: phase refill and signal advanceSignal({ signal: 0,
 *   context: 'away', elapsedMs: t - holdEndMs, demoMode: true }, config);
 * - t >= totalMs: phase done and signal 100;
 * - so the signal is finite in 0..100, 100 at t = 0, 0 throughout the Hold_Phase, never
 *   rises during the Drain_Phase, never falls during the Refill_Phase, and the phase
 *   only moves forwards as t rises.
 */
export function playbackAt(config: EngineConfig, clockMs: number): PlaybackSample;

/** The Playback_Clock: elapsed visible time and the last frame it counted. */
export interface PlaybackClock {
  readonly elapsedMs: number;          // finite, >= 0
  readonly lastFrameMs: number | null; // null after a hidden frame or before the first
}

/** A clock at 0 with no frame counted yet. */
export function startPlaybackClock(): PlaybackClock;

/**
 * Advances the Playback_Clock to an animation frame.
 *
 * Invariants: pure and never throws for any numbers; while `visible` is false it adds
 * nothing and clears lastFrameMs; when lastFrameMs is null, or nowMs is not finite or is
 * before lastFrameMs, it adds nothing and (for a finite nowMs) records nowMs; otherwise
 * it adds min(nowMs - lastFrameMs, MAX_CLOCK_STEP_MS); elapsedMs never decreases.
 */
export function stepPlaybackClock(clock: PlaybackClock, nowMs: number, visible: boolean): PlaybackClock;
```

The page also calls `stepPlaybackClock(clock, NaN, false)` from its `visibilitychange` handler when the document becomes hidden, so the first visible frame afterwards adds nothing and a hidden tab never counts (Requirement 8.11, 19.2, 19.3). Each counted step is capped at 250 ms: a frame that arrives after a long stall (a laptop waking from sleep with the tab visible, a paused debugger) cannot jump the Playback into a later phase.

### demo/page-model.ts: the Page_Model

```ts
import type { SignalReading } from '../content/shared/reading';
import type { Stage } from '../content/shared/stages';
import type { DisplayMode } from './options';
import type { PlaybackPhase } from './playback';

/** The Stage_Names, as the popup spec names them, for stages 0..5. */
export const STAGE_NAMES: readonly ['Clear', 'Weak', 'Poor', 'Bad', 'Failing', 'Off-air'];

export type PictureKind = 'pending' | 'video' | 'canvas';

/** Everything the page's view depends on. Plain data. */
export interface PageState {
  readonly demoSignal: number;                 // any number; sanitised by the model
  readonly playback: PlaybackPhase | null;     // null while no Playback runs
  readonly calmSwitch: boolean;
  readonly soundSwitch: boolean;
  readonly reducedMotion: boolean;             // prefers-reduced-motion: reduce matches
  readonly mode: DisplayMode;
  readonly picture: PictureKind;               // the TV's Picture_Source, once chosen
}

/** Everything the page writes. Plain data. */
export interface PageView {
  readonly shownSignal: number;           // the Shown_Signal, integer 0..100
  readonly sliderValue: number;           // equal to shownSignal
  readonly valueText: string;             // "Signal N of 100, <Stage_Name>"
  readonly stage: Stage;                  // stageForSignal(shownSignal)
  readonly stageName: string;             // STAGE_NAMES[stage]
  readonly announceText: string;          // "Stage: <Stage_Name>"
  readonly liveReading: SignalReading;    // readingForSignal(shownSignal)
  readonly calm: boolean;                 // calmFlag(reducedMotion, calmSwitch)
  readonly reducedMotionNote: string | null;
  readonly muteSound: boolean;            // the renderers' FrameInput.muteSound
  readonly videoMuted: boolean;           // the Broadcast_Video's muted property
  readonly soundDisabled: boolean;
  readonly soundNote: string | null;
  readonly showTv: boolean;
  readonly showPhone: boolean;
  readonly showSound: boolean;
  readonly decayLabel: 'Watch it decay' | 'Stop';
  readonly playbackStatus: string;
}

/**
 * The Shown_Signal: the popup's Displayed_Signal rule applied to the Demo_Signal.
 *
 * Invariants: pure and total; the input is first sanitised with the engine's
 * `sanitiseSignal` (NaN as 100, clamped to 0..100); then 0 when it is exactly 0, 1 when
 * it is above 0 and below 1, otherwise Math.floor; the result is an integer 0..100 whose
 * stage equals stageForSignal of the sanitised input; a whole number 0..100 is returned
 * unchanged.
 */
export function shownSignal(demoSignal: number): number;

/** The Stage_Name of a stage. Pure and total over Stage. */
export function stageName(stage: Stage): string;

/**
 * Builds the page's view (the Page_Model).
 *
 * Invariants:
 * - pure and total: never throws for any PageState, including NaN and infinite
 *   demoSignal; keeps no state; uses no DOM, timer, clock or random source; never
 *   mutates its input; every field is a plain string, finite number, boolean, null or a
 *   frozen SignalReading;
 * - shownSignal = sliderValue = shownSignal(state.demoSignal); stage =
 *   stageForSignal(shownSignal); stageName = STAGE_NAMES[stage]; liveReading =
 *   readingForSignal(shownSignal), so liveReading.stage = stage; valueText =
 *   `Signal ${shownSignal} of 100, ${stageName}`; announceText = `Stage: ${stageName}`;
 * - calm = calmFlag(reducedMotion, calmSwitch); reducedMotionNote is the reduced-motion
 *   sentence exactly when reducedMotion is true;
 * - videoMuted = !soundSwitch; muteSound = !soundSwitch || picture !== 'video';
 *   soundDisabled = picture !== 'video'; soundNote is the canvas sentence exactly when
 *   picture is 'canvas';
 * - showTv = mode !== 'phone'; showPhone = mode !== 'tv'; showSound = showTv;
 * - decayLabel is 'Stop' exactly when playback is drain, hold or refill; playbackStatus
 *   is the drain, hold or refill sentence for those phases and the idle sentence
 *   otherwise (playback null or done).
 */
export function pageModel(state: PageState): PageView;
```

The texts are constants in this module: "Draining as if you were scrolling a feed.", "No signal left.", "Refilling as if you had closed the feed.", "Drag the signal, or watch it decay." (Requirement 9.5 to 9.8), "Your device asks for reduced motion, so the effects stay calm." (Requirement 14.4) and "Sound needs a browser that can stream a canvas." (Requirement 15.6). While the picture is `pending` (the first few frames, before the Broadcast_Video has played or the 2000 ms wait has ended) the Sound_Switch is disabled with no note.

`shownSignal` repeats the popup's one-line Displayed_Signal rule rather than importing it, because `src/demo/` may not import `src/popup/` (Requirement 21.3). It is not a stage threshold, Look_Function, Schedule, slew function or antenna rule, so Requirement 12.5 is kept; a test asserts the two give the same result whenever the popup's module exists.

### demo/announcer.ts: the Stage_Announcer

```ts
export const STAGE_ANNOUNCE_INTERVAL_MS = 1000;

export interface StageAnnouncerState {
  readonly text: string;        // the text now in the live region ("" before the first)
  readonly changedAtMs: number; // when it was put there (-Infinity before the first)
}

export function startStageAnnouncer(): StageAnnouncerState;

/**
 * Decides whether the Stage_Announcer's live region changes now.
 *
 * Invariants: pure and total; returns changed true with { text: want, changedAtMs:
 * nowMs } exactly when want differs from state.text, nowMs is finite and nowMs -
 * state.changedAtMs >= STAGE_ANNOUNCE_INTERVAL_MS; otherwise changed false and the
 * state unchanged; so changes are at least 1000 ms apart, and once `want` stays equal to
 * T the region holds T from at most 1000 ms after the last change onwards.
 */
export function announceStage(
  state: StageAnnouncerState,
  want: string,
  nowMs: number,
): { readonly changed: boolean; readonly state: StageAnnouncerState };
```

The page frame loop calls it every frame with the view's `announceText`. The loop keeps running while the wanted text differs from the announced one, so the region always ends on the current Stage_Name (Requirement 16.4). The first call puts the opening stage in the region without waiting.

### demo/rules.ts: the Rule_Texts

```ts
import type { EngineConfig } from '../engine';

/**
 * A finite number in plain base-10 digits with no exponent and no trailing zeros.
 *
 * Invariants: pure and total over finite numbers; expands the shortest round-trip form
 * (`String(n)`) when it uses an exponent, so 1e21 gives "1000000000000000000000" and
 * 1.5e-7 gives "0.00000015"; the result matches /^-?\d+(\.\d*[1-9])?$/; Number(result)
 * equals n; -0 gives "0"; a non-finite input gives "0".
 */
export function decimalText(n: number): string;

/**
 * The four Rule_Texts, in order: passive, intentional, away, focus.
 *
 * Invariants: pure and total for every valid configuration; each number is written
 * with decimalText; rule 0 holds passiveDrainPerMinute, rule 1
 * intentionalDrainPerMinute, rule 2 awayRefillPerMinute, rule 3 focusSessionMinutes and
 * focusBonus.
 */
export function ruleTexts(config: EngineConfig): readonly [string, string, string, string];

/** "“Watch it decay” runs in demo mode: time runs N times faster.", N = demoMultiplier. */
export function decayNote(config: EngineConfig): string;
```

With DEFAULT_CONFIG the Rule_Texts read:

1. "Scrolling a feed, watching YouTube Shorts, letting autoplay pick the next video or browsing the YouTube home feed drains the signal by 4 points a minute."
2. "Watching a YouTube video you reached from search, a direct link or a subscription drains it by 1.5 points a minute."
3. "While no tracked site is in the active tab, the signal refills by 1 point a minute." (singular "point" exactly when the number is 1)
4. "Completing a 25-minute focus session adds 40 points once, on completion. An abandoned session adds nothing."

The How_It_Works section also holds three fixed sentences (Requirement 4.5): "The signal is one number from 0 to 100, shared by YouTube, x.com and instagram.com.", "At 0 the site is off the air and blocked until signal returns, but you can always close or leave the tab. This page only shows the effect and blocks nothing." and "This page and the extension send nothing anywhere. There are no accounts and no analytics."

### demo/scene.ts: the Scene_Model of the Broadcast

```ts
import type { Rgb } from '../content/shared/colour';
import type { Shape } from './shapes';

/** The Broadcast_Canvas size in pixels: 640 × 480, a 4:3 picture. */
export const BROADCAST_SIZE: { readonly width: 640; readonly height: 480 };

/** The Broadcast_Loop: 24 000 ms. */
export const BROADCAST_LOOP_MS = 24_000;

/** The Scene_Model time of the calm still frame: the ghost is centred and fully inside. */
export const CALM_SCENE_MS = 12_000;

/** The lower-third caption: an invented channel and programme. */
export const CAPTION: { readonly channel: 'CH 13 HOLLOWMERE'; readonly programme: 'Moon Watch, live till dawn' };

/** One named element of the scene and the shapes that draw it. */
export interface SceneElement {
  readonly name: 'sky' | 'stars' | 'moon' | 'hills' | 'cloud-a' | 'cloud-b' | 'cloud-c' | 'ghost' | 'caption';
  readonly colour: Rgb;   // the element's main colour, from the Page_Palette
  readonly alpha: number; // 0..1, its opacity over the sky
  readonly shapes: readonly Shape[];
}

/**
 * The Broadcast at a time (the Scene_Model).
 *
 * Invariants:
 * - pure and total: never throws for any number; uses no DOM, timer, clock or random
 *   source; NaN and ±Infinity count as 0; the time is first reduced to a whole-number
 *   phase p = ((floor(t) mod L) + L) mod L with L = BROADCAST_LOOP_MS, and every value
 *   is a function of p alone, so sceneAt(t) deep-equals sceneAt(t + L) for every
 *   whole-number t with |t| + L <= Number.MAX_SAFE_INTEGER;
 * - elements are returned back to front in the fixed order sky, stars, moon, hills,
 *   clouds, ghost, caption; every colour comes from the Page_Palette;
 * - the sky, stars, moon, hills and caption never change; each cloud drifts left to
 *   right at a speed that wraps exactly once or twice per loop; the ghost's centre moves
 *   from one ghost-width left of the picture to one ghost-width right of it once per
 *   loop, with a gentle vertical bob and an alpha of 0.7 + 0.1 × sin(2πp / 6000);
 * - no element's composite luminance (its colour over the sky at its alpha) changes by
 *   more than 0.1 between any two times 333 ms apart;
 * - the ghost covers at most 6% of the picture, and at CALM_SCENE_MS it lies fully
 *   inside the picture.
 */
export function sceneAt(t: number): readonly SceneElement[];
```

The Broadcast is a quiet night over a small town: a navy sky with fixed stars, a pale yellow moon, dark green hills, three blue-grey clouds drifting across, a small round-headed ghost with two eyes floating from left to right, and a violet lower-third bar holding the caption in the Bitmap_Font: the channel "CH 13 HOLLOWMERE" in the bar's top line and the programme "Moon Watch, live till dawn" below it. Hollowmere is an invented town; the caption uses no call sign, network, logo or real place. Every character of the caption has a glyph in `GLYPHS` (Requirement 10.5). Nothing in the scene blinks, and the caption has no "LIVE" lamp, so the Broadcast itself never flashes (Requirement 10.7, 18.2).

The Broadcast_Loop is 24 000 ms. Cloud speeds are chosen so each cloud's period is 24 000 ms or 12 000 ms, the ghost bob period 6000 ms and the alpha period 6000 ms, so all divide the loop and the scene loops with no jump (Requirement 10.3, 10.4).

### demo/draw-gate.ts: the Broadcast draw cap

```ts
/** The least time between two Broadcast draws while animating: 1000 / 30 ms. */
export const BROADCAST_MIN_INTERVAL_MS = 1000 / 30;

/** In Calm_Mode the one still frame is repainted (identical pixels) this often, to keep the stream fed. */
export const STILL_REFRESH_MS = 1000;

/**
 * Whether to draw the Broadcast on the frame at nowMs.
 *
 * Invariants: pure and total; true on the first frame (lastDrawMs null) when nowMs is
 * finite; otherwise true exactly when nowMs is finite and nowMs - lastDrawMs is at
 * least the interval (BROADCAST_MIN_INTERVAL_MS, or STILL_REFRESH_MS when calm is
 * true); false for a non-finite or backwards nowMs. So successive draws are at least
 * 1000/30 ms apart and no half-open 1000 ms window holds more than 30 draws.
 */
export function shouldDrawBroadcast(lastDrawMs: number | null, nowMs: number, calm: boolean): boolean;
```

In Calm_Mode the Broadcast always paints `sceneAt(CALM_SCENE_MS)`, so the repaint once a second shows identical pixels and nothing moves (Requirement 10.9, 14.6). The repaint keeps `captureStream` producing frames, so the Broadcast_Video does not stall and the TV_Renderer keeps a current frame to draw.

### demo/shapes.ts, demo/avatar.ts, demo/photo.ts and demo/feed-data.ts

```ts
// shapes.ts (types only)
export type ShapeColour = keyof typeof PAGE_PALETTE;
export type Shape =
  | { readonly kind: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly colour: ShapeColour; readonly alpha: number }
  | { readonly kind: 'ellipse'; readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number; readonly colour: ShapeColour; readonly alpha: number }
  | { readonly kind: 'polygon'; readonly points: readonly (readonly [number, number])[]; readonly colour: ShapeColour; readonly alpha: number }
  | { readonly kind: 'text'; readonly x: number; readonly y: number; readonly scale: number; readonly text: string; readonly colour: ShapeColour; readonly alpha: number };
```

Coordinates are in the drawing's own unit box (0..1 for Avatars and Feed_Photos, pixels of BROADCAST_SIZE for the scene), so the shapes are plain data with no canvas in them.

```ts
// avatar.ts
/** FNV-1a 32-bit hash of the handle's UTF-16 code units. Pure, total, deterministic. */
export function hashHandle(handle: string): number;

/**
 * The Avatar for an account handle: a background tile and one or two geometric figures.
 *
 * Invariants: pure, total and deterministic, so the same handle always gives a
 * deep-equal list (Requirement 11.3); every shape lies inside the unit box; every colour
 * is an Avatar colour of the Page_Palette; the figure colour differs from the background
 * colour and has a contrast ratio of at least 3:1 against it.
 */
export function avatarShapes(handle: string): readonly Shape[];

// photo.ts
export type PhotoKind = 'moon-over-roofs' | 'loaf' | 'kite' | 'cat-on-sill';

/** Each Feed_Photo's raster size in pixels: 480 × 360. */
export const PHOTO_SIZE: { readonly width: 480; readonly height: 360 };

/**
 * The Feed_Photo of a kind: a flat geometric picture.
 *
 * Invariants: pure, total and deterministic; every shape lies inside the unit box;
 * every colour is from the Page_Palette.
 */
export function photoShapes(kind: PhotoKind): readonly Shape[];
```

`feed-data.ts` holds the nine Sample_Posts, all from the invented town of Hollowmere, the same town as the Broadcast. The names are made up and deliberately whimsical, so none reads as a real person or brand; the handles are lower case.

| # | Account name | Handle | Text (≤ 140 characters) | Feed_Photo |
|---|---|---|---|---|
| 1 | Pip Gloamwhistle | @pip.gloamwhistle | Moon's enormous tonight. Went up on the roof with a flask of cocoa and forgot to come down. | moon-over-roofs |
| 2 | Crumbcatcher Bakes | @crumbcatcher.bakes | Pumpkin seed loaf is out of the oven. Twelve left, and the thirteenth is already gone. | loaf |
| 3 | Agnes Thimbleby-Cray | @agnes.thimbleby | Reminder: the library's lantern walk starts at the old bridge at seven. Bring a scarf. | none |
| 4 | Wobbly Kite Co-op | @wobblykite.coop | Wind finally turned. Six kites up over the common and only one in a tree. | kite |
| 5 | Dr Ozias Fernwick | @fernwick.observes | Counted forty-one bats over the mill pond at dusk. Last week it was thirty-eight. | none |
| 6 | Bramble the Cat | @bramble.the.cat | I have chosen this windowsill. The windowsill has not been consulted. | cat-on-sill |
| 7 | Tamsin Owlbury | @tamsin.owlbury | Is anyone else's radio picking up a choir at three in the morning, or just mine? | none |
| 8 | Sock Drawer Monthly | @sockdrawer.monthly | This month: odd socks, and the people who refuse to throw them away. | none |
| 9 | Hollowmere Lantern Club | @lantern.club | Forty lanterns finished. Thank you to everyone who brought glue and patience. | moon-over-roofs |

Nine posts, four Feed_Photo kinds on five posts (Requirement 11.1). Every text is at most 140 characters (Requirement 11.2), checked by a test. Each post shows a short age ("2m", "14m", "1h", …) as page text; there are no like counts, links or real-site names.

### demo/palette.ts: the Page_Palette

```ts
import type { Rgb } from '../content/shared/colour';

/** Every colour the page, the Devices, the Broadcast, the Avatars and the Feed_Photos define. */
export const PAGE_PALETTE: { readonly [name: string]: Rgb };

/** The same colours as a flat list. */
export const PAGE_COLOURS: readonly Rgb[];

/** Each text colour with each background it is drawn on, by palette name. */
export const TEXT_PAIRS: readonly (readonly [string, string])[];

/** Each focus-ring colour with each background it is drawn against. */
export const FOCUS_PAIRS: readonly (readonly [string, string])[];
```

The page uses a dark night scheme: a near-black blue page background, warm off-white body text, a phosphor green accent for the Stage_Name and the slider, an amber focus ring, a walnut brown TV cabinet with brass knobs, a slate grey phone body with a pale green-grey LCD screen background, and the Broadcast, Avatar and Feed_Photo colours. `styles.css` declares the same colours as CSS custom properties; a test reads `styles.css`, collects every `#rrggbb` and `rgb(...)` literal, and asserts each is in PAGE_COLOURS, so the stylesheet defines no colour outside the palette (Requirement 18.3). No palette colour has a hue from 330° to 30° with saturation above 0.6; the warm colours (brass, amber, pumpkin) sit at hues of 35° to 50°.

### demo/links.ts: the repository address

```ts
/** The repository's address, or "" while it has none. The only copy in src/demo/. */
export const REPO_URL = '';

/**
 * Whether a string is a valid REPO_URL.
 *
 * Invariants: pure and total; true exactly for the empty string and for
 * `https://github.com/<owner>/<repo>` where owner is 1 to 39 characters of letters,
 * digits and single inner hyphens, repo is 1 to 100 characters of letters, digits, `.`,
 * `_` and `-` that is not `.` or `..` and is not `<owner>.github.io` (any case), with
 * no trailing slash, query or fragment.
 */
export function isRepoUrl(url: string): boolean;

/**
 * The GitHub Pages address of the try-it page for a REPO_URL.
 *
 * Invariants: pure and total; "" for "" and for any string that is not a valid
 * REPO_URL; otherwise `https://<owner in lower case>.github.io/<repo>/`.
 */
export function pagesUrlFor(repoUrl: string): string;
```

`src/popup/try-it.ts` keeps `TRY_IT_URL` a literal string constant, as the popup spec defines it. A test imports both modules and asserts `TRY_IT_URL === pagesUrlFor(REPO_URL)` and `isRepoUrl(REPO_URL)`, so the two constants can only change together (Requirement 5.2). A user site repository (`<owner>.github.io`) is served from the site root rather than `/<repo>/`, so it is not accepted.

### demo/painter.ts: the shape painter (DOM)

```ts
/** Paints shapes on a 2D context. `scaleX` and `scaleY` map the shapes' units to pixels. */
export function paintShapes(ctx: CanvasRenderingContext2D, shapes: readonly Shape[], scaleX: number, scaleY: number): void;
```

Rectangles, ellipses and polygons are filled with `cssColour(PAGE_PALETTE[colour], alpha)`. Text is drawn from `textBitmap(text)`, each lit pixel a `scale × scale` square at a whole-number position, so the lettering is the Bitmap_Font with hard edges. `imageSmoothingEnabled` is false. The painter makes no decisions of its own.

### demo/broadcast.ts: the Broadcast (DOM)

```ts
export interface Broadcast {
  /** The TV_Renderer's Picture_Source once chosen; null while pending. */
  picture(): HTMLVideoElement | HTMLCanvasElement | null;
  kind(): PictureKind;
  /** Called by the page frame loop; draws when the draw gate allows; settles the Picture_Source. */
  frame(nowMs: number, calm: boolean): void;
  /** Applies the Page_Model's videoMuted (volume stays 0.5). */
  setMuted(muted: boolean): void;
  /** Resolves when the Picture_Source is chosen (Requirement 10.11, 10.12). */
  readonly ready: Promise<void>;
}

export function startBroadcast(doc: Document, slot: HTMLElement): Broadcast;
```

`startBroadcast` creates the 640 × 480 Broadcast_Canvas (kept detached from the document, as the fixture does), paints the first frame at once, and tries `canvas.captureStream(30)` inside `try`/`catch`. On success it creates the Broadcast_Video in `slot` (`muted`, `defaultMuted`, `playsInline`, `autoplay`, volume 0.5, `aria-hidden="true"`, `srcObject` the stream) and calls `play()` with its rejection caught. The Picture_Source becomes the video on its first `playing` event with `readyState` at least `HAVE_CURRENT_DATA`. If `captureStream` is missing or throws, or 2000 ms of page-frame time pass without that, the video is removed and the canvas itself is placed in `slot` (also `aria-hidden`) as the Picture_Source (Requirement 10.12, 16.3). The 2000 ms are counted on rAF timestamps, so the wait pauses with a hidden tab.

Each page frame calls `frame(nowMs, calm)`, which paints `sceneAt(calm ? CALM_SCENE_MS : floor(nowMs))` when `shouldDrawBroadcast` allows. The Broadcast_Video is never played, paused or seeked by anything else; the TV_Renderer only reads it.

### demo/feed.ts: the Sample_Feed (DOM)

```ts
export interface SampleFeed {
  readonly region: HTMLElement;           // the Sample_Feed: the Phone_Renderer's Feed_Region
  readonly photos: readonly HTMLImageElement[];
}

export function buildSampleFeed(doc: Document): SampleFeed;
```

The Sample_Feed is a `div` with `role="region"`, `aria-label="Sample feed"`, `tabindex="0"` and `overflow-y: auto`, so it can be scrolled by pointer, touch, wheel and, once focused, the arrow and page keys (Requirement 11.5, 11.6). It holds one `article` per Sample_Post: an Avatar `img` (40 × 40 CSS pixels, `alt=""`, decorative because the name is beside it), the account name and handle, the age, the text as a `p`, and for posts with a Feed_Photo an `img` with class `feed-photo` at the feed's full width (at least 64 × 64 CSS pixels at every supported width) and an `alt` describing the picture, for example "A full moon over a row of crooked roofs" (Requirement 11.4, 11.7). Each picture is painted once on a scratch canvas with `paintShapes` and given to the `img` as `canvas.toDataURL('image/png')`, so the Phone_Renderer's image reveal sees ordinary feed images. Nothing scrolls the feed programmatically (Requirement 11.8).

### demo/page.ts: the page (DOM)

```ts
export interface PageNodes {
  readonly tvScreen: HTMLElement | null;      // the TV_Screen, the TV Mount_Point
  readonly pictureSlot: HTMLElement | null;   // where the Broadcast_Video or canvas goes
  readonly phoneScreen: HTMLElement | null;   // the Phone_Screen, the phone Mount_Point
  readonly feed: SampleFeed | null;
  readonly signalPanel: HTMLElement;
  /** Writes a PageView to the DOM; every write only when the value changed. */
  apply(view: PageView): void;
  /** Puts text in the Stage_Announcer. */
  announce(text: string): void;
  /** Shows the renderer-failure line under a Device. */
  showFailure(device: 'tv' | 'phone'): void;
  /** Whether the Signal_Panel is fixed at the bottom of the viewport now (narrow layout). */
  panelIsFixed(): boolean;
}

export interface PageHandlers {
  readonly onSlider: (value: number) => void;
  readonly onDecay: () => void;
  readonly onCalm: (checked: boolean) => void;
  readonly onSound: (checked: boolean) => void;
}

export function buildPage(doc: Document, mode: DisplayMode, calmChecked: boolean, handlers: PageHandlers): PageNodes;
```

`buildPage` fills the empty demonstration area of `index.html` with `createElement` and `textContent` only (Requirement 21.4):

- **Devices row**: for `both`, the TV_Set then the Phone_Handset; for `tv` or `phone`, only that Device, centred (Requirement 12.6). Each Device is followed by an empty failure line (`p`, hidden until `showFailure`).
- **TV_Set**: a cabinet `div` with a rounded bezel, the TV_Screen (`position: relative`, `aspect-ratio: 4 / 3`, `overflow: hidden`, rounded corners), and two decorative knobs and a speaker grille on the cabinet's right side, all `aria-hidden`. Inside the TV_Screen: the picture slot (holding the Broadcast_Video or canvas, `object-fit: fill`, filling the screen) and the Screen_Label (`role="img"`, `aria-label="Television showing a late-night broadcast"`). The TV_Renderer's Shadow_Host is inserted right after the picture slot. No antenna is drawn (Requirement 13.5).
- **Phone_Handset**: a slate body with an earpiece slot, the Phone_Screen (`position: relative`, a pale LCD-green bezel) holding the Sample_Feed and nothing else (no status bar, no bars), and a 4 × 3 keypad of `aria-hidden` key caps drawn with borders below it (Requirement 13.5).
- **Signal_Panel**: the label "Signal" bound to the Signal_Slider (`input type="range"`, `min 0`, `max 100`, `step 1`, `aria-valuetext` from the view), the Stage_Name (`output`-style `p`, `aria-hidden` because the slider's `aria-valuetext` and the Stage_Announcer already carry it, at 1.75 times the body size), the Decay_Button (one `button type="button"`), the Playback_Status (`p`), and the decay note (Requirement 3.7, 4.6, 7.1, 7.7, 9.4).
- **Switches**: the Calm_Switch and the Sound_Switch, each an `input type="checkbox" role="switch"` with a visible `label` and an `aria-describedby` description: "Still effects with no motion or flicker." and "A faint hiss from the TV when the picture is bad." (Requirement 14.3, 15.1). Under the Calm_Switch, the reduced-motion note `p`; under the Sound_Switch, the sound note `p`. The Sound_Switch row is hidden while `showSound` is false (Requirement 15.7).
- **Stage_Announcer**: a visually hidden `div` with `aria-live="polite"` and `aria-atomic="true"`.
- **Source_Link**: appended to the Install_Steps section only when `REPO_URL` is not empty, as an `a` with text "Source code on GitHub", `href` REPO_URL and `rel="noopener noreferrer"` (Requirement 5.3, 5.4).

`apply` writes each value through `setText` or a guarded property set, so an unchanged view causes no DOM mutation. It sets `document.documentElement.classList` `calm` from `view.calm`, which turns off every transition, animation and smooth scroll (Requirement 14.5). The page calls `focus()` on nothing (Requirement 16.5).

### demo/devices.ts: the two renderers (DOM)

```ts
export interface DeviceInputs {
  readonly view: (nowMs: number) => PageView;   // viewFor, shared by both devices
  readonly env: RenderEnv;                      // browserRenderEnv(window)
  readonly seeds: { readonly tv: number; readonly phone: number };
  readonly avoid: () => readonly Box[];         // the fixed Signal_Panel's box, or none
}

export function mountTv(nodes: PageNodes, broadcast: Broadcast, inputs: DeviceInputs, onFailure: () => void): RendererHandle;
export function mountPhone(nodes: PageNodes, inputs: DeviceInputs, onFailure: () => void): RendererHandle;

// device-frame.ts (a Pure_Demo_Module)
/**
 * The FrameInput for one Device at one animation frame, and the model to carry on.
 *
 * Invariants: pure and total; `out = modelFrame(model, view.liveReading, nowMs)`; returns
 * `out.model` and `{ reading: out.reading, showControl: out.showControl, idle: out.idle,
 * calm: view.calm, muteSound: view.muteSound }`; never mutates its inputs.
 */
export function deviceFrame(model: EffectsModel, view: PageView, nowMs: number): { readonly model: EffectsModel; readonly input: FrameInput };
```

Each renderer's `frame(nowMs)` is `deviceFrame(thisDeviceModel, inputs.view(nowMs), nowMs)`, keeping the returned model for the next frame. Because `inputs.view` is the per-timestamp cached `viewFor`, both Devices receive the same `liveReading`, `calm` and `muteSound` at every frame (Requirement 7.6, 12.4). The phone's `muteSound` has no effect, since the Phone_Renderer makes no sound.

Each device holds its own Effects_Model, started with `startModel()` when the page opens (Requirement 12.3). The TV is mounted with `mountTvRenderer({ mount: tvScreen, picture: broadcast.picture(), insertAfter: pictureSlot, avoid, frame, onUse, seed: seeds.tv, env, zIndex: 1, onError })` once the Broadcast's Picture_Source is chosen; the phone at once with `mountPhoneRenderer({ mount: phoneScreen, feed: feed.region, images: () => feed.photos, avoid, frame, onUse, seed: seeds.phone, env, zIndex: 10, onError })` (Requirement 12.1, 12.2). `pixelFilter` is left undefined, so production rules decide the Pixel_Filter_Check and a failure leaves the Pixel_Fallback in place with no message (Requirement 20.3). `onUse` replaces only that device's model with `modelUse(model, nowMs)`; it touches neither the Demo_Signal, the Playback nor the other device (Requirement 13.1 to 13.3). `onError` shows the failure line under that device and nothing else; the other device and every control carry on (Requirement 20.1, 20.2).

`avoid` returns the Signal_Panel's bounding box while it is fixed at the bottom of the viewport and no box otherwise, so neither the Antenna_Control nor the Reception_Indicator is placed under the panel, and no phone layer covers it.

The page mounts the renderers directly, so it shows no window frame and no off-air block; if it ever mounts through the Effects_Hook it uses `createEffectsHook({ windowFrame: false, offAirBlock: false })` (device-frame Requirement 10.2).

### demo/main.ts: the entry (DOM)

`main.ts` is the only module that reads `location`, `matchMedia` and `crypto` (Requirement 21.6). In order:

1. `options = parseOptions(location.search)`; `reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')`.
2. Seeds: two values from `crypto.getRandomValues(new Uint32Array(2))` inside `try`/`catch`; when `crypto` or the method is missing or throws, the fixed seeds 1 and 2 (Requirement 12.3, 20.5).
3. The page state starts as `{ demoSignal: options.signal ?? OPENING_SIGNAL, playback: null, calmSwitch: options.calm, soundSwitch: false, reducedMotion: reducedMotion.matches, mode: options.mode, picture: 'pending' }` (Requirement 3.5, 6.11, 15.1). The Calm_Flag is therefore known before anything is drawn (Requirement 14.1).
4. `buildPage`, the Bitmap_Font headline, the How_It_Works texts, `startBroadcast` (only when the TV is shown), `buildSampleFeed` (only when the phone is shown), the phone renderer, then the TV renderer once `broadcast.ready` settles.
5. `viewFor(nowMs)`: when `nowMs` equals the cached timestamp, return the cached view; otherwise, if a Playback runs, step the Playback_Clock with `env.isVisible()`, take `playbackAt(DEFAULT_CONFIG, clock.elapsedMs)`, set the Demo_Signal to its signal and, on `done`, end the Playback with the Demo_Signal at 100 (Requirement 8.10, 8.12); then build `pageModel(state)` and cache it.
6. The page frame loop (`startFrameLoop(env, step, guard)`): each step calls `viewFor`, `nodes.apply(view)`, the Stage_Announcer, `broadcast.frame` and `broadcast.setMuted(view.videoMuted)`, and calls `wake()` on both renderer handles when the Live_Reading, the Calm_Flag or the mute setting changed since the previous step (Requirement 12.7, 14.2, 15.3, 15.4). It returns true (keep running) while a Playback runs, the Broadcast animates (not calm), the announcer has not caught up, or the picture is pending; otherwise false, and input handlers `wake` it.
7. Handlers: `onSlider(v)` sets the Demo_Signal to `v` and ends any Playback (Requirement 7.2); `onDecay()` starts a Playback (Demo_Signal 100, a fresh clock) when none runs and otherwise ends it keeping the Demo_Signal (Requirement 9.2, 9.3); `onCalm` and `onSound` change only their switch (Requirement 9.9); the Sound_Switch's `change` event comes from a trusted click or key press, which also lets the TV_Renderer create the Hiss. A `change` listener on the reduced-motion query updates `reducedMotion`. Every handler ends by waking the page loop.
8. A `visibilitychange` listener steps the Playback_Clock as hidden; a `ResizeObserver` on the Devices row wakes the renderers and updates the `--panel-height` custom property that pads the page bottom while the panel is fixed (Requirement 17.4, 17.6).

Every listener is wrapped in the page's error guard, and every promise rejection is caught, so the page raises no uncaught error and logs nothing (Requirement 20.4).

### index.html and styles.css

`index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta http-equiv="Content-Security-Policy"
      content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; connect-src 'none'; font-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'" />
    <title>Bad Reception · try it</title>
    <link rel="icon" type="image/png" href="../../public/icons/icon-32.png" />
    <link rel="stylesheet" href="./styles.css" />
  </head>
  <body>
    <header> h1 "Bad Reception" (visually hidden while scripting), headline canvas slot (aria-hidden), the sentence </header>
    <main>
      <noscript><p>The demonstration needs JavaScript.</p></noscript>
      <section id="demo" aria-label="Demonstration"></section>
      <section aria-labelledby="how"> h2 "How it works", the four rule paragraphs, the three fixed sentences </section>
      <section aria-labelledby="install"> h2 "Install it", ol of the Install_Steps </section>
    </main>
    <footer> one line: "All artwork on this page is drawn in code." </footer>
    <script type="module" src="./main.ts"></script>
  </body>
</html>
```

`style-src` allows `'unsafe-inline'` because the renderers set inline styles and constructed stylesheets on their own nodes, as the fixture's policy already allows; `script-src` stays `'self'` only (Requirement 2.2, 2.5). The icon link points at the extension's own 32-pixel icon; Vite emits it into `dist-demo/assets/` with a relative URL, and `build.assetsInlineLimit: 0` keeps it a file rather than a `data:` URL (Requirement 1.7, 1.8). No copy of the icon is kept in `src/demo/`.

The Install_Steps are three numbered items: "Get the source code from the repository (link below).", "In the folder, run `npm install` and then `npm run build`.", "Open chrome://extensions in Chrome, turn on Developer mode, choose Load unpacked and pick the `dist` folder." `chrome://extensions` is plain text in a `code` element, never a link (Requirement 5.6, 5.7).

`styles.css` lays the page out top to bottom (Requirement 3.1) in one centred column up to 1200 px wide:

- Wide (≥ 720 px): the Devices row is a two-column grid (TV wider, about 60/40), and the Device height is `clamp(260px, calc(100vh - 330px), 460px)`, so at 1280 × 720 the header (about 110 px), the Devices (about 390 px) and the Signal_Panel (about 120 px) fit with no scrolling (Requirement 3.4, 17.2).
- Narrow (< 720 px): the Devices stack, TV first, each at full column width; the Signal_Panel is `position: fixed; bottom: 0; z-index: 30` with a solid background, and `main` gets `padding-bottom: var(--panel-height)` (Requirement 17.3, 17.4). At 360 px the TV_Screen is at least 300 px wide (16 px page margins, a 14 px cabinet bezel each side) and the Phone_Screen at least 200 px wide (Requirement 17.5).
- Every size is in `rem`, `%`, `vw`/`vh` or `clamp()`, with `min-width: 0` on grid children and `overflow-wrap: anywhere` on post text, so nothing overflows horizontally from 360 to 2560 px or at 200% zoom (Requirement 17.1, 17.7).
- `:focus-visible` draws a 3 px amber outline with a 2 px offset on every control, including the Sample_Feed (Requirement 16.2). Every control's hit area is at least 44 × 44 CSS pixels, using padding and `min-height` (Requirement 16.8).
- `html.calm *, html.calm *::before, html.calm *::after { transition: none !important; animation: none !important; scroll-behavior: auto !important; }`. The page defines no CSS animation at all, and its only transitions are 120 ms colour changes on hover (Requirement 14.5, 18.2).
- No `@font-face`, no `url(http…)`; text uses the system font stack (Requirement 2.4).

The Bitmap_Font headline is painted on a canvas from `textBitmap('Bad Reception')` at a whole-number scale `clamp(floor(available width / bitmap width), 2, 6)`, recomputed on resize, with `image-rendering: pixelated` (Requirement 3.2).

### scripts/demo.mjs: the Demo_Build and the Demo_Server

```js
const config = {
  configFile: false,
  root: 'src/demo',
  base: './',
  mode: 'production',
  publicDir: false,
  build: {
    outDir: 'dist-demo',
    emptyOutDir: true,
    target: 'chrome120',
    minify: 'esbuild',
    sourcemap: false,
    modulePreload: { polyfill: false },
    assetsInlineLimit: 0,
    reportCompressedSize: false,
  },
  preview: { host: '127.0.0.1', port: 4174, strictPort: true, open: false },
};
```

- `node scripts/demo.mjs` (`npm run build:demo`): `build(config)`; on a build error print it and exit 1; then `readRepoUrl(readFileSync('src/demo/links.ts'))` and `checkDemo('dist-demo', repoUrl)`; print every problem and exit 1 if there is any (Requirement 1.2, 1.3).
- `node scripts/demo.mjs --serve` (`npm run demo`): the same build and check, then `preview(config)` at `http://127.0.0.1:4174/` until stopped (Requirement 1.4). When the build fails nothing is served. When only the Demo_Check reports problems they are printed as warnings and the page is still served, so the operator can work on the page before the repository exists; the deploy stays protected because the Pages_Workflow runs `build:demo`, which fails.
- The output folder is only `dist-demo/`, and `scripts/build.mjs` never touches it; the extension Build and the fixture keep their own folders (Requirement 1.5). The build is minified, unlike the extension's, to stay well inside the 400 KB budget (Requirement 19.6); the Demo_Check's patterns are identifiers and URLs, which minification does not rename.

`package.json` gains `"build:demo": "node scripts/demo.mjs"` and `"demo": "node scripts/demo.mjs --serve"`; `.gitignore` gains `dist-demo/`; `eslint.config.js` adds `dist-demo/**` to its ignores (Requirement 1.1, 1.6).

### scripts/demo-check.mjs: the Demo_Check

```js
/**
 * Reads REPO_URL from the text of src/demo/links.ts.
 * Returns { ok: true, value } for exactly one line `export const REPO_URL = '<value>';`
 * (single or double quotes, no escapes), else { ok: false }. Never throws.
 */
export function readRepoUrl(source) {}

/**
 * Checks a built try-it page folder. Never throws; returns one string per problem.
 * @param {string} dir
 * @param {{ ok: boolean, value?: string }} repo
 */
export function checkDemo(dir, repo) {}
```

`checkDemo` reports a problem when (Requirement 2.6, 2.7, 5.5, 2.8, 19.6):

- the folder or `index.html` is missing or unreadable;
- `repo.ok` is false, or `repo.value` is empty, or `repo.value` is not a valid REPO_URL (the same rule as `isRepoUrl`, written again in the script because it cannot import TypeScript; a test asserts the two agree on generated inputs);
- `index.html` has no `<meta http-equiv="Content-Security-Policy">`, or its policy lacks any of `default-src 'self'`, `script-src 'self'`, `connect-src 'none'`, `font-src 'none'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`, or its `script-src` allows anything besides `'self'`;
- `index.html` has a `script` element without a `src`, or any attribute whose name starts with `on`;
- any `src` or `href` in `index.html`, or any `url(` in a built stylesheet, is absolute (starts with `/`, `//` or a scheme), other than REPO_URL-prefixed addresses and `data:` URLs;
- `index.html` has no `<link rel="icon">` whose relative `href` names a file inside the folder;
- any built `.js` file contains a `FORBIDDEN_CODE` pattern (imported from `dist-check.mjs`), `chrome.runtime`, `chrome.storage`, `chrome.alarms`, `chrome.tabs` (with optional spaces around the dot), `localStorage`, `sessionStorage` or `indexedDB`;
- any built file holds a `.woff`, `.woff2`, `.ttf` or `.otf` file name, or the folder holds such a file;
- any built text file (`.html`, `.js`, `.css`) contains an `http:` or `https:` URL that is not REPO_URL, does not start with REPO_URL, and does not start with `http://www.w3.org/`;
- the built `.js` and `.css` files together exceed 400 × 1024 bytes.

### .github/workflows/pages.yml: the Pages_Workflow

```yaml
name: Deploy try-it page

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions: {}

concurrency:
  group: pages
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run lint
      - run: npm run build:demo
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist-demo

  deploy:
    needs: build
    runs-on: ubuntu-latest
    permissions:
      pages: write
      id-token: write
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

- Triggers: every push to `main` and manual dispatch (Requirement 22.1).
- The build job runs the steps in the required order; any failing step fails the job, `deploy` `needs: build`, so nothing is deployed (Requirement 22.2, 22.3, 22.4).
- Only `actions/*` actions, each pinned to a major tag (Requirement 22.5). The workflow-level `permissions: {}` grants nothing by default; the build job gets `contents: read` and the deploy job only `pages: write` and `id-token: write`; no secret is referenced (Requirement 22.6). `actions/configure-pages` is not used: it is only needed by site generators that read the base path, and the page uses relative paths.
- `concurrency` with `cancel-in-progress: false` runs one deployment at a time and queues later runs without cancelling a running one (Requirement 22.7).
- The only network use in this spec is the runner's checkout, `npm ci` and the Pages upload and deploy (Requirement 22.8).
- One-time operator setting: Settings → Pages → Source "GitHub Actions".

## Data Models

| Name | Shape | Notes |
|---|---|---|
| PageOptions | `{ signal: number \| null, calm: boolean, mode: 'both' \| 'tv' \| 'phone' }` | `signal` a whole number 0..100 or null (Requirement 6.4) |
| PlaybackPhase | `'drain' \| 'hold' \| 'refill' \| 'done'` | Moves only forwards (Requirement 8.8) |
| PlaybackTimes | `{ drainMs, holdEndMs, totalMs }` | DEFAULT_CONFIG: 25 000, 33 000, 133 000 ms; `totalMs` Infinity when refill is 0 |
| PlaybackSample | `{ signal, phase }` | `signal` finite 0..100 |
| PlaybackClock | `{ elapsedMs, lastFrameMs }` | Counts visible time only, at most 250 ms per frame |
| PageState | `{ demoSignal, playback, calmSwitch, soundSwitch, reducedMotion, mode, picture }` | The page's whole mutable state, held by `main.ts` |
| PageView | the record above | Plain data; everything the page writes (Requirement 7.3) |
| StageAnnouncerState | `{ text, changedAtMs }` | The live region's text and when it changed |
| SceneElement | `{ name, colour, alpha, shapes }` | One element of the Broadcast at one time |
| Shape | rect, ellipse, polygon or text, with a palette colour name and alpha | Plain data shared by the scene, Avatars and Feed_Photos |
| SamplePost | `{ name, handle, age, text, photo: PhotoKind \| null, photoAlt: string \| null }` | Nine invented posts |
| PAGE_PALETTE | `{ [name]: Rgb }` | Every colour the page defines |
| FrameInput | from `renderer-types.ts`, unchanged | Built by `deviceFrame` from `modelFrame` and the PageView |
| EffectsModel | from `effects-model.ts`, unchanged | One per mounted Device, one Visit per page load |

Nothing is stored. The page keeps its state in memory for one page load and writes no cookie, storage or URL (Requirement 2.3, 6.13).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The page's decisions are pure functions, so property-based testing fits them well. Unless stated otherwise, "valid configuration" means an `EngineConfig` accepted by `validateConfig` (generated with `validConfigArb` from `tests/engine/arbitraries.ts`); "any number" includes NaN, ±Infinity, -0 and out-of-range values; and every property runs in Node with no DOM or Chrome. The DOM building, the canvas painting, the renderer mounting, the layout and the build, check and workflow files are covered by example tests, source scans, the Demo_Check and browser checks, listed in the Testing Strategy; they are not property-based.

Redundancy review: the parser criteria 6.1 to 6.7 are tested together against one reference model, since each is one clause of it; the round trip (6.9) and the parse-format-parse idempotence (6.10) are tested together, because the second follows from the first plus the parser's output always being valid Page_Options; the Page_Model criteria are split by concern (the signal, the Playback texts, the settings) so a failure names its rule; the luminance rule 10.7 also covers the Broadcast half of 18.2; the palette's red, text-contrast and focus-contrast rules are checked together over one list.

### Property 1: URL option parsing is total and bounded

For any string `s` (arbitrary Unicode, lone surrogates, malformed percent escapes, `+`, repeated and unknown names, with or without a leading `?`, and very long digit runs), `parseOptions(s)` returns without throwing and equals a reference model: split the string (minus one leading `?`) on `&`, split each entry at its first `=`, percent-decode each part where it decodes; take the first entry named exactly `signal`, `calm` and `mode`. Then `signal` is `null` when there is no such entry or its value does not match the Signal_Grammar, and otherwise `Math.floor(clamp(Number(value), 0, 100) + 0.5)` (never -0); `calm` is true exactly when its value is `1`; `mode` is `tv` or `phone` exactly when its value is that string and `both` otherwise. In particular `signal` is always `null` or a whole number from 0 to 100.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7**

### Property 2: Formatting options round-trips

For any valid Page_Options `o` (signal `null` or a whole number 0..100, any `calm`, any `mode`), `formatOptions(o)` is the empty string when `o` is `{ signal: null, calm: false, mode: 'both' }` and otherwise starts with `?` and holds `signal=` exactly when `o.signal` is not null, `calm=1` exactly when `o.calm` is true and `mode=` exactly when `o.mode` is not `both`; and `parseOptions(formatOptions(o))` deep-equals `o`. For any string `s`, `parseOptions(formatOptions(parseOptions(s)))` deep-equals `parseOptions(s)`.

**Validates: Requirements 6.8, 6.9, 6.10**

### Property 3: Decay playback follows the engine and is total

For any valid configuration and any Playback_Clock reading `t` (any number), `playbackAt(config, t)` returns without throwing a finite signal from 0 to 100, with a negative or NaN `t` treated as 0. With `T = playbackTimes(config)`: when `0 ≤ t < T.drainMs` the phase is `drain` and the signal equals `advanceSignal({ signal: 100, context: 'passive', elapsedMs: t, demoMode: true }, config)`; when `T.drainMs ≤ t < T.holdEndMs` the phase is `hold` and the signal is 0; when `T.holdEndMs ≤ t < T.totalMs` the phase is `refill` and the signal equals `advanceSignal({ signal: 0, context: 'away', elapsedMs: t − T.holdEndMs, demoMode: true }, config)`; and when `t ≥ T.totalMs` the phase is `done` and the signal is 100. The signal at `t = 0` is 100, and `T.holdEndMs − T.drainMs` is the Hold_Duration of 8000 ms.

**Validates: Requirements 8.1, 8.2, 8.3, 8.6**

### Property 4: Decay playback never runs backwards and ends within its duration

For any valid configuration and any two Playback_Clock readings `t1 ≤ t2` (finite, at least 0): when both are in the Drain_Phase, the signal at `t2` is at most the signal at `t1`; when both are in the Refill_Phase, the signal at `t2` is at least the signal at `t1`; the phase at `t2` is the same as or later than the phase at `t1` in the order `drain`, `hold`, `refill`, `done`; and for every reading at or after `playbackTimes(config).totalMs` (which equals Drain_Duration + 8000 ms + Refill_Duration) the phase is `done` with signal 100. So sampling the Playback at any times, in any order, never shows the signal rising while it drains or falling while it refills, and the Playback is over by the stated duration.

**Validates: Requirements 8.2, 8.4, 8.5, 8.8**

### Property 5: The Playback_Clock counts only visible time

For any sequence of animation-frame calls `(nowMs, visible)` with any numbers as `nowMs` (including backwards jumps, NaN and infinities), applying `stepPlaybackClock` in order from `startPlaybackClock()` gives `elapsedMs` values that are finite, never negative and never decreasing; each call adds at most MAX_CLOCK_STEP_MS; a call with `visible` false adds nothing; and the first visible call after a hidden call, after a non-finite or backwards `nowMs`, or at the start adds nothing. So time while the tab is hidden never reaches the Playback, and a Playback resumes from the point where it paused.

**Validates: Requirements 8.11, 19.2, 19.3**

### Property 6: The slider, the stage name and both renderers' reading always agree

For any Page_State (any number as the Demo_Signal, any Playback phase or none, any switches, reduced motion, Display_Mode and picture kind), `pageModel` returns without throwing, a second call with the same state deep-equals the first, and, with `N = shownSignal(demoSignal)`: `N` is a whole number from 0 to 100 that is 0 when the sanitised Demo_Signal is 0, 1 when it is above 0 and below 1, and its floor otherwise; `stageForSignal(N)` equals `stageForSignal` of the sanitised Demo_Signal; the view's `sliderValue` is `N`; its `stage` is `stageForSignal(N)` and its `stageName` is `STAGE_NAMES[stage]`; its `liveReading` deep-equals `readingForSignal(N)`, so `liveReading.stage` is the stage named by `stageName`; and `valueText` is exactly `Signal N of 100, <stageName>`. Moreover, for any two Effects_Models, any such view and any frame time, `deviceFrame` gives each model the FrameInput whose `reading`, `showControl` and `idle` are those of `modelFrame(model, view.liveReading, nowMs)` and whose `calm` and `muteSound` are the view's, so the TV and the phone are driven by the same Live_Reading.

**Validates: Requirements 7.3, 7.4, 7.5, 7.6, 7.7, 7.9, 12.4**

### Property 7: The Decay_Button and the Playback_Status follow the Playback

For any Page_State, the view's `decayLabel` is "Stop" exactly when the Playback phase is `drain`, `hold` or `refill`, and "Watch it decay" when no Playback runs or the phase is `done`; and its `playbackStatus` is "Draining as if you were scrolling a feed." in `drain`, "No signal left." in `hold`, "Refilling as if you had closed the feed." in `refill`, and "Drag the signal, or watch it decay." otherwise.

**Validates: Requirements 9.1, 9.5, 9.6, 9.7, 9.8**

### Property 8: Calm, sound and Display_Mode settings are applied as stated

For any Page_State, the view's `calm` equals `calmFlag(reducedMotion, calmSwitch)` and its reduced-motion note is present exactly when `reducedMotion` is true; `videoMuted` is true exactly when the Sound_Switch is off; `muteSound` is true whenever the Sound_Switch is off or the picture is not a video; the Sound_Switch is disabled exactly when the picture is not a video, with the canvas note present exactly when the picture is the Broadcast_Canvas; `showTv` is false exactly for `phone`, `showPhone` is false exactly for `tv`, and `showSound` equals `showTv`. And for any TV_Look `hissLevel` (any number) and any muted, paused, mute-setting and visibility flags, `hissGain` with the Broadcast_Video's volume of 0.5 is at most 0.15, and is 0 whenever the view's `muteSound` or `videoMuted` is true.

**Validates: Requirements 12.6, 14.4, 15.2, 15.5, 15.6, 15.7**

### Property 9: The Stage_Announcer is throttled and ends on the current stage

For any Stage_Announcer state, wanted text and frame time, `announceStage` reports a change exactly when the wanted text differs from the state's text, the time is finite and at least 1000 ms have passed since the state's last change; the first call from `startStageAnnouncer()` with a finite time always changes. For any sequence of (wanted text, non-decreasing time) pairs, successive changes are at least 1000 ms apart; and when the wanted text equals some `T` at every call from a time `t` onwards and calls keep arriving, the region holds `T` at every call from the later of `t` and (the last change before `
t`) + 1000 ms onwards.

**Validates: Requirements 16.4**

### Property 10: The rule texts carry the configured numbers

For any valid configuration, `ruleTexts(config)` returns four strings in the order passive, intentional, away, focus, where rule 0 contains `decimalText(passiveDrainPerMinute)`, rule 1 contains `decimalText(intentionalDrainPerMinute)`, rule 2 contains `decimalText(awayRefillPerMinute)`, and rule 3 contains both `decimalText(focusSessionMinutes)` and `decimalText(focusBonus)`; and `decayNote(config)` contains `decimalText(demoMultiplier)`. For any finite number `n`, `decimalText(n)` matches `/^-?\d+(\.\d*[1-9])?$/` (base-10 digits, no exponent, no trailing zeros) and `Number(decimalText(n))` equals `n` (with -0 written as "0").

**Validates: Requirements 4.2, 4.3, 4.6**

### Property 11: The repository address and the try-it address agree

For any owner and repository name in GitHub's allowed form (generated, including upper-case owners, dots, underscores and hyphens), `isRepoUrl` accepts `https://github.com/<owner>/<repo>` and `pagesUrlFor` of it is exactly `https://<owner in lower case>.github.io/<repo>/`; for any string that is not the empty string or such an address (trailing slash, query, fragment, `http:`, another host, an empty or over-long part, a `<owner>.github.io` repository, arbitrary junk), `isRepoUrl` is false and `pagesUrlFor` is the empty string; `pagesUrlFor('')` is the empty string. The Demo_Check's own REPO_URL rule gives the same verdict as `isRepoUrl` on every generated string.

**Validates: Requirements 5.1, 5.2, 5.5**

### Property 12: The Broadcast is a pure, seamless loop with a crossing ghost

For any number `t`, `sceneAt(t)` returns without throwing, uses only Page_Palette colours, and deep-equals `sceneAt(t)` called again. For any whole-number `t` with `|t| + BROADCAST_LOOP_MS ≤ Number.MAX_SAFE_INTEGER`, `sceneAt(t)` deep-equals `sceneAt(t + BROADCAST_LOOP_MS)`. BROADCAST_LOOP_MS is from 10 000 to 60 000 ms, and for any whole-number loop start `s`, the ghost lies wholly left of the picture at some time in `[s, s + BROADCAST_LOOP_MS)` and wholly right of it at a later time in that interval, so it crosses the whole width at least once in every loop.

**Validates: Requirements 10.2, 10.3, 10.4**

### Property 13: The Broadcast never flashes

For any whole-number time `t` and every element of `sceneAt(t)`, the Relative_Luminance of the element's colour composited over the sky colour at the element's alpha differs by at most 0.1 from the same element's value in `sceneAt(t + 333)`; and the ghost, the only element that moves across light and dark areas, covers at most 6% of the picture at every time.

**Validates: Requirements 10.7, 18.2**

### Property 14: The Broadcast is drawn at most 30 times a second

For any sequence of animation-frame times (any numbers, including repeats, backwards jumps and NaN) and any Calm_Flag, running `shouldDrawBroadcast` over the sequence and recording each accepted time as the new last draw gives draw times that are finite and strictly increasing, at least BROADCAST_MIN_INTERVAL_MS apart, and (when calm) at least STILL_REFRESH_MS apart; so at most one draw happens per frame and no half-open 1000 ms window holds more than 30 draws.

**Validates: Requirements 10.10, 19.1**

### Property 15: Avatars and photos are deterministic, in bounds and in palette

For any string as a handle, `avatarShapes(handle)` deep-equals `avatarShapes(handle)` called again (and on a copy of the string); every shape lies inside the unit box; every colour is an Avatar colour of the Page_Palette; and the figure colour differs from the background colour with a contrast ratio of at least 3:1 by `relativeLuminance`. For every PhotoKind, `photoShapes(kind)` is deterministic, lies inside the unit box and uses only Page_Palette colours.

**Validates: Requirements 11.3, 11.4, 18.3**

### Property 16: The Page_Palette is safe to look at and legible

For every colour in PAGE_COLOURS, `isSaturatedRed` is false; for every pair in TEXT_PAIRS, the WCAG 2 contrast ratio computed from `relativeLuminance` is at least 4.5:1; and for every pair in FOCUS_PAIRS it is at least 3:1.

**Validates: Requirements 16.2, 16.7, 18.3**

## Error Handling

| Input problem | Behaviour |
|---|---|
| Any Query_String, including junk and malformed escapes | `parseOptions` is total; bad `signal` gives `null` (the Opening_Signal), bad `calm` false, bad `mode` `both` (Requirement 6.1 to 6.6) |
| Demo_Signal NaN or infinite | `shownSignal` sanitises it with `sanitiseSignal` (NaN as 100, clamped) (Requirement 7.9) |
| Playback_Clock reading negative, NaN or infinite | negative and NaN count as 0, +Infinity as done (Requirement 8.3) |
| `awayRefillPerMinute` 0 in some configuration | Refill_Duration is Infinity; the refill stays at 0 and the Playback ends only when stopped; the page itself always uses DEFAULT_CONFIG |
| Tab hidden during a Playback | no frames, no clock advance; resumes from the same point (Requirement 8.11, 19.2) |
| A visible frame after a long stall | the clock advances by at most 250 ms (MAX_CLOCK_STEP_MS) |
| `captureStream` missing or throws, or no `playing` within 2000 ms of page-frame time | the canvas is the Picture_Source; Sound_Switch disabled with "Sound needs a browser that can stream a canvas." (Requirement 10.12, 15.6) |
| `video.play()` rejects | rejection caught; the 2000 ms fallback applies |
| A renderer throws and destroys itself | that Device shows its clean picture and "The effect stopped in this browser. Reload to try again." under it; all else carries on (Requirement 20.1, 20.2) |
| A renderer cannot be built | `mount*Renderer` calls `onError` and returns an inert handle; same as above |
| Pixel_Filter_Check fails | the Phone_Renderer uses its Pixel_Fallback; no message (Requirement 20.3) |
| `crypto.getRandomValues` missing or throws | fixed Seeds 1 (TV) and 2 (phone) (Requirement 20.5) |
| `matchMedia` missing | reduced motion counts as false; the Calm_Switch still works |
| Web Audio fails when the Sound_Switch is turned on | the TV_Renderer ends only the sound (its own rule); the switch stays on with no sound |
| The page loop's own step throws | its error guard stops the page loop silently; the renderers keep their own loops; no uncaught error (Requirement 20.4) |
| Scripts do not run | the static headline, sentence, How_It_Works, Install_Steps and the noscript line show (Requirement 16.9) |
| REPO_URL empty or malformed at build time | the Demo_Check reports it; `build:demo` exits 1; the Pages_Workflow deploys nothing (Requirement 5.5, 22.3) |
| `dist-demo/` missing, unreadable, or with junk files | `checkDemo` reports problems and never throws (Requirement 2.8) |

No pure function this spec adds throws: `parseOptions`, `formatOptions`, `playbackTimes` (for valid configurations), `playbackAt`, `stepPlaybackClock`, `shownSignal`, `pageModel`, `deviceFrame`, `announceStage`, `decimalText`, `ruleTexts`, `decayNote`, `sceneAt`, `shouldDrawBroadcast`, `hashHandle`, `avatarShapes`, `photoShapes`, `isRepoUrl` and `pagesUrlFor` are total over their declared argument types.

## Testing Strategy

- **Tools.** Vitest in the Node environment and fast-check, at least 200 runs per property (`numRuns: PROPERTY_RUNS`, 200, from `tests/engine/arbitraries.ts`, above the 100-run minimum). No DOM library is added; the pure modules need none.
- **Property tests.** Each Correctness Property above is one property-based test in a `*.property.test.ts` file under `tests/demo/`, titled with its number and the requirements it validates, with a comment tag above it in the form **Feature: try-it-page, Property {number}: {property_text}**. Property tests use fast-check; none is written from scratch. Property 11's Demo_Check agreement half imports `scripts/demo-check.mjs` through its `.d.mts` types.
- **Arbitraries** in `tests/demo/arbitraries.ts`, reusing `validConfigArb`, `anySignalArb` and `PROPERTY_RUNS` from `tests/engine/arbitraries.ts` and `signalArb` (with the stage edges) from `tests/content/arbitraries.ts`:
  - `queryStringArb`: entries built from names (`signal`, `calm`, `mode`, case variants such as `Signal`, unknown names, empty names) and values (grammar matches such as `45`, `+7`, `-3`, `.5`, `12.`, `99.5`, `100.49`, long digit runs, near misses such as `1e2`, `0x10`, `Infinity`, ` 45`, `45 `, `4 5`, `１２`, `%34%35`, `%2B5`, `%ZZ`), joined with `&` and optional leading `?`, plus `fc.string()` and `fc.string({ unit: 'binary' })` junk;
  - `pageOptionsArb` and `pageStateArb` (Demo_Signal from `anySignalArb`, Playback phase or null, booleans, modes, picture kinds);
  - `clockArb` (negatives, NaN, ±Infinity, the exact phase boundaries for the generated config and values 1e-9 either side) and `frameSequenceArb` (time and visibility pairs with backwards jumps and gaps);
  - `ownerArb` and `repoArb` in GitHub's allowed forms and `badRepoUrlArb` near misses;
  - `handleArb` (any string, and the nine real handles).
- **Example-based tests** for the criteria the prework marked EXAMPLE:
  - `options.ts`: the screenshot list (`formatOptions` for the six Stage_Midpoints in each mode and with `calm=1`) parses back to the intended states; `?` and the empty string both give the defaults; `OPENING_SIGNAL` is 45 and in stage 2 (Requirement 3.5).
  - `playback.ts`: DEFAULT_CONFIG gives 25 000, 33 000 and 133 000 ms and signal 0 at 25 000 ms (Requirement 8.7).
  - `rules.ts`: the four DEFAULT_CONFIG sentences exactly; the passive rule names feeds, YouTube Shorts, autoplay and the YouTube home feed, the intentional rule names search, a direct link and a subscription, the away rule says no tracked site is in the active tab, the focus rule says once on completion and nothing for an abandoned session (Requirement 4.1, 4.4); `index.html` holds exactly `ruleTexts(DEFAULT_CONFIG)`, `decayNote(DEFAULT_CONFIG)`, the three fixed How_It_Works sentences, the headline, the explanation sentence and the three Install_Steps (Requirement 3.3, 4.5, 5.6).
  - `scene.ts`: the canvas is 640 × 480 (Requirement 10.8); the scene holds a sky, a moon, at least two clouds, a ghost and the caption (Requirement 10.1); every caption character has a glyph in `GLYPHS` (Requirement 10.5); at least four scene colours with saturation above 0.25 differ in hue pairwise by at least 30° (Requirement 10.6); the ghost is fully inside the picture at CALM_SCENE_MS (Requirement 10.9).
  - `feed-data.ts`: nine posts, five with a Feed_Photo, every text at most 140 characters, every handle unique and starting with `@`, every photo with a non-empty `alt` (Requirement 11.1, 11.2, 11.7).
  - `links.ts` and `src/popup/try-it.ts`: `isRepoUrl(REPO_URL)` and `TRY_IT_URL === pagesUrlFor(REPO_URL)` (Requirement 5.1, 5.2); when the popup's `displayedSignal` exists, it equals `shownSignal` on `signalArb` samples.
  - `devices.ts` and `main.ts` against a fake `RenderEnv` (from the reception-effects test helpers) with spy renderers: `viewFor` called twice with one timestamp steps the clock once and returns the same object (Requirement 7.6); a `?signal=30` start gives both renderers a first-frame reading of 30 and no Playback (Requirement 6.12); slider input ends a Playback (Requirement 7.2); the Decay_Button starts at 100 and stops keeping the value (Requirement 9.2, 9.3); a `done` sample ends the Playback at 100 (Requirement 8.12); a use on one device changes only that device's model and neither the Demo_Signal nor the Playback, and the first use gives a Burst of FIRST_BURST_MS and the next a shorter one (Requirement 13.1 to 13.4); a change of the Live_Reading, the Calm_Flag or the Sound_Switch wakes both handles on the next frame (Requirement 12.7, 14.2, 15.3, 15.4); `onError` from one renderer shows its failure line only (Requirement 20.1, 20.2); missing `crypto` gives Seeds 1 and 2 (Requirement 20.5); a failing `captureStream` or 2000 ms of frames without `playing` selects the canvas (Requirement 10.12).
- **Source scans** (extending `tests/source-scan.ts`) over `src/demo/**`: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, `setTimeout`, `setInterval`, `.focus(`, `history.`, `location.` writes, `scrollTo`, `scrollTop =`, `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, `serviceWorker`, `AudioContext` or `new Audio` (Requirement 2.3, 2.5, 6.13, 11.8, 15.8, 16.5, 21.4); no `github.com/` outside `links.ts` (Requirement 5.8); no `href` starting with `chrome:` (Requirement 5.7); no numeric literal stage thresholds and no import of a Look_Function, Schedule, slew or antenna module from `src/demo/` other than through `effects-model.ts` (Requirement 12.5, 18.1); no image file other than the icon referenced (Requirement 3.6, 18.5); `styles.css` has no `@font-face`, `url(http`, `@keyframes`, or colour literal outside PAGE_COLOURS (Requirement 2.4, 14.5, 18.3); a list of real brand and network names (broadcasters, phone makers, carriers, social networks) does not appear in `src/demo/` except the allowed product words (Requirement 18.4).
- **Lint blocks** in `eslint.config.js`:
  - every `src/demo/**/*.ts`: `@typescript-eslint/no-restricted-imports` for `**/platform`, `**/background`, `**/intent`, `**/popup` (and their `/**`) and `**/shared/selectors`; `no-restricted-globals` for `chrome`; `no-restricted-syntax` for `innerHTML`, `outerHTML`, `insertAdjacentHTML` and `document.write` (Requirement 21.3, 21.4);
  - the Pure_Demo_Modules (`options`, `playback`, `page-model`, `announcer`, `device-frame`, `rules`, `scene`, `draw-gate`, `shapes`, `feed-data`, `avatar`, `photo`, `palette`, `links`): the same import restrictions plus the DOM-using content modules (`**/shared/dom`, `**/tv/renderer`, `**/phone/renderer`, …), `no-restricted-globals` for `chrome`, `window`, `document`, `location`, `navigator`, `matchMedia`, `crypto`, `requestAnimationFrame`, `setTimeout`, `setInterval` and `performance`, and `no-restricted-properties` for `Date.now`, `performance.now` and `Math.random` (Requirement 21.2). Flat config takes each rule from the last matching block, so this block repeats the shared restrictions.
  - The existing `no-explicit-any` rule bans `any`; `tsc --noEmit` covers `src/demo/` and `src/popup/try-it.ts` (Requirement 21.5).
- **Demo_Check tests** (`tests/scripts/demo-check.test.ts`) on sample folders written to a temporary directory: a clean sample passes; one sample per fault fails with a problem naming it: each `FORBIDDEN_CODE` pattern, each `chrome.*` API, each storage name, a font file, an inline script, an `on*` attribute, a missing or weakened policy, an absolute asset path, a missing icon, a foreign `https:` URL, an over-budget bundle, an empty or malformed REPO_URL and an unreadable folder; REPO_URL-prefixed addresses and `http://www.w3.org/` namespaces pass; `readRepoUrl` reads the real `links.ts` (Requirement 2.6 to 2.8, 5.5, 19.6). `FORBIDDEN_CODE` exported from `dist-check.mjs` is the list the Demo_Check uses, and the existing Dist_Check tests still pass.
- **Build example test**: `npm run build:demo` with a temporary valid REPO_URL writes `dist-demo/index.html`, one script, one stylesheet and the icon, all with relative paths; with the empty REPO_URL it exits 1 (Requirement 1.2, 1.3, 1.7, 1.8); `dist/` and `.fixture/` are unchanged by it (Requirement 1.5). `package.json` holds both scripts and `.gitignore` lists `dist-demo/` (Requirement 1.1, 1.6).
- **Workflow test**: a small test parses `.github/workflows/pages.yml` as text and asserts the triggers, the step order, `node-version: 22`, `actions/*` only with `@v<major>` tags, the per-job permissions, the empty top-level permissions, the `github-pages` environment, `needs: build` and `cancel-in-progress: false` (Requirement 22.1 to 22.7).
- **Browser checks** by the effects-artist agent with Playwright on the Demo_Server: screenshots for each Stage_Midpoint in `mode=tv` and `mode=phone`, with and without `calm=1`; the full page at 1280 × 720 (nothing scrolls), 720, 360 and 2560 px wide and at 200% zoom; a full Playback with the network log showing only the page's own files and the console empty; the tab order; the antenna and raise-phone bursts shrinking; the canvas fallback when `captureStream` is removed; the noscript view; a 10-second performance trace at signal 10 in `both` mode at 1280 × 800 averaging at least 55 fps (Requirement 2.1, 3.4, 3.7, 10.11, 11.5, 12.8, 14.6, 16.1, 16.8, 17.1 to 17.7, 19.4).
- **The reviewer agent** checks the finished page against `accessibility.md`, the privacy and local-only rules, the artwork rule and the product principles before the spec is closed (Requirement 18.4, 18.5, 18.6).

## Decisions taken in design (reviewable)

These are not settled by `requirements.md`:

1. **Channel and programme.** The lower-third caption reads "CH 13 HOLLOWMERE" and "Moon Watch, live till dawn". Hollowmere is an invented town; there is no call sign, network or logo.
2. **Sample accounts.** The nine invented accounts in the Sample_Post table, all from the same fictional town, with whimsical names chosen so none reads as a real person or brand. The operator should still check them against real accounts before publishing.
3. **Feed photo subjects.** Four kinds drawn in code: moon over roofs, a loaf, kites, a cat on a sill, on five of the nine posts.
4. **Screen_Label instead of `role="img"` on the TV_Screen.** ARIA makes the children of `role="img"` presentational, which would hide the Antenna_Control. The accessible name goes on a `role="img"` element inside the TV_Screen, beside the picture and under the Shadow_Host. Requirement 16.3 has been reworded to match: the accessible name comes from an element with the role `img` that sits inside the TV_Screen, covers it and contains no interactive control.
5. **Phone renderer mount.** The Phone_Renderer is mounted on the Phone_Screen, not `document.documentElement`, to keep the Raise_Phone_Control in visual tab order. As a consequence the Device CSS must avoid every property that creates a containing block or breaks backdrop layers on ancestors of either Mount_Point.
6. **No timers.** All waits are measured on rAF timestamps. The 2000 ms video wait therefore pauses while the tab is hidden.
7. **Clock step cap.** The Playback_Clock advances at most 250 ms per frame, so a stall cannot skip a phase.
8. **Broadcast timing.** The Broadcast_Loop is 24 000 ms, the draw cap is one draw per 1000/30 ms, and in Calm_Mode the same still frame is repainted once a second so the captured stream keeps delivering frames.
9. **URL decoding.** Each query part is percent-decoded with `decodeURIComponent` and `+` is not a space, so `?signal=+5` means +5. A part that fails to decode is used as written.
10. **REPO_URL rule.** Owners follow GitHub's 39-character rule; a `<owner>.github.io` repository is rejected, because its Pages address is the site root and not `/<repo>/`.
11. **Shared forbidden-code list.** `scripts/dist-check.mjs` exports `FORBIDDEN_CODE`. This is the only change to an existing script.
12. **Demo_Server with Demo_Check problems.** `npm run demo` still serves the page when only the Demo_Check fails (for example while REPO_URL is empty) and prints the problems as warnings. `build:demo` still exits 1, so deploys stay blocked.
13. **Minified demo build.** The try-it page build is minified, which keeps it inside the 400 KB budget. The extension Build stays unminified.
14. **CSP `style-src 'unsafe-inline'`.** The renderers set inline styles on their own nodes, as the fixture's policy already allows. `script-src` stays `'self'`.
15. **Icon.** `index.html` links the extension's `public/icons/icon-32.png` directly, and Vite emits a hashed copy with `assetsInlineLimit: 0`. No copy of the icon is kept in the source tree.
16. **No-script view.** The `scripting` media feature switches between the drawn headline and the plain `h1`. The demonstration area is empty under `scripting: none`, and a `noscript` line explains why.
17. **Stage_Name in the DOM.** The visible Stage_Name is `aria-hidden`, because the slider's `aria-valuetext` and the Stage_Announcer already carry it to screen readers.
18. **Action versions.** The workflow pins `actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-pages-artifact@v3` and `actions/deploy-pages@v4`. The design could not check for newer majors (there was no web access). Bump them if newer majors exist when the workflow is written. `actions/configure-pages` is not used.
