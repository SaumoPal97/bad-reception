# Design Document

## Overview

The popup is the only surface where Bad Reception uses words. It opens from the toolbar button and shows the shared signal as a reception meter, says in one plain sentence what is happening to the signal now, runs the focus session, and holds the three settings. Like the Effects, it never decides the signal: it reads the Stored_State the Service_Worker keeps, projects it with the same `settle` function, and turns that projection into a plain View_Model with one pure function.

The work splits the same way as the reception-effects spec, so that every rule about what the popup shows can be checked in plain Node tests:

1. **Pure decisions** (no DOM, Chrome, timer, clock or random source), all in `src/popup/`. The View_Builder turns the last read Stored_State and a clock reading into a plain View_Model. Its text helpers format the Signal_Text, the Activity_Text, the Countdown, the Outcome_Text, the Session_Length_Text and the Demo_Label. The Announcer decides, from pure inputs, when the Live_Region may change. The Popup_Palette lists every colour the popup defines.
2. **Thin DOM** (`src/popup/`). The Popup_Page is a static `popup.html`, one stylesheet and one script. The Popup_Controller reads storage through the Platform_Adapters, rebuilds the View_Model on a timer, writes the View_Model to pre-built DOM nodes, nudges the Service_Worker and sends the Control_Messages. The Bitmap_Meter draws the reception bars and the Displayed_Signal with the shared Bitmap_Font onto a small canvas. No module in `src/popup/` uses `innerHTML`, an inline script or an inline handler.
3. **Build and one state change.** The manifest gains `action.default_popup`, the Build writes the three popup files into `dist/`, the Dist_Check gains popup checks, and the extension-shell Stored_State gains one field, `focusAbandonedBy`, set by the Event_Reducer (Requirement 18), so the popup can say why a session was abandoned.

Design decisions, following the reasoning already recorded in `requirements.md`:

- **One pure Settler, one more caller.** The popup projects the Stored_State with the engine's `settle`, exactly as the Service_Worker and the content scripts do, so the popup, the TV and the phone never disagree about the signal (Requirement 2.6, Property: the popup projection equals the stored projection). The View_Builder reads the clock only through an argument, never itself.
- **Displayed, not live, as an integer.** The Displayed_Signal is the projected `signal` rounded down, except that a signal above 0 and below 1 shows as 1, and exactly 0 shows as 0. Rounding down keeps the number inside the same stage as the signal (a signal of 79.6 shows "79" with 4 bars, not "80" with 5), and the special case keeps "0" only for Off-air. The bars, the Stage_Name and the Signal_Text are all computed from the Displayed_Signal, so the number, the bars and the stage name always agree (Requirement 6.1, 6.2, 6.3).
- **Bars from the stage, like the phone.** The Bar_Count is `5 − Displayed_Stage`, the same mapping as the phone Reception_Indicator: 5, 4, 3, 2, 1, 0 for stages 0 to 5 (Requirement 5.1). It is a pure function of the stage, so it is the same for every signal within a stage, never rises as the signal falls, and is 5 only in stage 0 and 0 only at signal 0 (Requirement 5.2, 5.3, 5.4).
- **Everything the popup shows comes from the View_Model.** The Popup_Controller takes every text, number and control state it writes to the DOM from the View_Model (Requirement 4.6). The View_Builder keeps no state between calls and never throws for any valid Stored_State and any number as the clock, including NaN and infinities (Requirement 4.2, 4.3).
- **One focus button.** Start and cancel are one `button` whose label and action change in place, so keyboard focus stays on it when a session starts or ends, and the View_Model offers exactly one Focus_Action (Requirement 8.1, 8.2, 8.7).
- **No new message.** The popup reuses the extension-shell Control_Messages. The once-a-second Nudge is a `get-state` message, which already settles and writes the Stored_State, so a demo-mode focus session completes in storage within about one second of its Session_End (Requirement 3). The Demo_Slider uses the existing `set-signal`, which the Event_Reducer accepts only while demo mode is on.
- **Projected, not opened.** Opening the popup does not change the Activity, because the content scripts report document visibility, not window focus. The Activity is `combinedContextAt` of the projected tabs at the projection's `settledAtMs`, which is the context the Settler drains with at that moment (Requirement 7.6).
- **Throttled announcements.** One visually hidden polite Live_Region holds the Announce_Text. The Announcer changes it only when the text differs from the text last put there and at least the Announce_Interval (5000 ms) has passed since that change (Requirement 16.3, 16.4, 16.5). The visible Signal_Text is not a live region; the only other live region is the Status_Line.
- **Before the first read.** Until the first storage read succeeds the View_Model is marked not loaded: "Tuning in…" shows in place of the Signal_Text and every control is disabled, instead of showing the fresh state's 100, which could be wrong (Requirement 4.5, 19.1).
- **One new stored field.** The Stored_State gains `focusAbandonedBy` (`cancel`, `tracked-site` or `null`), set by the Event_Reducer. `version` stays 1; a state written before this change has no such field, and the State_Repairer gives it `null`, so no migration is needed (Requirement 18).
- **Purity lint.** The View_Builder, the Announcer, the text helpers and the Popup_Palette get the same lint restrictions as the pure effects modules: no `chrome`, DOM, timer, clock or random source (Requirement 22.1, 22.2).

## Architecture

```
public/
  manifest.json          add action.default_popup = "popup.html"; permissions stay storage, alarms
src/
  engine/
    state.ts             StoredState gains focusAbandonedBy; repairState, settle unchanged otherwise
  background/
    events.ts            reduceEvent sets focusAbandonedBy (Requirement 18.2-18.4, 18.7)
  popup/
    view-model.ts        pure: buildView (the View_Builder), ViewModel, FocusAction
    text.ts              pure: signalText, stageName, activityText, countdownText,
                         sessionLengthText, outcomeText, demoLabel, focusHint, displayedSignal
    announcer.ts         pure: announce (the Announcer), AnnouncerState, ANNOUNCE_INTERVAL_MS
    palette.ts           pure: POPUP_PALETTE, POPUP_COLOURS
    try-it.ts            TRY_IT_URL constant (empty string for now)
    controller.ts        Popup_Controller: adapters + page env in, timers, reads, messages
    page.ts              builds the static DOM tree, binds nodes, applies a ViewModel
    meter.ts             Bitmap_Meter: draws bars + Displayed_Signal on a canvas
    popup.html           loads popup.css and popup.js by src; no inline script or handler
    popup.css            the stylesheet (system font, Popup_Palette variables)
    main.ts              popup entry: builds chromePlatform + page env, starts the controller
scripts/
  build.mjs             add a fourth pass that writes popup.html, popup.js, popup.css
  dist-check.mjs        add popup checks (Requirement 21.3)
tests/
  popup/                mirrors src/popup/; *.property.test.ts for properties
```

