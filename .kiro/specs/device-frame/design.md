# Design Document: device-frame

## Overview

The Effects_Hook gains a Device: one fixed shadow host that draws an old TV cabinet around the whole window, or a phone-sized handset over the site's main column with a dark backdrop over the rest of the window (task 30), on every page of a tracked site, at every stage. The renderers from `reception-effects` are fitted to the Screen inside it, and at signal 0 the Device blocks the site until signal returns or a Burst runs.

```
mount.ts (Effects_Hook)
 ├─ selectors.ts       findMainColumn (phone): the Main_Column box, through pure pickMainColumn
 ├─ device.ts          DOM: frame host, Off_Air_Cover host, Input_Filter, media, fullscreen
 │   ├─ frame-layout.ts   pure: TV Screen and Frame_Strips; Handset body, Screen, parts, Backdrop
 │   ├─ column-settle.ts  pure: when the Handset follows a moved Main_Column
 │   └─ off-air.ts        pure: deviceView, event and key decisions, pause and resume plans
 ├─ tv/renderer.ts     Whole_Screen_Treatment (Viewport_Screen, screen = Device Screen)
 │                     + player renderer on watch and Shorts (unchanged)
 └─ phone/renderer.ts  feed layers over the Device Screen (new `screen` option)
```

Everything that decides is pure and runs in Node with fast-check; the DOM modules only render what the pure functions return (`structure.md`).

## Stacking

| Host | Element | z-index | Pointer events |
|---|---|---|---|
| Frame host | `bad-reception-device` | 2147483647 | Frame_Strips, Own_Controls and the Handset's Backdrop; the Screen hole takes none |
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

At 480 × 360 the TV Screen is 448 × 288 (share 0.747) and the handset Screen is 460 × 276 (share 0.735), and both shares grow with the window, so Requirement 1.4 holds with `MIN_SCREEN_SHARE_FULL` 0.7. Since task 30 the Device no longer uses `frameLayout('phone', …)`; its 56 px bottom strip size is the Deck_Strip's height.

## Handset_Layout (`src/content/shared/frame-layout.ts`, pure, task 30)

```ts
export type HandsetSite = 'instagram' | 'x';
export interface ScreenLimits { readonly min: number; readonly max: number }
export const HANDSET_SCREEN_LIMITS: Readonly<Record<HandsetSite, ScreenLimits>>; // 360..480, 360..600
export const HANDSET_DEFAULT_SCREEN_WIDTH = 420;
export const HANDSET_MIN_KEYPAD_SCREEN = 320;
export const HANDSET_BODY;  // margin 12, side 12, top 44, keypadDeck 162, stripDeck 56, minScreenShare 0.5
export const HANDSET_DECK;  // the full Keypad_Deck's part sizes and rows
export type DeckKind = 'keypad' | 'strip';
export interface HandsetPartBoxes { lcd; badge | null; earpiece | null; softKeys; dpad | null; keys; control }
export interface HandsetFrame extends FrameLayout {
  readonly body: Box; readonly backdrop: readonly Box[]; readonly deck: DeckKind; readonly parts: HandsetPartBoxes;
}
export function handsetFrame(viewport: Box, column: Box | null, limits: ScreenLimits, badge: Size): HandsetFrame;
```

`top`, `bottom`, `left` and `right` of the `FrameLayout` are the part above the Screen, the Keypad_Deck and the two sides, so the Device places the strips exactly as for the TV. Every box is in viewport coordinates.

Algorithm, with the viewport sanitised as in `frameLayout` (`x`, `y`, `W`, `H`):

