# Design Document

## Overview

The signal engine is a set of pure TypeScript functions and types in `src/engine/`. Every function takes all its inputs as arguments and returns a new value. There is no clock, storage, DOM or Chrome API. The service worker reads timestamps from storage, computes elapsed milliseconds, and calls the engine. The try-it page calls the same functions with a slider value.

Design decisions:

- **Rates are positive magnitudes.** The sign comes from the context (`passive` and `intentional` subtract, `away` adds). This makes "viewing never raises" and "away never lowers" structural, not a matter of rate values.
- **Constant-context steps are composable.** Within one step the direction is fixed, so clamping at 0 or 100 cannot change the result of splitting a duration into parts. This is why Requirement 4.1 holds exactly, up to floating-point error.
- **Sanitise, do not throw.** Bad numbers are mapped to defined values (Requirement 9). Configuration validation returns a result object.
- **Stage thresholds are not duplicated.** `structure.md` puts them in `src/content/shared/stages.ts`. That file is pure and has no imports, so the engine re-exports it. Stage mapping is therefore tested from the engine's test suite without making `engine/` depend on content scripts at runtime beyond that one pure module.
- **Focus session and antenna are small state machines** with transition functions that return new state.

## Architecture

```
src/
  engine/
    config.ts      EngineConfig, DEFAULT_CONFIG, createConfig, validateConfig
    sanitise.ts    sanitiseSignal, sanitiseElapsedMs, sanitiseContext, constants
    signal.ts      advanceSignal
    focus.ts       FocusSession, startFocusSession, completeFocusSession, abandonFocusSession
    antenna.ts     AntennaState, newVisit, useAntenna
    index.ts       named re-exports, including stage mapping
  content/shared/
    stages.ts      STAGE_THRESHOLDS, Stage, stageForSignal (pure, no imports)
tests/
  engine/          mirrors src/engine; *.property.test.ts for properties
  content/shared/  stages tests
```

Dependency direction: `index.ts` depends on the others; `signal.ts` depends on `config.ts` and `sanitise.ts`; `focus.ts` depends on `config.ts` and `sanitise.ts`; `antenna.ts` depends on nothing. `engine/` may import only `content/shared/stages.ts` from outside itself.

## Components and Interfaces

### config.ts

```ts
export interface EngineConfig {
  readonly passiveDrainPerMinute: number; // > intentionalDrainPerMinute
  readonly intentionalDrainPerMinute: number; // >= 0
  readonly awayRefillPerMinute: number; // >= 0
  readonly focusBonus: number; // 0..100
  readonly focusSessionMinutes: number; // > 0
  readonly demoMultiplier: number; // 1..10000
}

export type ConfigValidation =
  | { readonly ok: true; readonly config: EngineConfig }
  | { readonly ok: false; readonly errors: readonly string[] };

export const DEFAULT_CONFIG: EngineConfig; // 4.0, 1.5, 1.0, 40, 25, 60 (frozen)
export function createConfig(overrides?: Partial<EngineConfig>): EngineConfig; // merges only, does not validate
export function validateConfig(candidate: EngineConfig): ConfigValidation;
```

`validateConfig` collects every error. Non-finite numbers are one error per field.

### sanitise.ts

```ts
export const SIGNAL_MIN = 0;
export const SIGNAL_MAX = 100;
export const FRESH_SIGNAL = 100;
export const MAX_ELAPSED_MS = 365 * 24 * 60 * 60 * 1000;

export type ViewingContext = 'passive' | 'intentional' | 'away';

export function sanitiseSignal(value: number): number; // NaN -> 100, else clamp to 0..100
export function sanitiseElapsedMs(value: number): number; // negative/NaN -> 0
export function sanitiseContext(value: string): ViewingContext; // unknown -> 'away'
```

`sanitiseElapsedMs` does not cap. The cap is applied in `advanceSignal` after the demo multiplier (Requirement 5.4).

### signal.ts

```ts
export interface AdvanceInput {
  readonly signal: number;
  readonly context: ViewingContext;
  readonly elapsedMs: number;
  readonly demoMode: boolean;
}

export function advanceSignal(input: AdvanceInput, config: EngineConfig): number;
```

Algorithm:

1. `signal = sanitiseSignal(input.signal)`; `context = sanitiseContext(input.context)`.
2. `ms = sanitiseElapsedMs(input.elapsedMs)`; if `demoMode`, `ms *= config.demoMultiplier`; `ms = min(ms, MAX_ELAPSED_MS)`.
3. `minutes = ms / 60000`.
4. `delta` is `-passive * minutes`, `-intentional * minutes` or `+refill * minutes`.
5. Return `clamp(signal + delta, 0, 100)`.