Dependency direction:

- `view-model.ts` depends on `text.ts`, `src/content/shared/stages.ts` (`stageForSignal`, `STAGE_THRESHOLDS`), and the engine as types plus `settle`, `combinedContextAt`, `activeConfig` (all pure). `text.ts` depends only on `stages.ts` and engine types. `announcer.ts` and `palette.ts` depend on nothing. None of these four imports `src/platform/`, the DOM or a timer (Requirement 22.1, 22.2).
- `controller.ts` depends on `view-model.ts`, `announcer.ts`, `try-it.ts`, `page.ts`, and the `Platform` and a small `PageEnv` passed in as arguments (Requirement 22.3). It reads the clock only through `platform.clock`.
- `page.ts` and `meter.ts` depend on `view-model.ts` (types), `text.ts`, `palette.ts` and `src/content/shared/bitmap-font.ts`. They build DOM with `createElement`/`createElementNS` and set text only through `textContent` (Requirement 20.3).
- `main.ts` depends on `controller.ts`, `src/platform/` (`chromePlatform`) and `page.ts`. It is the only popup module that touches `chrome`, through the adapters.

```mermaid
flowchart TD
  main[popup/main] --> platform[platform adapters]
  main --> controller[popup/controller]
  main --> page[popup/page]
  controller --> view[popup/view-model]
  controller --> announcer[popup/announcer]
  controller --> tryit[popup/try-it]
  controller --> page
  page --> meter[popup/meter]
  page --> text[popup/text]
  page --> palette[popup/palette]
  meter --> font[content/shared/bitmap-font]
  view --> text
  view --> settle[engine settle, combinedContextAt, activeConfig]
  view --> stages[content/shared/stages]
  text --> stages
```

### The read, project, render loop

```mermaid
sequenceDiagram
  participant Chrome
  participant C as Popup_Controller
  participant S as storage adapter
  participant V as View_Builder (pure)
  participant P as Popup_Page (DOM)
  Chrome->>C: popup opens (main starts the controller)
  C->>S: get('state')
  C->>C: send one Nudge (get-state)
  S-->>C: value -> repairState -> last read Stored_State
  loop every Refresh_Interval (250 ms) while open
    C->>V: buildView(lastRead, clock.now())
    V-->>C: ViewModel
    C->>P: apply(ViewModel); Announcer may change the Live_Region
  end
  loop every Nudge_Interval (1000 ms) while open
    C->>Chrome: get-state (settles and writes storage)
  end
  S-->>C: onChanged('state') -> read again -> new last read
```

## Components and Interfaces

### popup/text.ts: the formatting helpers

```ts
import type { Stage } from '../content/shared/stages';

/** The Displayed_Signal: 0 at exactly 0, 1 above 0 and below 1, else the signal rounded down. */
export function displayedSignal(projectedSignal: number): number;

/** "Signal N of 100", N the Displayed_Signal in base-10 digits. */
export function signalText(displayed: number): string;

/** Clear, Weak, Poor, Bad, Failing, Off-air for stages 0..5. */
export function stageName(stage: Stage): string;

/** "Signal N of 100, <Stage_Name>" for the Live_Region. */
export function announceText(displayed: number, stage: Stage): string;

export type Activity = 'passive' | 'intentional' | 'away';

/** The one sentence about what is happening to the signal now (Requirement 7). */
export function activityText(activity: Activity, displayed: number, projectedSignal: number): string;

/** "M:SS left" from a running session's own startedAtMs, lengthMs and the projection time. */
export function countdownText(startedAtMs: number, lengthMs: number, settledAtMs: number): string;

/** The remaining whole seconds, clamped to 0..ceil(lengthMs/1000). */
export function countdownSeconds(startedAtMs: number, lengthMs: number, settledAtMs: number): number;

/** "N-minute" for a whole number of minutes, else "N-second" with N seconds rounded up. */
export function sessionLengthText(lengthMs: number): string;

/** The Outcome_Text for a focus session that is not running (Requirement 10). */
export function outcomeText(
  focus: { status: 'completed' | 'abandoned' } | null,
  focusAbandonedBy: 'cancel' | 'tracked-site' | null,
  focusBonus: number,
): string;

/** The focus hint for the current Focus_Action and demo mode (Requirement 8.8-8.10). */
export function focusHint(
  action: 'start' | 'cancel',
  demoMode: boolean,
  focusSessionMinutes: number,
  demoLengthSeconds: number,
): string;

/** "Demo mode is on: time runs <demoMultiplier> times faster." or null when demo is off. */
export function demoLabel(demoMode: boolean, demoMultiplier: number): string | null;
```

Every helper is pure, total and reads no clock. Key rules:

