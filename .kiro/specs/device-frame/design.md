# Design Document: device-frame

## Overview

The Effects_Hook gains a Device: one fixed shadow host that draws an old TV cabinet or an old handset around the whole window on every page of a tracked site, at every stage. The renderers from `reception-effects` are fitted to the Screen inside it, and at signal 0 the Device blocks the site until signal returns or a Burst runs.

```
mount.ts (Effects_Hook)
 ├─ device.ts          DOM: frame host, Off_Air_Cover host, Input_Filter, media, fullscreen
 │   ├─ frame-layout.ts   pure: Screen and Frame_Strips for a viewport
 │   └─ off-air.ts        pure: deviceView, event and key decisions, pause and resume plans
 ├─ tv/renderer.ts     Whole_Screen_Treatment (Viewport_Screen, screen = Device Screen)
 │                     + player renderer on watch and Shorts (unchanged)
 └─ phone/renderer.ts  feed layers over the Device Screen (new `screen` option)
```

Everything that decides is pure and runs in Node with fast-check; the DOM modules only render what the pure functions return (`structure.md`).

## Stacking

| Host | Element | z-index | Pointer events |
|---|---|---|---|
| Frame host | `bad-reception-device` | 2147483647 | Frame_Strips and Own_Controls only; the Screen hole takes none |
| Whole_Screen_Treatment | `bad-reception-tv` / `bad-reception-phone` | 2147483646 | none (renderer rule) |
| Off_Air_Cover | `bad-reception-cover` | 2147483645 | all, attached only while Blocked |
| Player renderer (watch, Shorts) | `bad-reception-tv` inside the player | 11 | none |

All three fixed hosts are appended to `document.documentElement`. The cover is opaque (TV `#101210`, phone LCD pale `#C4CCAE`) and lies under the treatment, so the sign-off, the test card and the No Service panel are drawn over it and nothing of the site shows through, even while the renderer fades a card in. The off-air line plate is in the frame host, above both.

## Frame_Layout (`src/content/shared/frame-layout.ts`, pure)

```ts
export type DeviceKind = 'tv' | 'phone';
export interface StripSizes { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }
export const FRAME_STRIPS: Readonly<Record<DeviceKind, StripSizes>>; // tv 16/16/56/16, phone 28/10/56/10
export const MIN_FULL_FRAME = { width: 480, height: 360 };
export const MIN_SCREEN_SHARE_FULL = 0.7;
export const MIN_SCREEN_SHARE_EDGE = 0.5;
export interface FrameLayout {
  readonly viewport: Box; readonly screen: Box;
  readonly top: Box; readonly right: Box; readonly bottom: Box; readonly left: Box;
  readonly scale: number; // 1 at full size, below 1 when the strips shrink
}
export function frameLayout(kind: DeviceKind, viewport: Box): FrameLayout;
export function bareLayout(viewport: Box): FrameLayout; // windowFrame off: zero strips
```

Algorithm. The viewport's width `W` and height `H` count as 1 when not finite or below 1, and `left`/`top` as 0 when not finite. With strip sizes `t, r, b, l`:

- `scale = min(1, W·(1 − EDGE)/(l + r), H·(1 − EDGE)/(t + b))`;
- each strip is `floor(size × scale)`, so the strips only shrink and the Screen keeps at least `EDGE` of each side;
- top `{x, y, W, T}`, bottom `{x, y+H−B, W, B}`, left `{x, y+T, L, H−T−B}`, right `{x+W−R, y+T, R, H−T−B}`, Screen `{x+L, y+T, W−L−R, H−T−B}`, every field through `noNegZero`.

At 480 × 360 the TV Screen is 448 × 288 (share 0.747) and the handset Screen is 460 × 276 (share 0.735), and both shares grow with the window, so Requirement 1.4 holds with `MIN_SCREEN_SHARE_FULL` 0.7.

## Pure off-air logic (`src/content/shared/off-air.ts`)