1. **Width.** The column counts only with a finite `left` and a finite `width` above 0. `want = clamp(round(column.width), min, max)`, or `clamp(420, min, max)` with no column. The body *fits* when `want + 2 × 12 ≤ W`: then the body is `want + 24` wide with 12 px sides. Otherwise the body is `W` wide, each side is `min(12, floor(W / 4))` and the Screen takes the rest.
2. **Position.** `centre` is the column's centre, or `x + W / 2`. A fitting body's left is `clamp(round(centre − bodyWidth / 2), x, x + W − bodyWidth)`; a body that does not fit starts at `x`.
3. **Height.** The margin is 12 when the body fits and 0 otherwise. The deck is the full Keypad_Deck (162) when `H − 2 × margin − 44 − 162 ≥ 320`, else the Deck_Strip (56). With `chrome = 2 × margin + 44 + deck`, `scale = min(1, 0.5 H / chrome)` and each of margin, top and deck is `floor(size × scale)`; the Screen takes the rest of the body's height, so it keeps at least half the window's height.
4. **Backdrop.** The bands above and below the body (full width, margin tall) and left and right of it (body height), each kept only with a positive width and height.
5. **Parts.** Top part at its full 44 px: earpiece 64 × 10 centred at 7 px down; LCD window 35 × 16 at the side inset and 24 px down; badge centred across the body on the LCD row, kept only when it is at most 16 px tall, 8 px clear of the LCD window and inside the side inset. The earpiece is kept only inside the side insets. A shrunk top part uses `handsetLayout`'s top strip instead. Full Keypad_Deck: the control 44 × 40 at the right side inset, 10 px down; a 160 px nav row centred (soft key 48 × 14, 14 px gap, D-pad 36 × 36, 14 px gap, soft key), kept only inside the left inset and 8 px clear of the control; the 4 × 3 keypad of 56 × 18 keys with 16 px and 6 px gaps (200 × 90), 58 px down, centred, kept only inside the side insets, in HANDSET_KEY_CAPS order row by row. Deck_Strip: `handsetLayout`'s bottom strip.

At 1512 × 758 with the Instagram home column (470 px at x = 330) the body is `{ 318, 12, 494, 734 }`, the Screen `{ 330, 56, 470, 528 }` and the deck the full Keypad_Deck; with Reels' 406 px video centred the Screen is 406 px wide at x = 553.

The gaps left and right of the body are computed relative to the window (`gapLeft = clamp(round(centre − bodyWidth / 2) − x, 0, W − bodyWidth)`, `gapRight = W − bodyWidth − gapLeft`, both 0 when the body does not fit), so a body that takes the whole window leaves no floating-point sliver of Backdrop (task 36).

## Slim_Handset and the choice of Handset (`src/content/shared/frame-layout.ts`, pure, tasks 37 to 41)

```ts
export const HANDSET_SLIM_MAX_WIDTH = 600;
export const HANDSET_SLIM; // top 44, side 6, chin 10, earpieceTop 7, lcdTop 24
export type DeckKind = 'keypad' | 'strip' | 'slim';
export function slimHandsetFrame(viewport: Box, badge: Size): HandsetFrame;
export function phoneFrame(viewport: Box, column: Box | null, limits: ScreenLimits, badge: Size): HandsetFrame;
```

`phoneFrame` is `slimHandsetFrame(viewport, badge)` when the sanitised width is at most 600 and `handsetFrame(…)` otherwise; the Device lays the phone kind out with it. `slimHandsetFrame`: the body is the whole viewport and the Backdrop is empty; `scale = min(1, 0.5 W / 12, 0.5 H / 54)`, top `floor(44 × scale)`, sides `floor(6 × scale)`, chin `floor(10 × scale)`; the strips are placed as in `frameLayout`, so the Screen ends exactly the chin's height above the window's bottom. Parts, in viewport coordinates, all in the top strip: the control 44 × 40 at the 10 px right inset, centred down the strip; the LCD window 35 × 16 at the 10 px left inset, 24 px down at full height (centred otherwise); the earpiece grille 64 × 10 centred across, 7 px down, and the badge centred across on the LCD row, each kept only at full height when it lies 8 px clear of the LCD window and of the control; no soft keys, D-pad or keys. `deck` is `slim`.

## Phone window (tasks 37 to 41)

```
content (phone entry)                         service worker
 askForPhoneWindow(platform, 'phone', facts)    validatePhoneWindowRequest(message, sender)
  ├─ storage.get('state') → repairState           └─ { tabId, windowId, availHeight } | null
  ├─ shouldAskForPhoneWindow(…)                 windows.get(windowId) → { id, type } | null
  └─ sendMessage({ type: 'phone-window',        planPhoneWindow(request, window)
                   availHeight })                └─ { tabId, type: 'popup', width: 430,
                                                     height: clamp(round(h), 600, 900), focused: true } | null
                                                windows.create(plan)  (errors swallowed)
```

