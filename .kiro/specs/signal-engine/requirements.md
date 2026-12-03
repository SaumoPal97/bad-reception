# Requirements Document

## Introduction

The signal engine is the pure logic at the centre of Bad Reception. It owns one value, `signal`, from 0 to 100, shared across all tracked sites. It turns elapsed time and a viewing context into a new signal, applies the focus-session bonus, maps signal to a display stage from 0 to 5, and models the antenna burst sequence.

This spec covers `src/engine/` only. The engine uses no Chrome APIs, no DOM, no storage and no timers. It must be importable from Vitest, the service worker and the try-it page. Callers compute elapsed time from stored timestamps and pass it in.

Out of scope: intent detection, the service worker, storage, alarms, content-script effects, the popup, and the try-it page UI.

Decisions taken where the product notes were silent (reviewable):

- Stage boundaries are shared values in `effects-style.md` (80, 60, 40, 20). Each boundary value belongs to the better stage, so 80 is stage 0 and 60 is stage 1. Stage 4 covers any signal above 0 and below 20. Stage 5 is exactly 0.
- The stage thresholds live in `src/content/shared/stages.ts`, as `structure.md` requires. That module is pure and the engine re-exports it, so the engine does not duplicate the thresholds.
- Focus-session length is not scaled by the demo multiplier. The multiplier applies only to elapsed viewing and away time.
- A missing or NaN signal is replaced by 100, the value of a fresh install. Negative or NaN durations count as zero.

## Glossary

- **Signal**: a number from 0 to 100. Higher is a clearer picture.
- **Context**: one of `passive`, `intentional` or `away`. Untracked pages count as `away`.
- **Drain rate**: signal points lost per minute of viewing, stored as a positive magnitude.
- **Step**: one call that advances the signal by one duration in one context.
- **Visit**: one continuous stay on a tracked page, for antenna purposes. A new visit starts a new antenna sequence.
- **Burst**: the period of clear picture granted by one antenna use.

## Requirements

### Requirement 1: Configuration with product defaults

**User Story:** As a developer of the extension, I want a single configuration object with the product defaults, so that every part of the extension uses the same rates.

#### Acceptance Criteria

1. THE Engine SHALL define a configuration containing the passive drain rate, the intentional drain rate, the away refill rate, the focus-session bonus, the focus-session length and the demo-mode time multiplier.
2. THE Engine SHALL provide a default configuration with passive drain 4.0 per minute, intentional drain 1.5 per minute, away refill 1.0 per minute, focus bonus 40, focus-session length 25 minutes and demo multiplier 60.
3. THE default configuration SHALL pass validation.
4. THE Engine SHALL provide a function that creates a configuration from the defaults plus a partial override, without changing the defaults object.

### Requirement 2: Configuration validation

**User Story:** As a user who changes settings, I want invalid settings rejected, so that I cannot configure the product into a state where it stops protecting my attention.

#### Acceptance Criteria

1. WHEN a configuration is validated, THE Engine SHALL return either the valid configuration or a list of errors, and SHALL NOT throw.
2. IF the passive drain rate is not strictly greater than the intentional drain rate, THEN THE Engine SHALL report the configuration as invalid.
3. IF any rate, bonus, length or multiplier is NaN or infinite, THEN THE Engine SHALL report the configuration as invalid.
4. IF the intentional drain rate or the away refill rate is negative, THEN THE Engine SHALL report the configuration as invalid.
5. IF the focus bonus is below 0 or above 100, THEN THE Engine SHALL report the configuration as invalid.
6. IF the focus-session length is not greater than 0 minutes, THEN THE Engine SHALL report the configuration as invalid.
7. IF the demo multiplier is below 1 or above 10000, THEN THE Engine SHALL report the configuration as invalid.
8. WHEN a configuration is invalid, THE Engine SHALL report every violated rule, not only the first.

### Requirement 3: Advancing the signal

**User Story:** As a user, I want my signal to fall while I scroll or watch and recover while I am away, so that the screen reflects how I spend my time.

#### Acceptance Criteria

1. WHEN a step is applied in the `passive` context, THE Engine SHALL lower the signal by the passive drain rate multiplied by the elapsed minutes (after the 365-day cap in Requirement 4.3), then clamp the result to 0 to 100.
2. WHEN a step is applied in the `intentional` context, THE Engine SHALL lower the signal by the intentional drain rate multiplied by the elapsed minutes (after the 365-day cap in Requirement 4.3), then clamp the result to 0 to 100.
3. WHEN a step is applied in the `away` context, THE Engine SHALL raise the signal by the away refill rate multiplied by the elapsed minutes (after the 365-day cap in Requirement 4.3), then clamp the result to 0 to 100.
4. THE Engine SHALL never return a signal below 0 or above 100.
5. THE Engine SHALL never lower the signal in the `away` context.
6. THE Engine SHALL never raise the signal in the `passive` or `intentional` context.
7. FOR equal signal and equal elapsed time, THE Engine SHALL return a signal in the `passive` context that is less than or equal to the signal returned in the `intentional` context.
8. WHEN the elapsed time is 0, THE Engine SHALL return the sanitised input signal unchanged.

### Requirement 4: Correct behaviour for any duration

**User Story:** As a user whose laptop sleeps or whose service worker is stopped, I want the result to be the same however time is cut up, so that the signal does not depend on how often the extension happened to wake.

#### Acceptance Criteria