The function assumes a valid config. Passing an invalid config is a caller error; callers validate at the boundary (settings load). The function still never returns NaN for finite configs.

### focus.ts

```ts
export type FocusSession =
  | { readonly status: 'running'; readonly startedAtMs: number; readonly lengthMs: number }
  | { readonly status: 'completed'; readonly startedAtMs: number; readonly lengthMs: number }
  | { readonly status: 'abandoned'; readonly startedAtMs: number; readonly lengthMs: number };

export interface FocusResult {
  readonly session: FocusSession;
  readonly signal: number;
}

export function startFocusSession(nowMs: number, config: EngineConfig): FocusSession;
export function completeFocusSession(session: FocusSession, signal: number, nowMs: number, config: EngineConfig): FocusResult;
export function abandonFocusSession(session: FocusSession, signal: number): FocusResult;
```

Only a `running` session whose `nowMs >= startedAtMs + lengthMs` completes and earns the bonus. All other cases return the same session and the sanitised signal. Because a completed session cannot complete again, the bonus applies at most once. The session length is copied into the session at start, so a later settings change does not alter a running session.

### antenna.ts

```ts
export const FIRST_BURST_MS = 20000;
export const MIN_BURST_MS = 100;

export interface AntennaState {
  readonly usesThisVisit: number;
}

export interface AntennaUse {
  readonly state: AntennaState;
  readonly burstMs: number;
}

export function newVisit(): AntennaState; // usesThisVisit: 0
export function useAntenna(state: AntennaState): AntennaUse;
```

`burstMs = FIRST_BURST_MS / 2 ** usesThisVisit`, and 0 if that is below `MIN_BURST_MS`. The sequence is 20000, 10000, 5000, 2500, 1250, 625, 312.5, 156.25, then 0. `usesThisVisit` is capped at a small constant so it cannot overflow. The functions have no signal parameter.

### stages.ts (src/content/shared)

```ts
export type Stage = 0 | 1 | 2 | 3 | 4 | 5;
export const STAGE_THRESHOLDS: readonly [80, 60, 40, 20]; // lower bound of stages 0..3
export function stageForSignal(signal: number): Stage;
```

Rule: `s >= 80 -> 0`, `s >= 60 -> 1`, `s >= 40 -> 2`, `s >= 20 -> 3`, `s > 0 -> 4`, else 5. The input is sanitised first, using a local copy of the clamp so that `stages.ts` has no imports.

## Data Models

| Name | Shape | Notes |
|---|---|---|
| Signal | `number` in [0, 100] | Fresh install value is 100 |
| ViewingContext | `'passive' \| 'intentional' \| 'away'` | Untracked pages map to `away` before the call |
| EngineConfig | see above | Immutable, defaults frozen |
| FocusSession | tagged union by `status` | Stored by the caller; serialisable JSON |
| AntennaState | `{ usesThisVisit }` | Serialisable JSON; reset by `newVisit()` |
| Stage | `0..5` | Derived, never stored |

All types are plain JSON-compatible data so the service worker can persist them in `chrome.storage.local`.

## Error Handling

| Input problem | Behaviour |
|---|---|
| Elapsed time negative or NaN | Treated as 0 |
| Elapsed time infinite or huge | Capped at 365 days after the demo multiplier |
| Signal NaN | Replaced by 100 |
| Signal outside 0..100 or infinite | Clamped |
| Unknown context string | Treated as `away` |
| Invalid configuration | `validateConfig` returns `ok: false` with all errors. Engine functions do not re-validate |
| Completing or abandoning a finished session | Returns the same session and signal |
| Completing a session early | Returns the same session and signal |

No function in the engine throws.

## Testing Strategy

- Vitest in the Node environment; fast-check for properties, at least 200 runs each (`numRuns: 200`).
- Each correctness property below is one test in a `*.property.test.ts` file, titled with its property number and the requirement it validates.
- Example-based tests cover the exact defaults, boundary stages (0, 0.001, 19.999, 20, 40, 60, 80, 100), the antenna sequence values, and a one-week gap.
- Floating-point comparison uses an absolute tolerance of 1e-9 where stated.
- Shared fast-check arbitraries (signal, elapsed time, context, valid config) live in `tests/engine/arbitraries.ts`.
- A lint rule (`no-restricted-imports` and `no-restricted-globals`) enforces Requirement 10 for `src/engine/**`.

## Correctness Properties

A property is a statement that must hold for all generated inputs. "Signal" means a finite number from 0 to 100 unless stated. "Valid config" means one accepted by `validateConfig`. Generators for elapsed time include 0, very small, week-long, and `Number.MAX_SAFE_INTEGER` values.

### Property 1: Signal stays in range

For any signal (including NaN and infinities), any context, any elapsed time (including negative, NaN and infinite), any demo setting and any valid config, `advanceSignal` returns a finite number from 0 to 100 inclusive.