```ts
export const LAMP_MIN = 0.15;
export function lampLevel(signal: number): number;          // 0.15 + 0.85 × clamp(signal)/100, NaN as 100
export function isBlocked(displayed: number, phase: AntennaPhase, blockEnabled: boolean): boolean;
export interface DeviceInput {
  readonly reading: SignalReading;   // the Displayed_Reading
  readonly phase: AntennaPhase;
  readonly showControl: boolean;     // modelFrame's, decides whether a use counts
  readonly blockEnabled: boolean;
}
export interface DeviceView {
  readonly frame: true; readonly blocked: boolean; readonly coverOpacity: 0 | 1;
  readonly lamp: number; readonly bars: number; readonly controlUsable: boolean;
}
export function deviceView(input: DeviceInput): DeviceView;
export const FILTERED_EVENTS: readonly string[];
export function swallowsEvent(blocked: boolean, fromOwnControl: boolean): boolean;
export function preventsEvent(type: string): boolean;         // wheel, touchmove, mousedown, click, dblclick, auxclick
export interface KeyFacts { readonly key: string; readonly ctrlKey: boolean; readonly altKey: boolean; readonly metaKey: boolean }
export function preventsKey(facts: KeyFacts): boolean;
export interface MediaFacts { readonly paused: boolean; readonly ended: boolean }
export function isPlaying(facts: MediaFacts): boolean;
export function planPause<T>(media: readonly (readonly [T, MediaFacts])[], ledger: readonly T[]): { readonly pause: readonly T[]; readonly ledger: readonly T[] };
export function planResume<T>(ledger: readonly T[], factsOf: (item: T) => MediaFacts | null): readonly T[];
```

- `isBlocked` is `blockEnabled && phase !== 'burst' && displayed === 0` (−0 counts as 0, NaN does not). The calm flag is not an input, so calm mode blocks exactly as normal mode does.
- `deviceView`: `blocked` from `isBlocked(reading.signal, …)`, `coverOpacity` 1 exactly when blocked, `lamp` from `lampLevel(reading.signal)`, `bars` `5 − reading.stage`, `controlUsable` = `showControl`.
- `FILTERED_EVENTS`: `pointerdown`, `pointerup`, `pointermove`, `pointercancel`, `mousedown`, `mouseup`, `mousemove`, `click`, `dblclick`, `auxclick`, `contextmenu`, `touchstart`, `touchmove`, `touchend`, `wheel`, `keydown`, `keyup`, `keypress`. `contextmenu` is stopped but its default (the browser menu) is kept.
- `preventsKey` is false with Ctrl, Alt or Meta held and for `Tab`, `Escape` and `F1`–`F24`; true for every other key (Enter, Space, arrows, paging keys, Backspace, printable characters).
- `planPause`: every playing entry once, in order; the new ledger is the old ledger plus every paused item not already in it. `planResume`: the ledger's items, each once, whose facts are not null (still connected), paused and not ended.

## Device module (`src/content/shared/device.ts`, DOM)

```ts
export interface DeviceOptions {
  readonly kind: DeviceKind;
  readonly windowFrame: boolean;
  readonly offAirBlock: boolean;
  readonly onUse: (nowMs: number) => void;
}
export interface DeviceHandle {
  screen(): Box;                    // the current Screen, from frameLayout or bareLayout
  update(input: DeviceInput): void; // writes only what changed
  destroy(): void;                  // idempotent; lifts the block first
}
export function mountDevice(win: Window, options: DeviceOptions): DeviceHandle;
```