- `displayedSignal` clamps its input to 0..100 first (NaN counts as 100, matching `readingForSignal`), then: 0 when the value is exactly 0; 1 when it is above 0 and below 1; otherwise `Math.floor`. The result is always an integer from 0 to 100 (Requirement 6.1, 6.2). Because `stageForSignal` is monotone and each threshold is a whole number, `stageForSignal(displayedSignal(s))` equals `stageForSignal(s)` for every `s` in 0..100: rounding down never crosses a threshold, since a value in `[t, t+1)` floors to a value in the same stage, and the special cases keep stage 4 for `(0,1)` and stage 5 for 0.
- `countdownSeconds` is `ceil(clamp(startedAtMs + lengthMs − settledAtMs, 0, lengthMs) / 1000)`. The clamp to `[0, lengthMs]` makes it never negative and never more than `ceil(lengthMs / 1000)`, and `settledAtMs` only grows as the clock advances (the Settler's `settledAtMs` is the Effective_Time, which never runs backwards), so the countdown never increases over time (Requirement 9.3, 9.4). `countdownText` writes it as `M:SS` with the seconds zero-padded to two digits, followed by " left".
- `sessionLengthText`: when `lengthMs` is a whole number of minutes (`lengthMs % 60000 === 0`), "N-minute" with N the minutes; otherwise "N-second" with N `ceil(lengthMs / 1000)` (Requirement 8.3, the Session_Length_Text glossary entry).
- `activityText` returns the five sentences of Requirement 7, choosing on the Activity and whether the Displayed_Signal (for passive/intentional) or the projected signal (for away) is at its extreme. The away sentences split on the projected signal being below or equal to 100 (Requirement 7.4, 7.5).
- `outcomeText` returns the Requirement 10 sentences, using `focusBonus` from the Active_Config for the completed case ("added up to N signal (the maximum is 100)", true in every case because the stored state does not record the smaller gain near 100).

### popup/view-model.ts: the View_Builder

```ts
import type { StoredState } from '../engine';

export type FocusAction = 'start' | 'cancel';

/** Everything the Popup_Controller writes to the DOM. Plain data only. */
export interface ViewModel {
  readonly loaded: boolean;
  readonly displayedSignal: number;     // integer 0..100; 0 when not loaded
  readonly barCount: number;            // integer 0..5; 0 when not loaded
  readonly signalText: string;          // "Signal N of 100", or "Tuning in…" when not loaded
  readonly stageName: string;
  readonly announceText: string;
  readonly activityText: string;
  readonly focusAction: FocusAction;
  readonly focusLabel: string;
  readonly focusHint: string;
  readonly countdown: string | null;    // "M:SS left" while a session runs, else null
  readonly outcome: string | null;      // Outcome_Text when no session runs, else null
  readonly demoLabel: string | null;    // present exactly when demo mode is on
  readonly demoSliderValue: number | null; // the Displayed_Signal when demo mode is on, else null
  readonly settings: {
    readonly calmEffects: boolean;
    readonly muteEffectsSound: boolean;
    readonly demoMode: boolean;
  };
  readonly controlsDisabled: boolean;    // true exactly when not loaded (Requirement 15.7)
}

/**
 * Builds the View_Model (the View_Builder).
 *
 * Invariants:
 * - pure and total: never throws for any valid Stored_State (or undefined) and
 *   any number as nowMs, including NaN and infinities; keeps no state between
 *   calls; uses no Chrome API, DOM, storage, timer, clock or random source;
 *   never mutates its input;
 * - given no Stored_State, returns a not-loaded View_Model: loaded false,
 *   signalText "Tuning in…", controlsDisabled true, every control value a safe
 *   default (focusAction start, countdown/outcome/demoLabel/demoSliderValue
 *   null);
 * - otherwise projects the state with settle(state, nowMs); the Displayed_Signal
 *   is displayedSignal(projected.signal), an integer 0..100 whose stage equals
 *   stageForSignal(projected.signal); barCount is 5 - that stage;
 *   signalText is "Signal N of 100" with N the Displayed_Signal;
 * - offers exactly one FocusAction: cancel while projected.focus is running,
 *   start otherwise; the two are never offered together;
 * - holds a demoLabel exactly when the projected demoMode setting is true, and
 *   a demoSliderValue (the Displayed_Signal) under the same condition;
 * - every field is a plain string, finite number, boolean or null.
 */
export function buildView(state: StoredState | undefined, nowMs: number): ViewModel;
```

`buildView`:

1. When `state` is `undefined`, returns the not-loaded View_Model (Requirement 4.5, 19.1).
2. Otherwise `projected = settle(state, nowMs)` and `config = activeConfig(projected.settings)`. Because `settle` is total and returns a `signal` finite in 0..100, every downstream value is finite (Requirement 2.6, 4.3).
3. `displayed = displayedSignal(projected.signal)`; `stage = stageForSignal(displayed)`; `barCount = 5 − stage`; `signalText = signalText(displayed)`; `stageName = stageName(stage)`; `announceText = announceText(displayed, stage)`.
4. `activity = combinedContextAt(projected.tabs, projected.settledAtMs)` (Requirement 7.6); `activityText` from the activity, the Displayed_Signal and the projected signal.
5. `focusAction` is `cancel` when `projected.focus?.status === 'running'`, else `start` (Requirement 8.1). The Focus_Control label and the focus hint follow the action, the Active_Config `focusSessionMinutes`, and demo mode; the start label uses the Session_Length_Text that a `start-focus` would give now (the configured length, divided by `demoMultiplier` while demo mode is on) (Requirement 8.3, 8.4, 8.8–8.10).
6. `countdown` is `countdownText(focus.startedAtMs, focus.lengthMs, projected.settledAtMs)` while the session runs, else `null` (Requirement 9.1, 9.2, 9.5, 9.6). The Countdown is computed from the running session's own `startedAtMs` and `lengthMs`, so a settings change mid-session does not move it.
7. `outcome` is `null` while a session runs, else `outcomeText(projected.focus, projected.focusAbandonedBy, config.focusBonus)` (Requirement 10).
8. `demoLabel` is present exactly when `projected.settings.demoMode` (Requirement 12.1, 12.2); `demoSliderValue` is the Displayed_Signal under the same condition, else `null` (Requirement 12.4).
9. `settings` mirrors the projected settings flags (Requirement 11.1); `controlsDisabled` is `false` (the not-loaded branch sets it `true`).

### popup/announcer.ts: the Announcer

```ts
export const ANNOUNCE_INTERVAL_MS = 5000;

/** The Live_Region's state between calls: the text last put there and when. */
export interface AnnouncerState {
  readonly text: string;          // the text currently in the Live_Region ("" before the first)
  readonly changedAtMs: number;   // when it was last put there (-Infinity before the first)
}

/** The empty start: no text has been announced yet. */
export function startAnnouncer(): AnnouncerState;

/**
 * Decides whether to change the Live_Region now (the Announcer).
 *
 * Invariants:
 * - pure and total: never throws; uses no DOM, timer, clock or random source;
 * - returns { changed: true, state: { text: want, changedAtMs: nowMs } } exactly
 *   when want !== state.text and nowMs - state.changedAtMs >= ANNOUNCE_INTERVAL_MS;
 *   otherwise returns { changed: false, state } unchanged;
 * - so successive changes are at least ANNOUNCE_INTERVAL_MS apart, and once the
 *   wanted text stays equal to some T from a time t onward, the Live_Region holds
 *   T from the later of t and (last change + ANNOUNCE_INTERVAL_MS) onward;
 * - the first call always changes (changedAtMs starts at -Infinity).
 */
export function announce(
  state: AnnouncerState,
  want: string,
  nowMs: number,
): { readonly changed: boolean; readonly state: AnnouncerState };
```

The Popup_Controller holds one `AnnouncerState`, calls `announce` each Refresh_Interval with the View_Model's `announceText` and the clock, and writes the text to the Live_Region only when `changed` is true (Requirement 16.2, 16.3). The visible Signal_Text is not a live region.

### popup/palette.ts: the Popup_Palette

```ts
import type { Rgb } from '../content/shared/colour';

/** Every colour the popup defines: tube-glass background, phosphor green, amber, focus ring. */
export const POPUP_PALETTE: { readonly [name: string]: Rgb };

/** Every colour as a flat list, so one test shows none is Saturated_Red (Requirement 14.5). */
export const POPUP_COLOURS: readonly Rgb[];
```

The palette holds a dark tube-glass background, the phosphor green of the meter and primary text, the amber of the Demo_Label and warnings, and the focus-ring colours. Every colour the popup draws, in the canvas and as a CSS variable in `popup.css`, comes from here. A property test checks that `isSaturatedRed` (from `src/content/shared/colour.ts`) is false for every colour, and that each text-on-background pair meets 4.5:1 with `relativeLuminance` (Requirement 14.1, 14.4, 14.5).

### popup/try-it.ts: the try-it link address

```ts
/** The try-it page's address, or "" while there is none. An https: URL when set. */
export const TRY_IT_URL = '';
```

While `TRY_IT_URL` is empty the popup shows no Try_It_Link; the try-it-page spec sets it to an `https:` address (Requirement 13.1, 13.2, 13.3). A test asserts the constant is either `""` or an absolute `https:` URL.

### popup/controller.ts: the Popup_Controller

```ts
import type { Platform } from '../platform';

/** The browser bits the controller needs, passed in so tests use fakes (Requirement 22.3). */
export interface PageEnv {
  /** Schedules a repeating callback; returns a handle to cancel it. */
  setInterval(cb: () => void, ms: number): number;
  clearInterval(handle: number): void;
  /** True when prefers-reduced-motion: reduce matches; notifies on change. */
  prefersReducedMotion(): boolean;
  onReducedMotionChange(listener: () => void): () => void;
  /** The pre-built, bound Popup_Page. */
  page: BoundPage;
}

export interface PopupController {
  stop(): void;
}

/**
 * Starts the Popup_Controller.
 *
 * Invariants:
 * - takes the Platform and the PageEnv as arguments and reads the clock only
 *   through platform.clock, so the same code runs under the Fakes;
 * - on start: reads `state` through the storage adapter and repairs it, sends
 *   one Nudge, and starts the Refresh_Interval (250 ms) and Nudge_Interval
 *   (1000 ms) timers; rebuilds the View_Model and updates the DOM every
 *   Refresh_Interval; reads again on every storage onChanged for `state` in the
 *   local area; applies a read only if no later-issued read already applied;
 *   stop() cancels both timers and every listener;
 * - changes the Stored_State only by sending Control_Messages; writes nothing to
 *   storage itself; raises no uncaught error and leaves no unhandled rejection.
 */
export function startController(platform: Platform, env: PageEnv): PopupController;
```

The Popup_Controller owns all impurity. Each Refresh_Interval it calls `buildView(lastRead, platform.clock.now())`, passes the View_Model to `env.page.apply`, and runs the Announcer. It:

- **Reads and projects** (Requirement 2). On open and on every `storage.onChanged` for `state` in `local`, it reads `state` through the adapter and repairs it with `repairState`. Each read carries a sequence number; a read is applied only when no later-issued read has already been applied (Requirement 2.3). Until the first read succeeds `lastRead` is `undefined`, so the View_Model is not loaded, and a failed read is retried every Nudge_Interval (Requirement 19.2).
- **Nudges** (Requirement 3). One Nudge on open, then one `get-state` every Nudge_Interval while open. A rejected or unanswered Nudge is dropped and the next goes on schedule (Requirement 3.5). Chrome destroys the popup document on close, which stops both timers, so no Nudge is sent from any other page (Requirement 3.6).
- **Sends Control_Messages** for the controls: `start-focus`/`cancel-focus` from the Focus_Control, `update-settings` with only the toggled switch from a Settings_Switch, `set-signal` from the Demo_Slider (Requirement 8.5, 8.6, 11.2, 12.6). When a Control_Message other than a Nudge gets no `{ ok: true, state }` response it shows the Status_Line text "No answer from the extension. Try again."; a later `{ ok: true, state }` clears it (Requirement 19.3, 19.4). The view still follows storage.
- **Guards the Demo_Slider** (Requirement 12.6, 12.7). While the slider has focus and its value changed in the last 1000 ms, or a pointer is pressed on it, the controller leaves the slider value as the user set it and does not move it to the projected value. It sends `set-signal` at most once every 100 ms while the slider moves, and once on `change` with the final value.
- **Applies the Calm_Flag** (Requirement 17). It computes the Calm_Flag from `env.prefersReducedMotion()` and the stored `calmEffects`, sets a `calm` class that turns off every CSS transition and animation, and re-applies it within one Refresh_Interval when the media query or the setting changes.

### popup/page.ts and popup/meter.ts: the DOM

```ts
import type { ViewModel } from './view-model';

/** The built Popup_Page with its nodes bound, and the hooks the controller drives. */
export interface BoundPage {
  /** Writes a View_Model to the DOM: texts, numbers, control states and the meter. */
  apply(model: ViewModel): void;
  /** Puts text in the polite Live_Region. */
  announce(text: string): void;
  /** Shows the Status_Line text, or hides it when text is null. */
  status(text: string | null): void;
  /** Registers handlers for the Focus_Control, the switches, the slider and the link. */
  on(handlers: PageHandlers): void;
  /** Turns calm mode on or off (no CSS transition or animation while on). */
  setCalm(calm: boolean): void;
}

export interface PageHandlers {
  readonly onFocusControl: () => void;
  readonly onToggle: (key: 'calmEffects' | 'muteEffectsSound' | 'demoMode', value: boolean) => void;
  readonly onSliderInput: (value: number) => void;
  readonly onSliderChange: (value: number) => void;
}

/** Builds the whole Popup_Page under `root` and returns it bound. */
export function buildPage(root: ParentNode): BoundPage;

/** Draws the five bars and the Displayed_Signal onto the meter canvas (Requirement 5.5, 5.6). */
export function drawMeter(canvas: HTMLCanvasElement, barCount: number, displayed: number): void;
```

`buildPage` creates every node once with `createElement`/`createElementNS` and sets text only through `textContent` (Requirement 20.3); it never uses `innerHTML` or an inline handler. The tree follows Requirement 1.4, top to bottom: the bitmap title (a level-1 heading named "Bad Reception"), the Bitmap_Meter with the Signal_Text and Stage_Name, the Activity_Text, the Demo_Label, the focus section (the Focus_Control, the Countdown, the focus hint and the Outcome_Text), the Demo_Slider, the three Settings_Switches with their descriptions, the Status_Line and the Try_It_Link. Controls are native elements in source order with no positive `tabindex` (Requirement 15.1, 15.3). `apply` writes only what the View_Model holds, hides the Demo_Label, Demo_Slider, Countdown, Outcome and Try_It_Link when their value is `null`/empty, and disables every control when `controlsDisabled` is true (Requirement 4.6, 15.7).

`drawMeter` draws five rising-height hard-edged bars, the first `barCount` filled in phosphor green and the rest as outlines, and the Displayed_Signal in the Bitmap_Font at a whole-number scale with each font pixel a hard-edged square, scaled with `image-rendering: pixelated`. The meter is marked `aria-hidden`, because the Signal_Text and Stage_Name carry the same information (Requirement 5.5, 5.6, 5.7). No font file is loaded (Requirement 14.3).

### engine/state.ts and background/events.ts: `focusAbandonedBy` (Requirement 18)

`StoredState` gains one field:

```ts
export interface StoredState {
  // ...existing fields...
  readonly focusAbandonedBy: 'cancel' | 'tracked-site' | null;
}
```

- `freshState` sets it to `null`. `repairState` reads it: it stays `cancel` or `tracked-site` only when `focus` is an abandoned session; otherwise, and when missing or any other value, it becomes `null` (Requirement 18.6). `version` stays 1 (Requirement 18.1).
- `settle` leaves `focusAbandonedBy` unchanged (Requirement 18.5); it is carried through in the returned state.
- `reduceEvent` sets it: `cancel` when a `cancel-focus` abandons a running session, `tracked-site` when a Viewing report abandons one, and `null` when a session starts (Requirement 18.2, 18.3, 18.4). Every state the reducer returns has `focusAbandonedBy` `null` unless `focus` is an abandoned session (Requirement 18.7).
- The field is a plain string or `null`, so the Stored_State still survives `structuredClone` and a `JSON` round trip, and repair stays idempotent (Requirement 18.8).

### manifest, build and Dist_Check (Requirement 1.1, 21)

- `public/manifest.json` gains `"action": { "default_popup": "popup.html", ... }`, keeping the existing `default_icon` and `default_title`. The permissions stay exactly `["storage", "alarms"]`; no `tabs` permission is added, because the Try_It_Link is an ordinary link (Requirement 1.1).
- `scripts/build.mjs` gains a fourth pass that builds `src/popup/main.ts` into `dist/popup.js` as one self-contained classic script (IIFE, no run-time import), copies `popup.html` into `dist/` and bundles `popup.css` into `dist/popup.css` (Requirement 21.1, 21.2, 21.5). `npm run dev` rebuilds the popup files on change (Requirement 21.4).
- `scripts/dist-check.mjs` gains popup checks (Requirement 21.3): `action.default_popup` must name a file that exists in `dist/`; `popup.html` must contain no `script` element without a `src` and no attribute whose name starts with `on`; the popup script is scanned by the existing `FORBIDDEN_CODE` list (`eval(`, `new Function`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon`).

## Data Models

| Name | Shape | Notes |
|---|---|---|
| ViewModel | the record above | Plain strings, finite numbers, booleans, `null`; everything the DOM shows (Requirement 4.1, 4.4) |
| FocusAction | `'start' \| 'cancel'` | Exactly one offered at a time (Requirement 8.1, 8.2) |
| Activity | `'passive' \| 'intentional' \| 'away'` | From `combinedContextAt` of the projected tabs (Requirement 7.6) |
| AnnouncerState | `{ text, changedAtMs }` | The Live_Region's text and when it was set; held by the controller |
| PageHandlers | four callbacks | How the controller hears control activations |
| PageEnv | timers + reduced-motion + page | The browser bits, passed in for the Fakes (Requirement 22.3) |
| StoredState (amended) | existing fields + `focusAbandonedBy` | `version` stays 1; plain JSON (Requirement 18.1, 18.8) |
| POPUP_PALETTE | `{ [name]: Rgb }` | Every colour the popup defines; none Saturated_Red (Requirement 14.5) |

The View_Model holds only plain objects, strings, finite numbers, booleans and `null` (Requirement 4.4), so it can be compared field by field in tests. Nothing new is stored except the one `focusAbandonedBy` field on the Stored_State.

## Correctness Properties

A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.

The popup's decisions are pure functions, so property-based testing fits them well. Unless stated otherwise, "valid Stored_State" means a value that satisfies the (amended) extension-shell Requirement 1, as produced by `repairState`; "clock reading" means any number including NaN and infinities; and every property runs in Node with no DOM or Chrome. The DOM building, the canvas drawing, the controller's timers and message sends, the CSS look, and the manifest, build and Dist_Check changes are covered by example tests, source scans and the Dist_Check, listed in the Testing Strategy; they are not property-based.

### Property 1: The View_Builder is total, pure and plain

For any valid Stored_State (or no Stored_State) and any clock reading, `buildView` returns without throwing; calling it again with the same arguments returns a deep-equal View_Model; it does not mutate its input; and every field of the result is a plain string, a finite number, a boolean, `null`, or a plain object of such values.

**Validates: Requirements 4.2, 4.3, 4.4**

### Property 2: Before the first read, the view is not loaded and locked

For any clock reading, `buildView(undefined, nowMs)` returns a View_Model with `loaded` false, `signalText` "Tuning in…", `controlsDisabled` true, `focusAction` `start`, and `countdown`, `outcome`, `demoLabel` and `demoSliderValue` all `null`.

**Validates: Requirements 4.5, 15.7, 19.1**

### Property 3: The bars read the stage, fall with the signal, and bound the ends

For any valid Stored_State and clock reading, the View_Model's `barCount` is `5 − stageForSignal(Displayed_Signal)`; for any two signals `a` and `b` with `stageForSignal(a)` equal to `stageForSignal(b)` the Bar_Count is the same; for any `a > b` in 0..100 the Bar_Count for `b` is at most the Bar_Count for `a`; and the Bar_Count is 5 exactly when the signal is in stage 0 and 0 exactly when the signal is 0.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4**

### Property 4: The number shown is the whole number the bars are drawn from

For any valid Stored_State and clock reading, let `P` be `settle(state, nowMs).signal` and `N` the Displayed_Signal. Then `N` is an integer from 0 to 100; `N` is 0 when `P` is 0, 1 when `P` is above 0 and below 1, and `Math.floor(P)` otherwise; `stageForSignal(N)` equals `stageForSignal(P)`; the Signal_Text is exactly "Signal N of 100"; the Stage_Name is the name of `stageForSignal(N)`; and the Bar_Count equals `5 − stageForSignal(N)`. So the number, the stage name and the bars are always drawn from the same `N`.

**Validates: Requirements 2.6, 6.1, 6.2, 6.3, 6.4**

### Property 5: The activity sentence matches the projected context and signal

For any valid Stored_State and clock reading, the Activity used is `combinedContextAt(projected.tabs, projected.settledAtMs)`, and the Activity_Text is: the passive sentence when the Activity is `passive` and the Displayed_Signal is above 0; the intentional sentence when the Activity is `intentional` and the Displayed_Signal is above 0; the no-signal-left sentence when the Activity is `passive` or `intentional` and the Displayed_Signal is 0; the refilling sentence when the Activity is `away` and the projected signal is below 100; and the full-signal sentence when the Activity is `away` and the projected signal is 100.

**Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5, 7.6**

### Property 6: Exactly one focus action, with the right label and hint

For any valid Stored_State and clock reading, the View_Model offers exactly one Focus_Action: `cancel` when the projected `focus` is a running session, `start` otherwise, so start and cancel are never offered together. While the action is `start` the Focus_Control label is "Start <Session_Length_Text> focus session" for the length a `start-focus` would give now (the Active_Config `focusSessionMinutes × 60000`, divided by `demoMultiplier` while demo mode is on), and the focus hint is the demo sentence when demo mode is on and the away sentence otherwise. While the action is `cancel` the label is "Cancel focus session" and the hint is the abandon-warning sentence.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.8, 8.9, 8.10**

### Property 7: The countdown is present only while running, bounded and non-increasing

For any valid Stored_State and clock reading, the Countdown is `null` whenever the projected `focus` is not a running session, and otherwise is "M:SS left" where M:SS is `Countdown_Seconds` as minutes and two-digit seconds. For any valid Stored_State with a running session, `Countdown_Seconds` is an integer at least 0 and at most `ceil(lengthMs / 1000)`; for any two clock readings `t1 ≤ t2` the `Countdown_Seconds` at `t2` is at most that at `t1`; and it is computed only from the running session's own `startedAtMs` and `lengthMs` and the projection's `settledAtMs`, so a settings change during the session does not move it.

**Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5, 9.6**

### Property 8: The outcome sentence matches how the last session ended

For any valid Stored_State and clock reading: while the projected `focus` is a running session the Outcome_Text is `null`; when `focus` is `null` it is "No focus session yet."; when `focus` is completed it is "Last session completed and added up to N signal (the maximum is 100)." with N the Active_Config `focusBonus`; and when `focus` is abandoned it is the cancelled sentence, the tracked-site sentence or the bare abandoned sentence according to whether `focusAbandonedBy` is `cancel`, `tracked-site` or `null`.

**Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6**

### Property 9: The switches mirror the stored settings

For any valid Stored_State and clock reading, the View_Model's `settings.calmEffects`, `settings.muteEffectsSound` and `settings.demoMode` each equal the matching projected setting.

**Validates: Requirements 11.1**

### Property 10: The demo label and slider appear exactly in demo mode

For any valid Stored_State and clock reading, the View_Model holds a `demoLabel` (the "time runs <demoMultiplier> times faster" sentence, with the multiplier written without trailing zeros) exactly when the projected `demoMode` setting is true, and holds a `demoSliderValue` equal to the Displayed_Signal under the same condition; when `demoMode` is false both are `null`.

**Validates: Requirements 12.1, 12.2, 12.4**

### Property 11: The Announcer throttles and eventually settles

For any Announcer state, any wanted text and any clock reading, `announce` reports a change exactly when the wanted text differs from the state's text and at least the Announce_Interval has passed since the state's `changedAtMs`; the first call (from `startAnnouncer`) always changes. For any sequence of wanted texts and non-decreasing clock readings, the times at which `announce` changes the text are at least the Announce_Interval apart; and when the wanted text equals some `T` at every reading from a time `t` onward, the state holds `T` at every reading from the later of `t` and (the last change before `t`) + Announce_Interval onward. `announce` is deterministic and uses no DOM, timer, clock or random source.

**Validates: Requirements 16.3, 16.4, 16.5, 16.6**

### Property 12: No popup colour is saturated red and every text pair is legible

For every colour in `POPUP_COLOURS`, `isSaturatedRed` is false; and for every text-on-background colour pair the popup uses, the WCAG 2 contrast ratio computed from `relativeLuminance` is at least 4.5:1.

**Validates: Requirements 14.4, 14.5**

### Property 13: The reducer records why, and only while abandoned

For any valid Stored_State and any event sequence with any clock readings, every Stored_State the Event_Reducer returns has `focusAbandonedBy` `null` unless its `focus` is an abandoned session. In particular: a `cancel-focus` that abandons a running session sets it to `cancel`; a Viewing report that abandons a running session sets it to `tracked-site`; and a `start-focus` that starts a session sets it to `null`.

**Validates: Requirements 18.2, 18.3, 18.4, 18.7**

### Property 14: Settling preserves the abandonment reason

For any valid Stored_State and clock reading, `settle(state, nowMs).focusAbandonedBy` equals `state.focusAbandonedBy`.

**Validates: Requirements 18.5**

### Property 15: The amended state repairs, round-trips and stays idempotent

For any value and clock reading, the Stored_State `repairState` returns has `focusAbandonedBy` equal to `cancel` or `tracked-site` only when its `focus` is an abandoned session, and `null` otherwise (including when the field is missing or any other value), with `version` 1. For any valid Stored_State, `structuredClone` and a `JSON.stringify`/`JSON.parse` round trip each return an equal state, and `repairState` is idempotent.

**Validates: Requirements 18.1, 18.6, 18.8**

### Property 16: Rates are sent only when every field is empty or valid and passive drains faster

For any valid stored `rateOverrides` and any typed texts, `planRates(stored, typed).send` is null exactly when some field is invalid; when it is not null, every non-empty field is a finite number in its range and equals the sent value, every empty field is absent from it, the passive drain (typed or default) is greater than the intentional drain (typed or default), the overrides the popup does not edit are kept, and `validateConfig(createConfig(send))` passes. For texts that are empty or numbers written by `String`, `send` is not null exactly when every field is in range and passive is greater than intentional.

**Validates: Requirements 23.3, 23.4, 23.5, 23.6, 23.9**

### Property 17: Resetting the rates always gives empty overrides

For any valid Stored_State, `resetRates()` is `{}`, a state repaired with it keeps `{}`, and `rateTextsFor({})` leaves every field empty.

**Validates: Requirements 23.7, 23.9**

### Property 18: A valid set of rates round-trips through the stored state

For any valid Stored_State and any valid set of the four fields (refill and bonus sometimes left out), with the state's other overrides kept: `planRates(stored, rateTextsFor(o)).send` equals `o`, a state repaired with it holds `o`, and `rateTextsFor` of the stored value gives the same texts.

**Validates: Requirements 23.2, 23.6, 23.9**

## Rates (amendment, Requirement 23)

- `src/popup/rates.ts` (pure): `RATE_FIELDS` (key, slug, label, range, placeholder from `DEFAULT_CONFIG`), `rateTextsFor(stored)`, `planRates(stored, typed)` giving `{ fields, send }`, `resetRates()`, and the plain messages. A field's text is read with a decimal pattern and `Number`; an empty field is the default.
- `src/popup/page.ts`: a `details#br-rates` at the end of the switch panel, with a `form` (`novalidate`) of four `input type="number"` fields, each with a `label`, a placeholder, `aria-invalid` and a message linked by `aria-describedby`, then a submit button "Save rates" and a button "Reset to defaults". A number input the browser cannot read passes `UNREADABLE_TEXT`. `PageHandlers` gains the optional `onRatesInput`, `onRatesSave` and `onRatesReset`, and `BoundPage` the optional `applyRates(view)`. `PAGE_ORDER` is unchanged.
- `src/popup/controller.ts`: holds the text being edited (null while the fields follow storage), writes `planRates` through `applyRates` on every refresh, sends `{ type: 'update-settings', settings: { rateOverrides } }` on a valid save or a reset, and sets the Status_Line to "Rates not saved: fix the marked fields." on an invalid save. After a good answer to the latest save or reset, the fields follow storage again.

## Error Handling

| Input problem | Behaviour |
|---|---|
| No Stored_State yet (before the first read) | not-loaded View_Model: "Tuning in…", controls disabled (Requirement 4.5, 19.1) |
| Clock reading NaN or infinite | `settle` lets no time pass; the View_Builder still returns a valid View_Model and never throws (Requirement 4.3) |
| Any valid Stored_State | `buildView` is total; every field is plain, finite data (Requirement 4.3, 4.4) |
| `focusAbandonedBy` missing or not `cancel`/`tracked-site`, or `focus` not abandoned | `repairState` uses `null` (Requirement 18.6) |
| Storage read fails | keep the last applied Stored_State; while none is applied, read again every Nudge_Interval (Requirement 19.2) |
| Two reads overlap | apply a read only when no later-issued read has already applied (Requirement 2.3) |
| Nudge rejected or unanswered | drop it; send the next on schedule (Requirement 3.5) |
| Control_Message (not a Nudge) with no `{ ok: true, state }` response | show "No answer from the extension. Try again." in the Status_Line; a later `{ ok: true, state }` clears it; the view still follows storage (Requirement 19.3, 19.4) |
| User is using the Demo_Slider | leave the slider value as the user set it; do not move it to the projected value (Requirement 12.7) |
| `TRY_IT_URL` empty | show no Try_It_Link (Requirement 13.2) |
| Calm_Flag true | run no CSS transition or animation (Requirement 17.1) |
| Any storage value, message response or adapter failure | the controller raises no uncaught error and leaves no unhandled rejection (Requirement 19.5) |

No pure function this spec adds throws: `buildView`, the `text.ts` helpers, `announce`, and the amended `repairState` and `settle` are total over their declared argument types.

## Testing Strategy

- **Tools.** Vitest in the Node environment and fast-check, at least 200 runs per property (`numRuns: 200`), matching the `PROPERTY_RUNS = 200` convention of the existing suites (`tests/engine/arbitraries.ts`). No DOM library is added for the pure tests.
- **Property tests.** Each Correctness Property above is one test in a `*.property.test.ts` file under `tests/popup/` (mirroring `src/popup/`), titled with its number and the requirements it validates. Tag format in a comment above each test: **Feature: popup, Property {number}: {property_text}**. Each property is implemented with a single property-based test; property tests are not written from scratch, they use fast-check.
- **Arbitraries** in `tests/popup/arbitraries.ts`, reusing `storedStateArb` and the junk/clock generators from `tests/engine/arbitraries.ts` and `tests/background/arbitraries.ts`: a `storedStateArb` extended with the new `focusAbandonedBy` field (`null`, `cancel`, `tracked-site`, each paired with running, completed, abandoned and `null` focus so the repair rule is exercised); a `clockArb` including NaN, infinities and backward jumps; a `signalArb` with the exact threshold values 0, 1e-9, 1, 20, 40, 60, 80, 100 and values just either side of each threshold and of each integer; an `announcerSequenceArb` of (wanted text, non-decreasing clock) pairs that includes repeats, flips inside the Announce_Interval and gaps beyond it; and a small `configArb` over demo on/off and a range of `focusSessionMinutes`, `demoMultiplier` and `focusBonus`.
- **Example-based tests** cover the finite and scenario cases the prework marked EXAMPLE:
  - `text.ts`: the six Stage_Names; the five Activity sentences; `sessionLengthText` of 1 500 000 ms ("25-minute") and 25 000 ms ("25-second"); `countdownText` of a default demo session showing "0:25 left" at the start and "0:01" in the last second; the `demoMultiplier` formatting without trailing zeros; the outcome sentences.
  - `page.ts`: the top-to-bottom node order of Requirement 1.4; the Focus_Control is one reused `button`; the Settings_Switches are `input[type=checkbox][role=switch]` with their three descriptions; the Demo_Slider is `input[type=range]` 0..100 step 1 with `aria-valuetext` equal to the Signal_Text of its value; the title is an `h1` named "Bad Reception"; the meter node is `aria-hidden`; the Live_Region is `aria-live="polite" aria-atomic="true"` and the Status_Line is a polite live region; no positive `tabindex`; controls disabled when the View_Model is not loaded; the Try_It_Link present with the right `href`, `target` and `rel` for a set `TRY_IT_URL` and absent for an empty one; `drawMeter` runs without throwing for bar counts 0 to 5.
  - `controller.ts` against `fakePlatform()` and a fake `PageEnv` (fake timers, a settable reduced-motion flag, a spy `BoundPage`): one Nudge on open then one per Nudge_Interval; a rebuild every Refresh_Interval; a read on `onChanged`; the latest of two overlapping reads wins; `start-focus`/`cancel-focus` on the Focus_Control; one `update-settings` holding only the toggled switch; a rejected toggle shown as the stored value after the next read; the Demo_Slider sending `set-signal` at most once per 100 ms while moving and once on `change`, and the slider left alone while the user is using it; the Status_Line set on a failed message and cleared on `{ ok: true }`; a failed read retried every Nudge_Interval with `lastRead` unchanged; storage never written by the controller; no throw and no unhandled rejection for junk stored values and forced read/message failures; the Calm_Flag re-applied within one Refresh_Interval when the media query or the setting changes.
  - `announcer.ts`: `startAnnouncer` changes on the first call (Requirement 16.2).
  - `palette.ts` / `try-it.ts`: `TRY_IT_URL` is `""` or an absolute `https:` URL (Requirement 13.3).
  - `events.ts`: a completed session's Outcome prerequisites — advancing the clock past a running Session_End and projecting shows the completed state within one projection (Requirement 10.7).
- **Source scans** (extending `tests/source-scan.ts`) over `src/popup/**`: no `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` or `new Function` (Requirement 20.4); the `chrome` global appears only in `main.ts` via the adapters (Requirement 20.5); text is set only through `textContent` (Requirement 20.3); no `@font-face`, `FontFace` or `url(http` (Requirement 14.3); no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `sendBeacon` or audio APIs (Requirement 13.4, 17.4).
- **Lint blocks** (added to `eslint.config.js`): a pure-module block for `src/popup/view-model.ts`, `text.ts`, `announcer.ts` and `palette.ts` forbidding imports of `src/platform/` and the globals `chrome`, `window`, `document`, `requestAnimationFrame`, `setTimeout`, `setInterval`, `performance` and `Math.random`, and the property `Date.now` (Requirement 22.2); and the existing `src/**` rule already forbids `chrome` outside `src/platform/`. The `no-explicit-any` rule already bans `any`. A block forbids `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval` and `new Function` across `src/popup/**` (Requirement 20.4).
- **Dist_Check tests** (`tests/scripts/`): on a fixture `dist/`, the check fails when `action.default_popup` names a missing file, when `popup.html` has a `script` without a `src` or an attribute whose name starts with `on`, and when the popup script contains any `FORBIDDEN_CODE` token; it passes on a well-formed popup; the manifest permissions still equal exactly `storage` and `alarms` (Requirement 1.1, 21.3). A build example test runs `npm run build` and asserts `dist/popup.html`, `dist/popup.js` and `dist/popup.css` exist and the script has no run-time import (Requirement 21.1, 21.2).
- **The reviewer agent** checks the finished popup against `accessibility.md` (keyboard reach, names, focus outlines, the text signal level, no flashing, no sound), the Manifest V3 rules (no new permission, no remote code) and the product principles (local only, diegetic look) before the spec is closed (Requirement 1.2, 1.3, 14.1, 14.2, 14.6, 15.1–15.6, 17.1–17.3).