**Validates: Requirements 3.4, 4.2, 4.3, 9.3, 9.5**

### Property 2: Time away never lowers the signal

For any signal, any elapsed time and any valid config, the result in the `away` context is greater than or equal to the sanitised input signal. The same holds for any unknown context string.

**Validates: Requirements 3.3, 3.5, 9.4**

### Property 3: Viewing never raises the signal

For any signal, any elapsed time, any valid config and either `passive` or `intentional` context, the result is less than or equal to the sanitised input signal.

**Validates: Requirements 3.1, 3.2, 3.6**

### Property 4: Passive never leaves more than intentional

For any signal, any elapsed time, any demo setting and any valid config, the passive result is less than or equal to the intentional result. When the elapsed time is long enough that neither result is clamped at 0 or 100, the passive result is strictly less.

**Validates: Requirements 2.2, 3.7**

### Property 5: Splitting a duration gives the same result

For any signal, any context, any demo setting, any valid config and any list of non-negative durations, applying the durations one after another gives the same signal as one step with their sum, within an absolute tolerance of 1e-9. Durations are generated below the 365-day cap.

**Validates: Requirements 4.1, 4.4**

### Property 6: Drain and refill amounts match the configured rates

For any signal, any valid config and any elapsed time that keeps the result unclamped and does not exceed the 365-day cap, the change equals `-passiveDrainPerMinute * minutes` for passive, `-intentionalDrainPerMinute * minutes` for intentional and `+awayRefillPerMinute * minutes` for away, within 1e-9. Zero elapsed time returns the sanitised signal exactly.

**Validates: Requirements 3.1, 3.2, 3.3, 3.8**

### Property 7: Demo mode equals scaled time

For any signal, any context, any valid config and any elapsed time whose scaled value stays below the cap, a step with demo mode on equals a step with demo mode off and the elapsed time multiplied by `demoMultiplier`. With demo mode off the elapsed time is used unchanged.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4**

### Property 8: Configuration validation accepts exactly the valid space

For any generated configuration, `validateConfig` returns `ok: true` if and only if every field is finite and within its stated range and passive drain is strictly greater than intentional drain. When it returns `ok: false`, the error list is non-empty and never throws. For any valid config, `createConfig(valid)` returns an equal config and leaves `DEFAULT_CONFIG` unchanged.

**Validates: Requirements 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8**

### Property 9: Stage mapping is total

For any signal from 0 to 100, including the boundary values 0, 20, 40, 60, 80 and 100, `stageForSignal` returns exactly one integer from 0 to 5, and the result matches the threshold table. For any NaN or out-of-range input it still returns a stage from 0 to 5.

**Validates: Requirements 7.1, 7.2, 7.5**

### Property 10: Stage mapping is monotonic

For any two signals `a <= b` in 0 to 100, `stageForSignal(a) >= stageForSignal(b)`. Therefore a falling signal never yields a better stage.

**Validates: Requirements 7.3**

### Property 11: Antenna bursts strictly decrease

For any number of uses from 1 to 50 in one visit, the first burst is 20000, each positive burst is exactly half the previous one, positive bursts are strictly decreasing, and once a burst is 0 every later burst is 0. No burst is negative or NaN.

**Validates: Requirements 8.1, 8.2, 8.3**

### Property 12: Antenna never touches the signal and resets on a new visit

For any signal and any sequence of antenna uses, the signal value held by the caller is unchanged, because `useAntenna` neither accepts nor returns a signal. For any state reached after any number of uses, `useAntenna(newVisit())` gives 20000. `useAntenna` does not mutate the state passed in.

**Validates: Requirements 8.4, 8.5, 8.6**

### Property 13: Abandoned focus session changes nothing

For any signal, any start time, any later time and any valid config, abandoning a running session returns an `abandoned` session and the sanitised signal unchanged, and a later `completeFocusSession` on it also leaves the signal unchanged.

**Validates: Requirements 6.4, 6.5, 6.6**

### Property 14: Focus bonus applies once, only on completion

For any signal, any start time and any valid config, completing a running session at or after start plus length returns a `completed` session and `min(100, signal + focusBonus)`. Completing it again returns the same signal. Completing before start plus length changes nothing.

**Validates: Requirements 6.1, 6.2, 6.3, 6.5, 6.7**

### Property 15: Sanitisers are total and idempotent

For any number, `sanitiseSignal` returns a finite value in 0 to 100 and `sanitiseSignal(sanitiseSignal(x))` equals `sanitiseSignal(x)`. For any number, `sanitiseElapsedMs` returns a finite-or-infinite value that is at least 0 and never NaN. For any string, `sanitiseContext` returns one of the three contexts.

**Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.6**