- `src/content/shared/phone-window.ts` (pure decision plus a sender over the `Platform`): `PHONE_WINDOW_ASK_ABOVE` (= `HANDSET_SLIM_MAX_WIDTH`), `shouldAskForPhoneWindow`, `PhoneWindowMessage` and `askForPhoneWindow`, which reads the stored state once, repairs it, decides, sends at most once and never rejects. The window facts come from `browserWindowFacts()` in `page.ts` (`innerWidth`, `window.top === window`, `screen.availHeight`). The phone entry calls it once after `startContentScript`.
- `src/background/phone-window.ts` (pure): `PHONE_WINDOW_WIDTH` (430), `PHONE_WINDOW_MIN_HEIGHT` (600), `PHONE_WINDOW_MAX_HEIGHT` (900), `PhoneWindowRequest`, `phoneWindowHeight`, `planPhoneWindow`. A plan exists exactly when the window's type is `normal`.
- `src/background/messages.ts`: `validatePhoneWindowRequest(message, sender)`, with the same plain-object and own-data-field rules as `validateMessage`; the sender needs `frameId` 0, an `active` (or missing) Document_Lifecycle, safe-integer `tab.id` and `tab.windowId` of 0 or more, no `id`-only extension-page shape, and a `url` whose host `siteForHost` maps to `instagram` or `x`. The `Sender` types gain `url` and `tab.windowId`.
- `src/platform/windows.ts`: `Windows` (`get(windowId)`, `create(info)`), `chromeWindows()` and `FakeWindows` (windows by id with their type, tabs by id with their window; `create` moves the tab into a new `popup` window and records the call; failures on demand). `Platform.windows` is optional so existing hand-built platforms stay valid; `chromePlatform` and `fakePlatform` fill it.
- `src/background/worker.ts`: a message that passes `validatePhoneWindowRequest` is queued like any other job but reads and writes no storage; it responds `{ ok: true, moved }`. A message that fails it goes on to `validateMessage` as before, so a malformed `phone-window` message still gets `{ ok: false }` with no write.
- Settings: `phoneWindow` in `Settings`, `freshState` (true), `repairState` (true unless a boolean), `PartialSettingsMessage`, the validator's flags and the reducer. The popup's `SettingKey`, `SWITCHES`, `pageUpdate` and the View_Model's `settings` gain it; the controller already sends any `SettingKey`.

## Column_Settle (`src/content/shared/column-settle.ts`, pure, task 30)

```ts
export const COLUMN_MOVE_PX = 8;
export const COLUMN_SETTLE_MS = 300;
export const COLUMN_MEASURE_MS = 250;
export interface PendingColumn { readonly column: Box | null; readonly sinceMs: number }
export interface ColumnSettle { readonly started: boolean; readonly placed: Box | null; readonly pending: PendingColumn | null }
export function startColumnSettle(): ColumnSettle;
export function columnShift(a: Box | null, b: Box | null): number;  // max |Δleft|, |Δright|; 0 for two nulls; ∞ for one
export function settleColumn(state: ColumnSettle, measured: Box | null, nowMs: number): ColumnSettle;
export function settleDueMs(state: ColumnSettle): number | null;     // pending.sinceMs + 300
```

`settleColumn`: a box with a non-finite edge or no width counts as null. The first call places the measurement. A measurement within 8 px of `placed` clears `pending`. Otherwise, with a finite `nowMs`: within 8 px of `pending.column` it is placed once `nowMs − pending.sinceMs ≥ 300`, else waits; anything else starts a new `pending` at `nowMs`. The state object is returned unchanged whenever nothing changes, so the Device compares `placed` by identity.

## Main_Column finder (`src/content/shared/selectors.ts`, task 30)