- **Frame host.** Built with `createShadowHost` (fixed, z 2147483647). The four strips are absolutely placed from `frameLayout` on every `update` and on `resize`; each strip has `pointer-events: auto`. Four corner pieces inside the Screen's corners (radius 14 px on the TV, 6 px on the handset) are filled with a radial gradient, which rounds the inner screen corners. Nothing is drawn inside the Screen except while Blocked, so at stage 0 the page is untouched.
- **TV_Cabinet look.** Dark walnut bezel with a 1 px top highlight and an inner bevel; a wood-grain control strip (repeating gradients, no image); two brass knobs (SVG circles with a pointer line and a highlight), a speaker grille of horizontal slots, a round power lamp whose `opacity` is the Lamp_Level, four slotted screws at the strip's corners, the "BAD RECEPTION" badge painted from `textBitmap` on a canvas at 2× on a brass plate, and the Antenna_Control at the strip's right end: a 44 × 40 native button with an SVG of a dome base and two telescopic rods.
- **Handset look.** Slate body with side seams and a top highlight; the top strip holds an earpiece slot (a dark rounded slot with dots) and a small LCD window with the five reception bars as SVG `rect`s with `shape-rendering: crispEdges`; the bottom strip holds two soft keys (rounded pills), the badge, and the Raise_Phone_Control (a native button showing an up-arrow and a small handset glyph).
- **Controls.** The Antenna_Control counts one use per pointer drag whose path reaches 12 CSS px (pointer captured) and one per `click` with `detail === 0` (Enter or Space). The Raise_Phone_Control counts every `click`. A use is passed on only while the last `update` had `controlUsable`; otherwise `aria-disabled="true"` is set and the use is dropped. Their handlers stop propagation at the button only.
- **Off_Air_Cover.** A second host (`createShadowHost`, fixed, z 2147483645) placed at the Screen box, opaque, `pointer-events: auto`, attached only while Blocked.
- **Off-air line and announcement.** While Blocked, a plate in the frame host near the bottom of the Screen shows `OFF_AIR_TV_LINE` or `OFF_AIR_PHONE_LINE` painted from `textBitmap` (2×, 3× from 720 px wide), in card white on the test card's plate colour (TV) or LCD dark on LCD pale (phone). A visually hidden `role="status"` region in the frame host gets `OFF_AIR_ANNOUNCEMENT` once each time the page becomes Blocked, and is emptied when the block lifts.
- **Input_Filter.** While Blocked, one capture listener per `FILTERED_EVENTS` type on the window (`passive: false`). For an event whose `composedPath()` holds no Own_Control it calls `stopImmediatePropagation()`, then `preventDefault()` when `preventsEvent(type)` or, for key events, `preventsKey(event)`. Removed when the block lifts.
- **Media.** On entering the block and on every `update` while Blocked, the document's `video, audio` elements are read (`paused`, `ended`), `planPause` gives the elements to pause, each gets `pause()`, and the ledger is kept. A capture `play` listener on the document re-pauses any element that starts while Blocked. When the block lifts, `planResume` gives the elements to resume; each gets `play()` with its rejection caught, and the ledger is cleared.
- **Fullscreen.** On entering the block, and on `fullscreenchange` while Blocked, `document.exitFullscreen()` is called when `document.fullscreenElement` is set, with its rejection caught.
- **Teardown.** `destroy` lifts the block (resuming the ledger), removes every listener and both hosts.

The Device reads the page (media state, fullscreen element) and calls `pause`, `play` and `exitFullscreen` on it only while Blocked or on lifting the block; it never adds attributes, classes or styles to a page node, never removes one, and never navigates.

## Effects_Hook changes (`src/content/shared/mount.ts`)

- `createEffectsHook(options?: Partial<DeviceOptionsFlags>)` returns an `EffectsHook`; `mountEffects = createEffectsHook()`. The flags are `windowFrame` and `offAirBlock`, both default true.
- While the Classification is tracked and a DOM exists, one Device is mounted for the Mode (`tv` or `phone`). It is destroyed with the renderers.
- `frame(nowMs)` runs `modelFrame` as before, then calls `device.update({ reading, phase, showControl, blockEnabled })`, and returns `showControl: false` to the renderers while `windowFrame` is on. Each notification also updates the Device with `modelFrame` at `performance.now()`, so the frame and the block follow the signal while the renderers are idle.
- TV: a Whole_Screen_Treatment (`mountTvRenderer` with `picture: null`, `screen: () => device.screen()`, z 2147483646) on every YouTube page; on watch and Shorts the player renderer is mounted as before. The masthead and guide are no longer looked up.
- Phone: `mountPhoneRenderer` with `screen: () => device.screen()`, `avoid: () => []`, z 2147483646. The Feed_Region is still looked up for the image reveal.
- Device uses go through `onUse`, exactly like renderer uses.
- A throw anywhere tears down the renderers and the Device (fail open).

## Phone_Renderer change

`PhoneRendererOptions.screen?: () => Box | null`. In the read phase the feed box is `options.screen()` when the option is given, otherwise the Feed_Region's box as before; the feed area is still `phoneFeedArea(box, viewport, avoid, dpr)`.

## Fixture

`view=window` (both modes) mounts the Device with `windowFrame` and `offAirBlock` on, the TV Viewport_Screen page or the phone feed page under it, and the renderer fitted to `device.screen()`. `parseParams` keeps `window` in phone mode, and `formatParams` writes `view` in phone mode only for `window`.

## Changes to other specs

