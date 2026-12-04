# Design Document

## Overview

The extension shell is the first spec that produces a loadable Chrome extension. It wires the existing pure modules (`src/engine/` and `src/intent/`) to the `chrome.*` APIs through thin adapters, and adds the pure stored-state logic that every surface shares. There is no visual effect and no popup UI yet; the content scripts end in an empty `mountEffects` hook.

Everything that decides the signal is pure and lives either in `src/engine/` (the Stored_State type, the State_Repairer and the Settler) or in `src/background/` (the Event_Reducer and the Message_Validator). Only `src/platform/` touches `chrome`. The service worker is a thin loop: read storage, repair, settle-and-reduce, write storage, respond. Because it holds nothing in memory between events, Chrome can stop it at any time with no loss.

Design decisions, following the reasoning already recorded in `requirements.md`:

- **One pure Settler, three callers.** The service worker, the content scripts and the future popup all compute the signal with the same `settle` function (Requirement 3, 13.3). The Settler takes a Stored_State and a clock reading and returns a new Stored_State; it reads no clock, storage or Chrome API itself.
- **Effective_Time makes time monotone.** Every event and projection uses `max(nowMs, settledAtMs)` (a non-finite `nowMs` counts as `settledAtMs`). Time never runs backwards in the stored state, so a backward system clock stalls the signal rather than corrupting it (Requirement 3.1, the Effective_Time glossary entry).
- **Settle, then reduce.** The Event_Reducer always settles to the Effective_Time first, then applies the one event. This keeps "what the signal is now" separate from "what this event changes" (Requirement 7.2).
- **Rates are positive magnitudes, reused.** The Settler converts a Combined_Context to a `ViewingContext` and calls the engine's `advanceSignal`, so "away never lowers" and "viewing never raises" stay structural (inherited from the signal-engine spec).
- **Split at every change.** Within the settled interval the Combined_Context is piecewise constant and changes only at a Viewing_Window boundary or a Session_End. The Settler splits the interval at those points and calls `advanceSignal` once per part. For finite clock readings, how the interval is divided never changes any field except `signal`; `signal` agrees within the engine's 1e-9 Tolerance when every time the Settler subtracts lies in the Exact_Clock_Range, [2^40, 2^41) ms, where those subtractions are exact, and only approximately outside it (Requirement 3.2, 3.7).
- **Repair, do not throw.** Any value read from storage is mapped to a valid Stored_State by the State_Repairer; any message is mapped to an Event or rejected by the Message_Validator. Neither throws (Requirement 2.11, 9.7).
- **Chrome behind adapters with fakes.** Each `chrome.*` API used is wrapped in a small interface in `src/platform/`, with an in-memory Fake. The service-worker and content-script logic receive adapters as arguments, so the same code runs under Vitest in Node with the Fakes (Requirement 15).
- **Two separate content builds.** Each content script must be one self-contained classic script with no `import`/`export` (Requirement 17.3). Vite builds the service worker as an ES module and each content script as its own IIFE bundle in separate build passes, and a dependency-free `Dist_Check` enforces the rule on the output (Requirement 17.6).

## Architecture

```
src/
  engine/
    state.ts        StoredState, TabEntry, Settings, FRESH_STATE builder, repairState
    settle.ts       settle, combinedContextAt, effectiveTime (pure)
  background/
    events.ts       Event union, reduceEvent (Event_Reducer)
    messages.ts     validateMessage (Message_Validator) -> Event | null
    worker.ts       the service worker: wires adapters to the pure reducer
  platform/
    storage.ts      StorageArea interface + chromeStorageLocal + FakeStorage
    alarms.ts       Alarms interface + chromeAlarms + FakeAlarms
    runtime.ts      Runtime interface + chromeRuntime + FakeRuntime
    index.ts        Platform bundle type + real adapters + fakes
  content/
    shared/
      stages.ts     (existing) STAGE_THRESHOLDS, Stage, stageForSignal
      reading.ts    SignalReading, buildReading (pure, from StoredState + nowMs)
      reading-source.ts  ReadingSource: live reading, subscribe, visibility timer
      report.ts     the reporter: TabState + reduceTab -> Page_Report sender
      mount.ts      EffectsHook type and the empty mountEffects
    tv/
      index.ts      YouTube entry: start reporter + reading source + mountEffects('tv')
    phone/
      index.ts      social entry: start reporter + reading source + mountEffects('phone')
scripts/
  icons.mjs         Icon_Script: node:zlib + node:fs reception-bar PNGs
  zip.mjs           Zip_Script: release/bad-reception-<version>.zip (Node built-ins)
  dist-check.mjs    Dist_Check: inspects dist/ after the build
public/
  manifest.json     Manifest V3
  icons/            icon-16/32/48/128.png (written by the Icon_Script)
tests/
  engine/           settle and repair property + example tests
  background/        reducer and validator property + example tests
  platform/          fake adapter tests
  content/shared/    reading and reporter tests
```

Dependency direction:

- `settle.ts` depends on `state.ts` and on the engine (`advanceSignal`, `completeFocusSession`, `createConfig`, `validateConfig`, `DEFAULT_CONFIG`, `sanitiseSignal`). `state.ts` depends on the engine (`sanitiseSignal`, `FRESH_SIGNAL`, `validateConfig`, `createConfig`, `FocusSession`).
- `background/events.ts` depends on `src/engine/` (the Settler, the reducer helpers and the focus functions) and on `src/intent/` (`toViewingContext` via the report's intent). `background/messages.ts` depends only on types. Neither imports `src/platform/`.
- `background/worker.ts` depends on `background/events.ts`, `background/messages.ts` and `src/platform/`.
- `content/shared/reading.ts` depends on `src/engine/` (the Settler and `stageForSignal`, `STAGE_THRESHOLDS`). `content/shared/report.ts` depends on `src/intent/` (`initialTabState`, `reduceTab`, `classify`). The two content entries depend on `src/platform/` and `content/shared/`.

```mermaid
flowchart TD
  worker[background/worker] --> events[background/events]
  worker --> messages[background/messages]
  worker --> platform[platform adapters + fakes]
  events --> settle[engine/settle]
  events --> intent[intent/toViewingContext]
  settle --> state[engine/state]
  settle --> enginecore[engine advanceSignal, completeFocusSession]
  state --> enginecore
  tv[content/tv] --> reader[content/shared/reading-source]
  tv --> reporter[content/shared/report]
  tv --> mount[content/shared/mount]
  tv --> platform
  phone[content/phone] --> reader
  phone --> reporter
  phone --> mount
  phone --> platform
  reader --> reading[content/shared/reading]
  reading --> settle
  reporter --> intent
```

## Components and Interfaces

### engine/state.ts

```ts
import type { FocusSession } from './focus';

export interface TabEntry {
  readonly context: 'passive' | 'intentional';
  readonly lastReportMs: number; // finite, <= settledAtMs
}

export interface RateOverrides {
  readonly [field: string]: number; // zero or more EngineConfig fields, each finite
}

export interface Settings {
  readonly demoMode: boolean;
  readonly calmEffects: boolean;
  readonly muteEffectsSound: boolean;
  readonly phoneWindow: boolean; // device-frame Requirement 14: true when fresh or missing
  readonly rateOverrides: RateOverrides;
}

export interface StoredState {
  readonly version: 1;
  readonly signal: number; // finite, 0..100
  readonly settledAtMs: number; // finite
  readonly tabs: { readonly [tabId: string]: TabEntry };
  readonly focus: FocusSession | null;
  readonly settings: Settings;
}

export const STATE_VERSION = 1;

export function freshState(nowMs: number): StoredState;
export function repairState(value: unknown, nowMs: number): StoredState;
export function activeConfig(settings: Settings): EngineConfig;
```

`freshState` builds the Requirement 2.1 fresh state: `signal` 100 (`FRESH_SIGNAL`), `settledAtMs` the sanitised clock reading, empty `tabs`, `focus` `null`, all three flags false, empty `rateOverrides`.

`repairState` turns any value into a valid Stored_State (Requirement 2). It never throws. It reads each known field, repairs it by Requirement 2.3–2.9, drops unknown fields and keys that are not decimal non-negative integers, clamps each Tab_Entry's `lastReportMs` to the repaired `settledAtMs`, and sets `version` to 1 (Requirement 2.10). A value that is not a plain object, or a missing value, becomes `freshState(nowMs)` (Requirement 2.1, 2.2). Repair is idempotent: repairing an already-valid state returns an equal state (Requirement 2.12).

`activeConfig` is the Active_Config rule: `createConfig(settings.rateOverrides)` if that passes `validateConfig`, otherwise `DEFAULT_CONFIG`. Because repair already drops invalid overrides, a repaired state's overrides always validate, but `activeConfig` re-checks so it is safe for any Settings.

Repair detail for `focus`: a value is a valid `FocusSession` only when `status` is `running`, `completed` or `abandoned`, `startedAtMs` is finite and `lengthMs` is a finite number greater than 0; otherwise `focus` becomes `null` (Requirement 2.7).

### engine/settle.ts

```ts
export function settle(state: StoredState, nowMs: number): StoredState;
```

`settle` is the Settler (Requirement 3). Algorithm:

1. `config = activeConfig(state.settings)`; `from = state.settledAtMs`; `to = effectiveTime(state, nowMs)` where `effectiveTime` is `Number.isFinite(nowMs) ? Math.max(nowMs, from) : from`.
2. Build the ordered list of breakpoints in `(from, to)`: every Viewing_Window end (`lastReportMs + STALE_LIMIT_MS` for each Tab_Entry, when strictly inside the interval) and the Session_End of a running session when strictly inside the interval. Sort ascending, dedupe. The endpoints `from` and `to` bound the parts.
3. Walk the parts in order. For each part `[a, b]`, compute the Combined_Context at the open interval using `combinedContextAt(state.tabs, a)` (the context is constant on `(a, b)` because no breakpoint lies strictly inside). Call `advanceSignal({ signal, context: toViewingContext-equivalent, elapsedMs: b - a, demoMode: settings.demoMode }, config)` and carry the new signal forward.
4. When a running session's Session_End falls at a breakpoint `t` (or before `from`, per Requirement 6.8, in which case it is treated as happening at `from`), after applying the part that ends at `t` and before the part that starts at `t`, replace `focus` and `signal` with `completeFocusSession(session, signal, sessionEnd, config)`. A Session_End at or before `from` completes at `from` (Requirement 6.8).
5. Prune every Tab_Entry whose `lastReportMs + STALE_LIMIT_MS <= to` (Requirement 3.4). Keep the others unchanged.
6. Return a new Stored_State with `signal` the final sanitised signal, `settledAtMs` equal to `to`, the pruned `tabs`, the possibly-completed `focus`, and `settings` unchanged (Requirement 3.5).

Combined_Context (Requirement 4): at a moment `m`, a Tab_Entry's Viewing_Window contains `m` when `from <= m` and `m < min(to, lastReportMs + STALE_LIMIT_MS)` — evaluated per part so it is simply "is this entry still live at the start of the part". `combinedContextAt` returns `passive` if any live entry is `passive`, else `intentional` if any live entry is `intentional`, else `away`. The result does not depend on the order of the tabs (Requirement 4.6).

The viewing context passed to `advanceSignal` is `passive`, `intentional` or `away` directly (the Combined_Context already is a `ViewingContext`), so no extra mapping is needed.

Constants used by the Settler live here and are shared with the content scripts:

```ts
export const STALE_LIMIT_MS = 25_000; // real time, never scaled by demo mode (Req 5.4)
export const HEARTBEAT_MS = 10_000; // real time (Req 5.4, 12.8)
```

### background/events.ts

```ts
export type Event =
  | { readonly kind: 'report'; readonly tabId: number; readonly intent: Intent; readonly visible: boolean }
  | { readonly kind: 'get-state' }
  | { readonly kind: 'start-focus' }
  | { readonly kind: 'cancel-focus' }
  | { readonly kind: 'update-settings'; readonly settings: PartialSettingsMessage }
  | { readonly kind: 'set-signal'; readonly signal: number }
  | { readonly kind: 'tick' }
  | { readonly kind: 'focus-end' };

export interface ReduceResult {
  readonly state: StoredState;
  readonly response: { readonly ok: true; readonly state: StoredState } | { readonly ok: false };
}

export function reduceEvent(state: StoredState, event: Event, nowMs: number): ReduceResult;
```

`reduceEvent` is the Event_Reducer (Requirement 6, 7, 8, 10, 11). It first settles with `settle(state, nowMs)` (Requirement 7.2), then applies the one event:

- `report` with `visible` true and intent `passive` or `intentional` (a Viewing report): set `tabs[tabId]` to `{ context: intent, lastReportMs: effectiveTime }` (Requirement 10.1); if `focus` is still running after settling, abandon it with `abandonFocusSession` (Requirement 6.6, 6.10).
- `report` with `visible` false or intent `untracked`: remove `tabs[tabId]` if present (Requirement 10.2); leave everything else apart from pruning (Requirement 10.3).
- `get-state`: settle only, no other change (Requirement 11.1).
- `start-focus`: if `focus` is not running, store a running session from `startFocusSession(effectiveTime, focusConfig)` where `focusConfig` is the Active_Config with `focusSessionMinutes` divided by `demoMultiplier` when `demoMode` is on (Requirement 6.1–6.3); if already running, leave unchanged (Requirement 6.4).
- `cancel-focus`: if running, replace `focus` with `abandonFocusSession`, signal unchanged (Requirement 6.5).
- `update-settings`: set each flag the message holds; if the message holds `rateOverrides`, replace the stored overrides as a whole, but only if `createConfig(newOverrides)` passes `validateConfig` — otherwise apply none of the message (Requirement 11.2–11.4). A running session's `lengthMs` is left unchanged (Requirement 11.7).
- `set-signal`: if `demoMode` is on, set `signal` to the sanitised value; if off, leave the signal unchanged (Requirement 11.5, 11.6).
- `tick`, `focus-end`: settle only (Requirement 8.4, 8.5). Any late focus completion already happened inside `settle`.

`reduceEvent` reads only its arguments and uses no Chrome API, DOM, timer or clock (Requirement 7.6). Its response is `{ ok: true, state }` for an accepted event and `{ ok: false }` where the caller rejected the message before building an Event (the worker handles rejection; see below). Every returned state has a `signal` in 0..100 and satisfies Requirement 1 (Requirement 7.8).

The focus bonus applies at most once because `completeFocusSession` only completes a `running` session and leaves a `completed` one unchanged; whichever event settles across the Session_End first completes it, and later events see a `completed` session (Requirement 6.9).

### background/messages.ts

```ts
export interface Sender {
  readonly id?: string;
  readonly tab?: { readonly id?: number };
  readonly frameId?: number;
  readonly documentLifecycle?: string; // Document_Lifecycle; missing or undefined counts as 'active'
}

export function validateMessage(
  message: unknown,
  sender: Sender,
  extensionId: string,
): Event | null;
```

`validateMessage` is the Message_Validator (Requirement 9). It returns an Event when the message is well formed and the sender is allowed, and `null` otherwise. It never throws for any message or sender value (Requirement 9.7). Rules:

- The message must be a plain object whose `type` is one of `report`, `get-state`, `start-focus`, `cancel-focus`, `update-settings`, `set-signal`, and whose other fields are exactly the fields that type defines, with values of the declared types; any extra field makes it malformed (Requirement 9.3).
- A `report` needs a sender with a tab whose `sender.tab.id` is a safe integer ≥ 0 and whose `sender.frameId` is a safe integer ≥ 0. It is then accepted in exactly two cases (Requirement 9.1):
  - the sender is the tab's active top document: `frameId` 0 and Document_Lifecycle `active` (a missing or undefined `documentLifecycle` counts as `active`);
  - the sender is a Departing_Document: Document_Lifecycle `pending_deletion` or `cached`, with any `frameId`. The validator builds its Event with `visible` false whatever the message said (Requirement 9.9), so the reducer can only remove that tab's Tab_Entry and never add or refresh one (Requirement 10.2, 10.5).
- Every other report sender is rejected: a non-zero `frameId` with an `active` (or missing) Document_Lifecycle, any `prerender` document, and a `documentLifecycle` that is present but is not one of the four known strings, including a non-string or an accessor (Requirement 9.10).
- Why the Departing_Document case exists: during a cross-site navigation Chrome swaps the tab's top frame before the old document unloads, so the old document's last hidden reports carry a non-zero `frameId` and `pending_deletion`. The manifest injects content scripts only in the top frame (`all_frames` false) and declares no `externally_connectable`, so such a sender is the tab's former top document. Accepting it is safe because removing a Tab_Entry never lowers the signal (Requirement 10.4, Property 11).
- Every Control_Message is accepted only from the extension's own pages: `sender.id === extensionId` and `sender.tab` is absent (Requirement 9.2).
- `update-settings` requires `settings` to be a plain object holding one or more of `demoMode`, `calmEffects`, `muteEffectsSound` as booleans and/or `rateOverrides` as a plain object of `EngineConfig` fields with finite numbers (Requirement 9.4).
- `set-signal` requires `signal` to be a finite number in 0..100 (Requirement 9.5).

A `report` maps to `{ kind: 'report', tabId, intent, visible }`, with `visible` forced to false for a Departing_Document; the control messages map to their matching Event kinds. `tick` and `focus-end` are not messages and are never produced here.

### background/worker.ts

The service worker is the only module here that touches `src/platform/`. It registers its listeners synchronously on first run (Requirement 7.5) and serialises every event through a promise queue so no storage write is lost (Requirement 7.4).

```ts
export function startWorker(platform: Platform): void;
```

For each event (a validated message, a `tick` alarm, a `focus-end` alarm, or install/startup), the worker:

1. Reads `state` from storage and repairs it with `repairState(value, nowMs)` (Requirement 7.1).
2. For a message, calls `validateMessage`; if it returns `null`, responds `{ ok: false }` and makes no write (Requirement 9.6).
3. Calls `reduceEvent(repaired, event, nowMs)`.
4. Writes the result state to `storage.local` under `state`, then keeps the Focus_Alarm in step with the result: set `focus-end` for a running session's Session_End, clear it otherwise (Requirement 6.11, 6.12).
5. Sends the response (Requirement 9.8).

`nowMs` is read once per event from the clock adapter. `runtime.onInstalled` and `runtime.onStartup` write the fresh state when none is stored (Requirement 8.1), repair-and-settle an existing one (Requirement 8.2), and create the `tick` alarm at a 0.5-minute period if missing (Requirement 8.3). An alarm with any other name is ignored (Requirement 8.6). The worker never sends messages to tabs (Requirement 13.10). A storage read or write failure drops that event, responds `{ ok: false }` where a response is expected, and lets later events continue (Requirement 7.9).

### platform/

Each adapter is a small interface plus a real `chrome.*` implementation and an in-memory Fake (Requirement 15).

```ts
// storage.ts
export interface StorageArea {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  onChanged(listener: (area: string, changes: Record<string, { oldValue?: unknown; newValue?: unknown }>) => void): void;
}

// alarms.ts
export interface Alarms {
  create(name: string, info: { periodInMinutes?: number; when?: number }): Promise<void>;
  get(name: string): Promise<{ name: string } | null>;
  clear(name: string): Promise<void>;
  onAlarm(listener: (name: string) => void): void;
}

// runtime.ts
export interface Runtime {
  readonly id: string;
  sendMessage(message: unknown): Promise<unknown>;
  onMessage(listener: (message: unknown, sender: Sender, respond: (response: unknown) => void) => boolean | void): void;
  onInstalled(listener: () => void): void;
  onStartup(listener: () => void): void;
}

export interface Clock { now(): number; }

export interface Platform {
  readonly storage: StorageArea;
  readonly alarms: Alarms;
  readonly runtime: Runtime;
  readonly clock: Clock;
}
```

The real adapters wrap `chrome.storage.local`, `chrome.alarms` and `chrome.runtime`; `Clock` wraps `Date.now`. Since device-frame task 38, `windows.ts` adds a `Windows` adapter over `chrome.windows.get` and `chrome.windows.create` with a `FakeWindows`, and `Platform` gains an optional `windows` member (real in `chromePlatform`, a Fake in `fakePlatform`); the worker answers a Phone_Window_Request through it without reading or writing storage (device-frame design, "Phone window"). The Fakes hold their data in memory: `FakeStorage` notifies `onChanged` with old and new values on every `set` (Requirement 15.3) and can be told to fail the next read or write (Requirement 15.6); `FakeAlarms` lets a test fire an alarm by name (Requirement 15.4); `FakeRuntime` lets a test deliver a message with a given sender and collect the response (Requirement 15.5), and carries a fixed `id`. A `FakeClock` returns a settable time. Because `startWorker` and the content-script start functions take a `Platform`, tests run the same code in Node with the Fakes (Requirement 15.7). The `chrome` global is used only in this directory (Requirement 15.8); a lint block for `src/platform/**` is the single place `chrome` is allowed.

### content/shared/reading.ts

```ts
export interface SignalReading {
  readonly signal: number; // 0..100
  readonly stage: Stage; // stageForSignal(signal)
  readonly stageProgress: number; // 0..1
}

export function buildReading(state: StoredState, nowMs: number): SignalReading;
```

`buildReading` is pure and lives in `src/content/shared/` (Requirement 13.9). It settles the state with the engine's `settle` and takes the result `signal` (Requirement 13.2, 13.3), computes `stage = stageForSignal(signal)`, and computes `stageProgress` as `(upper - signal) / (upper - lower)` using the stage's bounds from `STAGE_THRESHOLDS` (upper and lower are 100 and 80 for stage 0, 20 and 0 for stage 4), and 0 for stage 5 (Requirement 13.6, 13.7). The progress is clamped to 0..1 and never decreases as the signal falls within a stage (Requirement 13.8).

### content/shared/reading-source.ts

```ts
export interface ReadingSource {
  current(): SignalReading;
  classification(): Classification;
  settings(): { readonly calmEffects: boolean; readonly muteEffectsSound: boolean };
  subscribe(listener: (reading: SignalReading) => void): () => void;
}

export function startReadingSource(platform: Platform): ReadingSource & { stop(): void };
```

The Reading_Source reads `state` from storage on start and on every `storage.onChanged` for `state` in the `local` area, repairing the value with `repairState` (Requirement 13.1). While the document is visible it recomputes the reading every 250 ms with `buildReading` and the current clock, and notifies subscribers (Requirement 13.4); while hidden it stops the timer and recomputes once when the document becomes visible again (Requirement 13.5). It exposes the current Classification and the `calmEffects`/`muteEffectsSound` settings to the Effects_Hook (Requirement 14.3). This is the one content module that reads `document.visibilityState`; it receives the `Platform` so storage access stays behind an adapter, but visibility and the 250 ms timer are DOM/timer calls that belong to content scripts.

### content/shared/report.ts

```ts
export function startReporter(platform: Platform, getUrl: () => string): { stop(): void };
```

The reporter keeps a `TabState` from `initialTabState` and feeds it each top-level URL with `reduceTab` (Requirement 12.1). It computes `visible` from `document.visibilityState === 'visible'`, never from window focus (Requirement 12.2). It sends a Page_Report (`{ type: 'report', intent, visible }`) via `runtime.sendMessage`:

- on start, with the current Classification's intent and `visible` (Requirement 12.3);
- within 1000 ms of an in-page URL change while visible, using a 250 ms poll that also catches SPA navigations (Requirement 12.4, the reading cadence note);
- on `visibilitychange`, after re-checking the URL (Requirement 12.5);
- on `pagehide` with `visible` false (Requirement 12.6);
- on `pageshow` from the back-forward cache with the current intent and `visible` (Requirement 12.7);
- every `HEARTBEAT_MS` while visible, and never while hidden (Requirement 12.8, 12.9).

If a send fails because the extension context is invalid, the reporter stops all timers and listeners, calls the Effects_Hook cleanup, and raises no uncaught error (Requirement 12.10). Any other send failure drops that report and continues (Requirement 12.11).

### content/shared/mount.ts

```ts
export type Mode = 'tv' | 'phone';

export interface EffectsHook {
  (mode: Mode, source: ReadingSource): (() => void) | void;
}

export const mountEffects: EffectsHook; // this spec: adds nothing, returns a no-op cleanup
```

In this spec `mountEffects` adds no DOM nodes, styles or listeners and returns a cleanup that does nothing (Requirement 14.4). It leaves the host page unchanged (Requirement 14.5). The effects specs replace the body.

### content/tv/index.ts and content/phone/index.ts

Each entry builds the real `Platform`, starts the reading source and the reporter, and calls `mountEffects(mode, source)` once with its Mode (`tv` for YouTube, `phone` for the social sites) (Requirement 14.1, 14.2). The TV entry matches the YouTube hosts in `TRACKED_HOSTS`; the phone entry matches the x.com, twitter.com and instagram.com hosts. Each is bundled as one self-contained classic script (Requirement 17.3).

## Data Models

| Name | Shape | Notes |
|---|---|---|
| StoredState | `{ version: 1, signal, settledAtMs, tabs, focus, settings }` | The one object under key `state`; plain JSON (Requirement 1) |
| TabEntry | `{ context: 'passive' \| 'intentional', lastReportMs }` | `lastReportMs` ≤ `settledAtMs` (Requirement 1.2) |
| Settings | `{ demoMode, calmEffects, muteEffectsSound, rateOverrides }` | Flags boolean; overrides a plain object of finite `EngineConfig` fields (Requirement 1.3) |
| FocusSession | engine tagged union by `status` | Most recent session or `null` (Requirement 1.1) |
| Event | tagged union by `kind` | Reducer input: report, five control events, `tick`, `focus-end` |
| SignalReading | `{ signal, stage, stageProgress }` | Derived for effects; never stored (Requirement 13.6) |
| TabState | intent reducer state | From `src/intent/`, held per content script (Requirement 12.1) |
| Platform | `{ storage, alarms, runtime, clock }` | Adapter bundle; real or Fake (Requirement 15) |

Every stored value is a plain object, string, finite number, boolean or `null`, so it survives `structuredClone` and a `JSON` round trip unchanged (Requirement 1.4). The `tabs` map is keyed by the tab id written as a decimal string.

## Error Handling

| Input problem | Behaviour |
|---|---|
| `state` missing or not a plain object | `repairState` returns the fresh state (Requirement 2.1, 2.2) |
| `signal` not a number / out of range | 100, else `sanitiseSignal` (Requirement 2.3) |
| `settledAtMs` not finite | the given clock reading (Requirement 2.4) |
| Tab_Entry with a bad key, context or `lastReportMs` | dropped; others kept (Requirement 2.5) |
| Tab_Entry `lastReportMs` beyond `settledAtMs` | clamped to `settledAtMs` (Requirement 2.6) |
| `focus` not a valid session | `null` (Requirement 2.7) |
| settings flag not boolean | false (Requirement 2.8) |
| `rateOverrides` invalid or failing `validateConfig` | empty overrides (Requirement 2.9) |
| Non-finite clock reading to the Settler | Effective_Time is `settledAtMs`; no time passes |
| System clock moved back | Effective_Time stays at `settledAtMs`; signal unchanged |
| Message malformed or sender not allowed | rejected; `{ ok: false }`; no write (Requirement 9.6) |
| Report from a Departing_Document (old document after a cross-site navigation or entering the back-forward cache) | accepted as a not-viewing report: the tab's Tab_Entry is removed, none is added (Requirement 9.1, 9.9, 10.5) |
| Report from a `prerender` document, a non-top active frame, or with an unknown `documentLifecycle` | rejected (Requirement 9.10) |
| `update-settings` with invalid `rateOverrides` | none of the message applied (Requirement 11.4) |
| `set-signal` while demo mode off | signal unchanged (Requirement 11.6) |
| Storage read/write fails | drop the event, `{ ok: false }`, continue (Requirement 7.9) |
| Send fails, context invalid (content) | stop timers/listeners, run cleanup, no throw (Requirement 12.10) |
| Send fails otherwise (content) | drop the report, continue (Requirement 12.11) |
| Alarm with an unknown name | ignored (Requirement 8.6) |

No pure function here throws: `repairState`, `settle`, `reduceEvent`, `validateMessage` and `buildReading` are total over any input of their declared argument types (Requirement 2.11, 3.9, 7.8, 9.7).

## Testing Strategy

- Vitest in the Node environment; fast-check for properties, at least 200 runs each (`numRuns: 200`), matching the existing `tests/engine/arbitraries.ts` convention (`PROPERTY_RUNS = 200`).
- Each correctness property below is one test in a `*.property.test.ts` file, titled with its property number and the requirements it validates. Tag format: **Feature: extension-shell, Property {number}: {property_text}**.
- Pure logic is tested directly: `repairState`, `settle`, `reduceEvent`, `validateMessage` and `buildReading` take plain data, so property tests drive them with generated inputs and no Chrome or DOM.
- Shared fast-check arbitraries live in `tests/background/arbitraries.ts` and `tests/engine/arbitraries.ts`: a `storedStateArb` (valid states, with empty and many-tab maps, running/completed/abandoned/`null` focus, demo on and off, valid and empty overrides), a `junkValueArb` for repair (non-objects, wrong-typed fields, bad tab keys, out-of-range numbers, NaN, infinities), an `eventArb` and an `eventSequenceArb` (ordered events with non-decreasing clock readings), a `messageArb` / `senderArb` pair for the validator (well-formed, extra-field, wrong-sender and junk cases), and a `clockArb` including NaN, infinities and backward jumps.
- The departing-document bug (Requirement 9.1, 9.9, 9.10, 10.5) was found by loading the built extension in Chromium 159 and logging real senders, not by the test suite: the fake senders had no `documentLifecycle` field, so every generated report sender looked like an active document. The fake sender generators now include `documentLifecycle` values (missing, `undefined`, `active`, `prerender`, `cached`, `pending_deletion`, unknown strings, non-strings and accessors) combined with zero and non-zero `frameId`s.
- Adapter Fakes are tested with example-based tests: `FakeStorage` notifies `onChanged` with old and new values, a forced failure rejects the next read or write; `FakeAlarms` fires by name; `FakeRuntime` round-trips a message and sender to a response. The service worker is tested end to end against the Fakes: deliver a message sequence, fire alarms, and assert the stored state and responses (Requirement 15, 7, 8).
- Example-based tests cover the concrete cases named in the requirements: a fresh install writing the fresh state; a one-week gap with one stale tab draining for exactly 25 s; a focus session completing late; a backward clock stalling the signal; a `set-signal` ignored with demo off; an `update-settings` with invalid overrides changing nothing; the manifest permissions equalling exactly `storage` and `alarms`.
- The Vite build, the `Dist_Check`, the `Zip_Script` and the `Icon_Script` are checked by running their Node scripts and asserting the output: the content bundles contain no `import`/`export`/`import(`, no bundle contains `eval(`, `new Function`, `fetch(`, `XMLHttpRequest`, `WebSocket`, `EventSource` or `sendBeacon`, every file named in the manifest exists, the permissions match Requirement 16.2, the zip holds `dist/` at its root, and the Icon_Script writes byte-identical 16/32/48/128 px RGBA PNGs on repeated runs (Requirement 17.6, 17.5, 18).
- Lint blocks (added to `eslint.config.js`) enforce purity: `src/engine/**` already forbids Chrome, DOM, timers and `Date.now`; new blocks forbid `src/background/events.ts` and `src/background/messages.ts` from importing `src/platform/`, `src/content/` or `src/popup/` and from using `chrome`, `window`, `document`, `setTimeout`, `setInterval`, `performance` or `Date.now` (Requirement 19.3), and allow the `chrome` global only under `src/platform/**` (Requirement 15.8).

## Correctness Properties

A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.

Unless stated otherwise, "valid Stored_State" means a value that satisfies Requirement 1 (as produced by `repairState` or the `storedStateArb`), "clock reading" means any number including NaN and infinities, and "event sequence" means a list of Events applied in order with non-decreasing clock readings. The Tolerance is the engine's 1e-9. The Exact_Clock_Range is [2^40, 2^41) ms (Requirements glossary); a property that compares signals from differently split histories within the Tolerance holds only when the times it lists lie in that range, because only there are the Settler's subtractions exact.

### Property 1: The stored signal stays in range after any events

For any valid Stored_State and any event sequence with any clock readings, every Stored_State returned by `reduceEvent` (and every intermediate state) has a `signal` that is a finite number from 0 to 100 and satisfies Requirement 1.

**Validates: Requirements 3.6, 7.8, 1.1, 1.4**

### Property 2: Settling in two steps equals settling in one

For any valid Stored_State and any finite clock readings `t1 <= t2`, settling to `t1` and then settling the result to `t2` gives a Stored_State whose every field other than `signal` exactly equals the same field of the original settled to `t2`. When `settledAtMs`, every Tab_Entry's `lastReportMs + STALE_LIMIT_MS`, the end (`startedAtMs + lengthMs`) of the focus session, if there is one, `t1` and `t2` all lie in the Exact_Clock_Range, the two `signal` values are also equal within the Tolerance. Outside that range they agree only approximately. Non-finite readings are excluded because they let no time pass: with `t1` finite and later than `settledAtMs` and `t2 = +Infinity`, one step stays at `settledAtMs` while two steps stay at `t1`.

**Validates: Requirements 3.1, 3.2, 3.7**

### Property 3: A silent tab drains for at most the stale limit

For any valid Stored_State whose only Tab_Entry has `lastReportMs` L, and any Effective_Time T, the total time the Settler applies a viewing context equals `max(0, min(T, L + STALE_LIMIT_MS) - settledAtMs)`, however large T is, and the limit is unaffected by demo mode.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4**

### Property 4: With no viewing tabs the signal never falls

For any valid Stored_State that has no Tab_Entry whose Viewing_Window is non-empty (including a state with no tabs), and any clock reading, the settled `signal` is greater than or equal to the input `signal`.

**Validates: Requirements 3.3, 4.3, 4.4**

### Property 5: Adding a passive viewer never leaves more signal

For any valid Stored_State and any clock reading, adding one `passive` Tab_Entry (for a tab id the state does not have, with any `lastReportMs` no greater than `settledAtMs`) gives a settled `signal` no greater than the settled `signal` of the state without that entry plus the Tolerance, when `settledAtMs`, every Tab_Entry's `lastReportMs + STALE_LIMIT_MS` (including the added one), the end (`startedAtMs + lengthMs`) of the focus session, if there is one, and the clock reading (if finite) all lie in the Exact_Clock_Range. The result is also independent of the order in which tabs are listed, exactly, for any clock reading.

**Validates: Requirements 4.1, 4.2, 4.5, 4.6**

### Property 6: The focus bonus applies at most once and never after viewing

For any valid Stored_State with a running session and any event sequence, the `focusBonus` is added to the signal at most once; and for any sequence in which a Viewing report is handled between the session's start and its Session_End, the session ends `abandoned` and no bonus is added.

**Validates: Requirements 6.6, 6.7, 6.8, 6.9, 6.10**

### Property 7: Replay is deterministic

For any valid Stored_State, any event sequence and any non-decreasing clock readings, replaying the same events with the same readings from the same Stored_State gives the same final Stored_State. `reduceEvent`, `settle`, `repairState` and `validateMessage` compute their results from their arguments only.

**Validates: Requirements 3.8, 7.3, 7.6, 7.7**

### Property 8: Repair and validation never throw

For any value and any clock reading, `repairState` returns a Stored_State that satisfies Requirement 1 without throwing, and repairing an already-valid Stored_State returns an equal one. For any message value and any sender value, `validateMessage` returns an Event or `null` without throwing, and a rejected message leaves the state unchanged. For report senders: a report from a Departing_Document (Document_Lifecycle `pending_deletion` or `cached`, any `frameId`) is accepted only as a not-viewing report for its tab, with `visible` false whatever the message said; a viewing report needs `frameId` 0 and an `active` (or missing) Document_Lifecycle; reports from `prerender` documents, from non-top active frames, and with an unknown `documentLifecycle` are rejected.

**Validates: Requirements 2.11, 2.12, 9.1, 9.3, 9.6, 9.7, 9.9, 9.10, 10.5**

### Property 9: A content projection equals the stored projection

For any valid Stored_State and any clock reading, the `signal` that `buildReading` computes equals the `signal` the Settler returns for the same Stored_State and clock reading, so a content script and the service worker always agree.

**Validates: Requirements 13.2, 13.3**

### Property 10: Stage progress is bounded and monotone

For any valid Stored_State and any clock reading, the `stageProgress` of the resulting Signal_Reading is a number from 0 to 1, equals `(upper - signal) / (upper - lower)` for the signal's stage (0 for stage 5), equals `stageForSignal(signal)` for the `stage`, and does not decrease as the signal falls within one stage.

**Validates: Requirements 13.6, 13.7, 13.8**

### Property 11: A hidden or untracked report never lowers the signal later

For any valid Stored_State and any later clock reading `t`, handling a Page_Report with `visible` false (or intent `untracked`) and then settling to `t` gives a `signal` no lower than settling the same Stored_State to `t` without that report minus the Tolerance, when `settledAtMs`, the report's Effective_Time, `t`, every Tab_Entry's `lastReportMs` and `lastReportMs + STALE_LIMIT_MS`, and the `startedAtMs` and end (`startedAtMs + lengthMs`) of the focus session, if there is one, all lie in the Exact_Clock_Range. The Tolerance here is the engine's 1e-9; inside the Exact_Clock_Range every subtraction is exact and the only rounding left is in multiplications (about 1e-13), so the test asserts 1e-9.

**Validates: Requirements 10.2, 10.4**

### Property 12: A report changes only its own tab

For any valid Stored_State and any Viewing report for tab id `k`, the Tab_Entries for every tab other than `k` are unchanged except for stale-tab pruning and the focus abandonment of Requirement 6.6.

**Validates: Requirements 10.1, 10.3**

### Property 13: Settings changes are all-or-nothing and keep a running session

For any valid Stored_State and any `update-settings` event, when the message's `rateOverrides` give a config that fails `validateConfig` the state changes only by settling (no setting applied); otherwise every field the message holds is set and every field it omits is kept, and a running session's `lengthMs` is unchanged either way.

**Validates: Requirements 11.2, 11.3, 11.4, 11.7**

### Property 14: set-signal obeys demo mode

For any valid Stored_State and any in-range signal value, handling a `set-signal` event sets the signal to that value when `demoMode` is on and leaves the settled signal unchanged when `demoMode` is off.

**Validates: Requirements 11.5, 11.6**

### Property 15: The toolbar badge shows the popup number and the stage

For any valid Stored_State, `badgeFor(state).text` is "OFF" exactly when `signal` is 0 and otherwise `String(displayedSignal(signal))`, 1 to 3 characters long; `colour` is `BADGE_COLOURS[stageForSignal(signal)]`, so two states in the same stage get the same colour; and `title` matches "Bad Reception: signal N of 100, <Stage_Name>" with N the badge's number (0 for "OFF"). The input is not changed.

**Validates: Requirements 20.1, 20.2, 20.3, 20.4**

## Toolbar badge (amendment, Requirement 20)

- `src/platform/action.ts`: `Action` (`setBadgeText(text)`, `setBadgeBackgroundColor(colour)`, `setTitle(title)`, each a promise), `chromeAction()` over `chrome.action` with no `tabId`, and `FakeAction` (last values, a call log, `failNext(n)`). `Platform.action` is optional like `Platform.windows`; `chromePlatform` and `fakePlatform` fill it.
- `src/background/badge.ts` (pure): `BADGE_COLOURS` (#1f7a3a for stages 0 to 2, #9a6200 for 3 and 4, #5e2c22 for 5; each at least 4.5:1 against Chrome's white badge text), `BADGE_OFF_TEXT` and `badgeFor(state)`. It imports `displayedSignal` and `stageName` from `src/popup/text.ts`, so the rule is written once.
- `src/background/worker.ts`: after a successful write and the Focus_Alarm sync, `syncBadge` calls the three setters with `badgeFor(next)`, each rejection caught. No badge call follows a failed read, a rejected message or a failed write.