`pickMainColumn(posts, videos, viewport)` (pure) returns the box of the first connected post with a non-empty box that overlaps the viewport, else the box of `pickLargestVisible(videos)` when it overlaps the viewport, else null. `findMainColumn(doc, site)` feeds it `main article` and `main video` (Instagram) or `[data-testid="primaryColumn"]` as posts and no videos (X).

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
  readonly handset?: { readonly limits: ScreenLimits; readonly column: () => Box | null }; // task 30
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
- **Phone-sized Handset (task 30).** With `windowFrame` on, the phone kind is laid out by `handsetFrame(viewport, settle.placed, limits, badge)` instead of `frameLayout`. The frame holds, first, four Backdrop pieces (`#07080a`, `pointer-events: auto`, `aria-hidden`, `touch-action: none`), then the strips. Each strip paints the Backdrop colour and draws the shell in a `::before` layer, so the body's rounded corners (22 px at the top, 30 px at the chin) never let the page show through. Every part (LCD window, badge, earpiece, soft keys, D-pad, the twelve keys, the control) is placed from `HandsetFrame.parts`, relative to its strip, and hidden when the plan leaves it out; the D-pad's OK button and nubs scale with its size. A non-passive `wheel` and `touchmove` listener on the frame prevents the default of a scroll that starts on the Backdrop or the body. `screen()` returns the Screen of the current layout, so the Phone_Renderer and the Off_Air_Cover stay inside the phone's screen.
- **Slim_Handset (tasks 37 to 41).** The phone kind is laid out by `phoneFrame`, so a window 600 px wide or less gets the Slim_Handset. The frame carries `br-deck-slim` then: the top strip's shell has 12 px upper corners, the chin is a body-coloured strip with 10 px lower corners, and the deck parts are hidden. The Raise_Phone_Control is a child of the frame (not of a strip) and is placed in viewport coordinates from `parts.control`, so the same button sits on the deck or on the top strip.
- **Following the column (task 30).** With `handset.column` given, the Device keeps a Column_Settle state. It measures when mounted, on `resize`, on `popstate`, when the document becomes visible, on a changed `location.href` (checked on every update and mutation), and, while a MutationObserver on `documentElement` (child list, subtree) reports changes, at most every COLUMN_MEASURE_MS through one `setTimeout`. After a measurement that leaves a run pending it sets the timer for `settleDueMs`. It relayouts only when `placed` changes. Nothing is measured while the document is hidden; teardown clears the timer and disconnects the observer.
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
- Phone: `mountPhoneRenderer` with `screen: () => device.screen()`, `avoid: () => []`, z 2147483646. The Feed_Region is still looked up for the image reveal. The Device gets `handset: { limits: HANDSET_SCREEN_LIMITS[site], column: () => findMainColumn(document, site) }` (task 30).
- Device uses go through `onUse`, exactly like renderer uses.
- A throw anywhere tears down the renderers and the Device (fail open).

## Phone_Renderer change

`PhoneRendererOptions.screen?: () => Box | null`. In the read phase the feed box is `options.screen()` when the option is given, otherwise the Feed_Region's box as before; the feed area is still `phoneFeedArea(box, viewport, avoid, dpr)`.

## Fixture

`view=window` (both modes) mounts the Device with `windowFrame` and `offAirBlock` on, the TV Viewport_Screen page or the phone feed page under it, and the renderer fitted to `device.screen()`. `parseParams` keeps `window` in phone mode, and `formatParams` writes `view` in phone mode only for `window`. In phone mode the Device gets the X limits and the feed column (`#feed`, 600 px wide) as its Main_Column, so the Handset sits over it; the Backdrop also covers the fixture's controls panel, so the signal is changed through the URL.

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

### Property 6: The Handset fits the window and covers it with the Backdrop (task 30)

For any viewport (sizes 1 px to 10^5 px, whole and fractional, plus non-finite and tiny values, any offset), any Main_Column box or none (including broken boxes), both sites' limits and any badge size: the Screen lies inside the body and the body inside the viewport, both with positive width and height and finite fields that are never −0; the strips and the Screen tile the body; the Backdrop pieces and the body tile the viewport without overlapping; whenever the viewport is at least `min + 24` px wide the Screen width is within the site's limits; the Screen is at least half the viewport's height; the full Keypad_Deck is used only with a Screen of at least 320 px, and always when that leaves 320 px; no two parts overlap; and on a viewport at least 48 px wide whose strips are at full size every part lies inside its strip.

**Validates: Requirements 11.1 to 11.6, 11.8**

### Property 7: The Screen is centred on the column (task 30)