- `reception-effects`: the clauses stating that nothing is blocked, that overlays never take pointer events, that the page's controls and navigation are never covered, that audio is never stopped, and that the Viewport_Screen leaves the masthead and guide clear, are amended in place with a pointer to this spec. Tests that asserted those rules for the hook are changed; renderer-level rules (renderer layers take no pointer events, renderers never pause media) still hold and keep their tests.
- `popup`: the zero-signal Activity_Text says the site is off the air and blocked until signal returns.
- `try-it-page`: the page mounts the renderers directly, so it has no window frame and no block; wording about never blocking is changed; the page addresses a visitor; the footer line only says the artwork is drawn in code.

## Error handling

| Case | Behaviour |
|---|---|
| Any throw in the hook, a renderer or the Device | everything is torn down, the block lifts, nothing is logged, nothing is mounted again until reload |
| `pause()`, `play()` or `exitFullscreen()` throws or rejects | caught; that element is skipped |
| No `video`/`audio` | nothing to pause |
| Viewport of 0 or non-finite size | treated as 1 px; the Screen still has positive area |

## Correctness Properties

All run in Node with fast-check, `PROPERTY_RUNS` (200) each, tagged **Feature: device-frame, Property N**.

### Property 1: The Screen fits the window

For any Device kind and any viewport (sizes from 1 px to 10^5 px, whole and fractional, plus non-finite and tiny values), the Screen lies inside the viewport with positive width and height; no Frame_Strip overlaps the Screen; the strips and the Screen together cover the viewport's area exactly (within 1e-6); every strip and Screen field is finite and not −0; the Screen keeps at least 0.5 of the viewport's width and height; and when the viewport is at least 480 × 360 the strips have their full sizes and the Screen keeps at least 0.7 of the viewport's area.

**Validates: Requirements 1.1 to 1.6**

### Property 2: Blocked exactly at a displayed zero with no Burst

For any Displayed_Reading signal (including 0, −0, values just above 0, NaN and infinities), any phase, any `showControl`, both values of `blockEnabled`, and calm on or off, `deviceView` is blocked exactly when `blockEnabled` is true, the phase is not `burst` and the signal is exactly 0; the calm flag never changes the answer.

**Validates: Requirements 6.1, 6.3, 6.4, 10.1**

### Property 3: The cover and the Input_Filter follow the block

For any device input and any event (any type from `FILTERED_EVENTS` or any string, from an Own_Control or not, with any key and modifiers): while blocked the cover opacity is exactly 1 and `swallowsEvent` is true unless the event comes from an Own_Control; while not blocked the cover opacity is 0 and `swallowsEvent` is false for every event; `preventsKey` is false whenever Ctrl, Alt or Meta is held or the key is Tab, Escape or a function key.

**Validates: Requirements 6.2, 7.1, 7.2, 7.3, 7.4**

### Property 4: Pausing and resuming media is exact

For any list of media elements with any paused and ended states, any sequence of page play and pause changes while blocked (each followed by `planPause`), and any subset disconnected before the block lifts: every element passed to `pause` was playing at that moment; each element is in the ledger at most once; the elements `planResume` returns are each in the ledger, each appears once, and each is connected and paused; an element never paused by us is never resumed.

**Validates: Requirements 8.1, 8.2, 8.3**

### Property 5: The frame is always there and its lamp dims with the signal

For any two signals `a ≤ b` (and any phase and options), `deviceView` reports the frame present for both, `lampLevel(a) ≤ lampLevel(b)`, both lamps are in `[LAMP_MIN, 1]`, and the bars are `5 − stage` for each.

**Validates: Requirements 2.3, 3.2, 4.1**

## Testing Strategy

- Example tests: `tests/content/shared/frame-layout.test.ts`, `tests/content/shared/off-air.test.ts` (fixed values from this design).
- Property tests: `tests/content/shared/frame-layout.property.test.ts` (Property 1) and `tests/content/shared/off-air.property.test.ts` (Properties 2 to 5).
- Source scans: `tests/content/effects-scan.test.ts` lists the new files; `device.ts` is the one file allowed `.pause(`, `.play(` and `preventDefault`/`stopImmediatePropagation`, besides the two renderer controls.
- `tests/browser/params.test.ts` gains `view=window` cases.
- `tests/popup/popup-css.test.ts` checks that no `height` is fixed on `html` or `body`.
- The DOM modules (`device.ts`, the hook wiring) are checked by the operator on the fixture (`view=window`) and on the real sites; no DOM library is added.