1. WHEN a duration is split into several consecutive steps in the same context, THE Engine SHALL return the same signal as one step of the whole duration, within an absolute tolerance of 1e-9.
2. WHEN the elapsed time is longer than any realistic gap, including one week or more, THE Engine SHALL return a finite signal within 0 to 100.
3. THE Engine SHALL treat any elapsed time above 365 days as 365 days, so that an infinite duration cannot produce NaN.
4. THE Engine SHALL compute each step from its inputs only and SHALL NOT read a clock or keep state between calls.

### Requirement 5: Demo-mode time multiplier

**User Story:** As someone presenting the product, I want time to run faster in demo mode, so that a full decay and refill cycle fits in under a minute.

#### Acceptance Criteria

1. WHILE demo mode is on, THE Engine SHALL multiply the elapsed time by the configured demo multiplier before applying any rate.
2. WHILE demo mode is off, THE Engine SHALL use the elapsed time unchanged.
3. WHEN demo mode is on, THE Engine SHALL return the same signal as a step with demo mode off and an elapsed time equal to the original time multiplied by the multiplier.
4. THE Engine SHALL apply the multiplier before the 365-day cap in Requirement 4.3.

### Requirement 6: Focus sessions

**User Story:** As a user, I want a finished focus session to restore signal and an abandoned one to give me nothing, so that the reward is earned.

#### Acceptance Criteria

1. WHEN a focus session is started, THE Engine SHALL return a running session holding its start timestamp and the session length from the configuration.
2. WHEN a running session is completed at a time at or after its start plus its length, THE Engine SHALL return a completed session and the signal raised by the focus bonus, clamped to 0 to 100.
3. IF a running session is completed before its start plus its length, THEN THE Engine SHALL return the session and the signal unchanged.
4. WHEN a running session is abandoned, THE Engine SHALL return an abandoned session and the signal unchanged.
5. IF a session that is already completed or abandoned is completed again, THEN THE Engine SHALL return the session and the signal unchanged, so that the bonus applies at most once.
6. IF a session that is already completed or abandoned is abandoned, THEN THE Engine SHALL return the session unchanged.
7. THE Engine SHALL take the current time as an argument and SHALL NOT read a clock.

### Requirement 7: Stage mapping

**User Story:** As an effects author, I want one function from signal to stage, so that TV mode, phone mode and the try-it page agree on what each signal looks like.

#### Acceptance Criteria

1. THE Engine SHALL map a signal to an integer stage from 0 to 5 using these thresholds: stage 0 for 80 to 100, stage 1 for 60 up to but not including 80, stage 2 for 40 up to but not including 60, stage 3 for 20 up to but not including 40, stage 4 for above 0 and below 20, stage 5 for exactly 0.
2. THE Engine SHALL assign every signal from 0 to 100 to exactly one stage.
3. WHEN the signal falls, THE Engine SHALL never return a better (lower-numbered) stage.
4. THE thresholds SHALL be defined once, in `src/content/shared/stages.ts`, and the engine SHALL reuse them rather than copy them.
5. IF the signal is NaN or outside 0 to 100, THEN THE Engine SHALL sanitise it as in Requirement 9 before mapping.

### Requirement 8: Antenna burst

**User Story:** As a user, I want each antenna use to give a shorter burst of clear picture than the last, so that the ritual relieves the screen briefly without defeating it.

#### Acceptance Criteria

1. WHEN the antenna is used for the first time in a visit, THE Engine SHALL return a burst of 20000 milliseconds.
2. WHEN the antenna is used again in the same visit, THE Engine SHALL return a burst of half the previous burst.
3. WHEN a burst would be shorter than 100 milliseconds, THE Engine SHALL return a burst of 0 and every later use in the same visit SHALL also return 0.
4. WHEN a new visit starts, THE Engine SHALL return an antenna state that gives 20000 milliseconds on its first use.
5. THE antenna functions SHALL take no signal and return no signal, so that an antenna use cannot change the signal.
6. THE Engine SHALL return the next antenna state instead of changing the one passed in.

### Requirement 9: Input sanitisation

**User Story:** As a developer, I want bad inputs handled in one defined way, so that corrupted storage or a clock jump cannot crash the service worker or produce a NaN signal.

#### Acceptance Criteria

1. IF the elapsed time is negative or NaN, THEN THE Engine SHALL treat it as 0.
2. IF the signal is NaN, THEN THE Engine SHALL treat it as 100.
3. IF the signal is below 0 or above 100, including infinite values, THEN THE Engine SHALL clamp it to 0 or 100.
4. IF the context is not one of `passive`, `intentional` or `away`, THEN THE Engine SHALL treat it as `away`, so that an unknown context never lowers the signal.
5. THE Engine SHALL never throw from a step, a stage mapping or an antenna use, and SHALL never return NaN.
6. THE Engine SHALL expose the sanitising functions so that callers and tests can use them directly.

### Requirement 10: Purity and portability

**User Story:** As a maintainer, I want the engine to run anywhere, so that the same code serves tests, the service worker and the try-it page.

#### Acceptance Criteria

1. THE modules under `src/engine/` SHALL NOT import `chrome`, DOM globals, `localStorage`, timers or a clock (`Date.now`, `performance.now`).
2. THE engine SHALL be importable in a plain Node Vitest environment without a DOM.
3. THE engine SHALL use named exports only and SHALL have no runtime dependencies.
4. THE engine SHALL have no `any` type.
5. THE engine SHALL have a doc comment on every public function that states its invariants.
6. THE linter SHALL fail the build if an engine module adds a forbidden import or global.