For any viewport and any usable Main_Column: when the body fits horizontally and `centre ± bodyWidth / 2` lies inside the viewport, the Screen's centre is within 0.5 px of the column's centre; otherwise the body's left is within 0.5 px of that position clamped into the viewport; with no column the Screen's centre is within 0.5 px of the viewport's centre.

**Validates: Requirement 11.7**

### Property 8: The Handset settles without jitter and always catches up (task 30)

For any first column and any sequence of later columns each within 8 px of it, at any times, `placed` stays the first column. For any history of columns at times up to `t0`, followed by one column `C` measured at non-decreasing times from `t0` to at least `t0 + 300`, the final `placed` is within 8 px of `C`. A measurement within 8 px of `placed` never changes `placed`, from any state.

**Validates: Requirements 12.3, 12.4**

### Property 9: The page asks for a phone window exactly when it should (tasks 37 to 41)

For any mode, inner width (including NaN, infinities, 600 and values either side), top-frame flag and setting, `shouldAskForPhoneWindow` is true exactly when the mode is `phone`, the frame is the top frame, the width is above 600 and the setting is on.

**Validates: Requirement 13.1**

### Property 10: The worker moves only out of a normal window, once per request (tasks 37 to 41)

For any sequence of steps, each a Phone_Window_Request from one of a few tabs (or a malformed one), with that tab's window set to any type (`normal`, `popup`, `app`, `panel`, `devtools`), missing, or failing to read, run through `startWorker` with the Fakes: every `create` call is for a tab whose window was `normal` when its request was handled, with `type` `popup`, `width` 430, `focused` true and a height in 600..900; each accepted request makes at most one call; a tab is never moved twice without a new request from a `normal` window between; storage is never written.

**Validates: Requirements 13.3, 13.4, 13.5**

### Property 11: The Slim_Handset leaves the bottom of the page to the site (tasks 37 to 41)

For any window from 320 to 600 px wide (whole and fractional) and any height (1 px to 10^4 px, plus broken values), `phoneFrame` gives the Slim_Handset: the body is the window, there is no Backdrop, the Screen has positive area, its bottom is exactly the chin's height (at most 10 px) above the window's bottom, no strip overlaps the Screen and the strips and the Screen tile the window; no two parts overlap and there are no keys, soft keys or D-pad; at full strip size every part lies in the top strip. For any window wider than 600 px, `phoneFrame` equals `handsetFrame`.

**Validates: Requirements 15.1 to 15.4**

### Property 12: A state without the Phone_Window_Setting is repaired to on (tasks 37 to 41)

For any valid Stored_State with `phoneWindow` removed from its settings, or set to a non-boolean, `repairState` gives `phoneWindow` true and every other field equal to the input's; a valid state with either value is returned unchanged.

**Validates: Requirement 14.1**

## Testing Strategy

- Example tests: `tests/content/shared/frame-layout.test.ts`, `tests/content/shared/off-air.test.ts` (fixed values from this design).
- Property tests: `tests/content/shared/frame-layout.property.test.ts` (Property 1) and `tests/content/shared/off-air.property.test.ts` (Properties 2 to 5); task 30 adds `handset-frame.property.test.ts` (Properties 6 and 7) and `column-settle.property.test.ts` (Property 8), with example tests in `handset-frame.test.ts`, `column-settle.test.ts` and `main-column.test.ts`. Tasks 37 to 41 add `tests/engine/phone-window-setting.property.test.ts` (Property 12), `tests/background/phone-window.property.test.ts` (Property 10), `tests/content/shared/phone-window.property.test.ts` (Property 9) and `tests/content/shared/slim-handset.property.test.ts` (Property 11), with example tests beside each and `tests/platform/windows.test.ts`.
- Source scans: `tests/content/effects-scan.test.ts` lists the new files; `device.ts` is the one file allowed `.pause(`, `.play(` and `preventDefault`/`stopImmediatePropagation`, besides the two renderer controls.
- `tests/browser/params.test.ts` gains `view=window` cases.
- `tests/popup/popup-css.test.ts` checks that no `height` is fixed on `html` or `body`.
- The DOM modules (`device.ts`, the hook wiring) are checked by the operator on the fixture (`view=window`) and on the real sites; no DOM library is added.
