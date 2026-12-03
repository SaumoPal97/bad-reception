# Implementation Plan

- [ ] 1. Set up minimum tooling for the engine
  - Create `package.json` with `"type": "module"`, dev dependencies only (`typescript`, `vitest`, `fast-check`, `eslint`, `typescript-eslint`, `prettier`), and the scripts `test` (`vitest run`) and `lint` (`eslint . && tsc --noEmit`). Do not add `build`, `dev` or `demo` scripts, because they belong to later specs.
  - Create `tsconfig.json` with `strict: true`, `noUncheckedIndexedAccess`, ES2022 target, and `include` for `src` and `tests`. Do not add DOM or Chrome type libraries.
  - Create `vitest.config.ts` using the Node environment and including `tests/**/*.test.ts`.
  - Create the ESLint flat config with a `no-explicit-any` error and, for `src/engine/**`, `no-restricted-imports` (patterns for `chrome`, `**/background/**`, `**/platform/**`, `**/popup/**`, `**/content/**` except `**/content/shared/stages`) and `no-restricted-globals` (`chrome`, `window`, `document`, `localStorage`, `setTimeout`, `setInterval`, `performance`) plus `no-restricted-properties` for `Date.now`.
  - Create `.prettierrc` and `.prettierignore`.
  - Add one trivial passing test so `npm test` and `npm run lint` can be run and confirmed green.
  - _Requirements: 10.2, 10.3, 10.4, 10.6_

- [ ] 2. Implement sanitising helpers
  - Create `src/engine/sanitise.ts` with the constants, `ViewingContext`, `sanitiseSignal`, `sanitiseElapsedMs` and `sanitiseContext`, each with a doc comment stating its invariants.
  - Add example tests in `tests/engine/sanitise.test.ts` for NaN, negatives, infinities, and unknown contexts.
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 10.5_

- [ ] 2.1 Write property test for sanitisers (Property 15)
  - Create `tests/engine/sanitise.property.test.ts`.
  - **Property 15: Sanitisers are total and idempotent**
  - **Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.6**

- [ ] 3. Implement configuration and validation
  - Create `src/engine/config.ts` with `EngineConfig`, a frozen `DEFAULT_CONFIG`, `createConfig` and `validateConfig` that collects every error and never throws.
  - Add example tests in `tests/engine/config.test.ts` for the exact default values and for each invalid case, including `passive === intentional`.
  - Create `tests/engine/arbitraries.ts` with shared fast-check arbitraries: signal, elapsed time, context, and a valid config generator that keeps passive strictly above intentional.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 10.5_

- [ ] 3.1 Write property test for configuration validation (Property 8)
  - Create `tests/engine/config.property.test.ts`.
  - **Property 8: Configuration validation accepts exactly the valid space**
  - **Validates: Requirements 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8**

- [ ] 4. Implement `advanceSignal`
  - Create `src/engine/signal.ts` following the algorithm in the design: sanitise, apply the demo multiplier, cap at 365 days, convert to minutes, apply the signed delta, clamp.
  - Add example tests in `tests/engine/signal.test.ts`: the three default rates over one minute, zero elapsed time, a one-week gap from 100 in passive and from 0 in away, demo mode at 60x.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.8, 4.2, 4.3, 4.4, 5.1, 5.2, 5.4, 10.5_

- [ ] 4.1 Write property test for signal range (Property 1)
  - Create `tests/engine/signal.property.test.ts` and add this property.
  - **Property 1: Signal stays in range**
  - **Validates: Requirements 3.4, 4.2, 4.3, 9.3, 9.5**

- [ ] 4.2 Write property test for time away (Property 2)
  - **Property 2: Time away never lowers the signal**
  - **Validates: Requirements 3.3, 3.5, 9.4**

- [ ] 4.3 Write property test for viewing (Property 3)
  - **Property 3: Viewing never raises the signal**
  - **Validates: Requirements 3.1, 3.2, 3.6**

- [ ] 4.4 Write property test for passive versus intentional (Property 4)
  - **Property 4: Passive never leaves more than intentional**
  - **Validates: Requirements 2.2, 3.7**

- [ ] 4.5 Write property test for step splitting (Property 5)
  - **Property 5: Splitting a duration gives the same result**
  - **Validates: Requirements 4.1, 4.4**

- [ ] 4.6 Write property test for configured rates (Property 6)
  - **Property 6: Drain and refill amounts match the configured rates**
  - **Validates: Requirements 3.1, 3.2, 3.3, 3.8**

- [ ] 4.7 Write property test for demo mode (Property 7)
  - **Property 7: Demo mode equals scaled time**
  - **Validates: Requirements 5.1, 5.2, 5.3, 5.4**

- [ ] 5. Implement stage mapping
  - Create `src/content/shared/stages.ts` with `Stage`, `STAGE_THRESHOLDS` and `stageForSignal`. It must have no imports and no DOM or Chrome use.
  - Add example tests in `tests/content/shared/stages.test.ts` for the boundary values 0, 0.001, 19.999, 20, 39.999, 40, 59.999, 60, 79.999, 80, 100.
  - _Requirements: 7.1, 7.2, 7.4, 7.5_

- [ ] 5.1 Write property test for total stage mapping (Property 9)
  - Create `tests/content/shared/stages.property.test.ts`.
  - **Property 9: Stage mapping is total**
  - **Validates: Requirements 7.1, 7.2, 7.5**

- [ ] 5.2 Write property test for monotonic stage mapping (Property 10)
  - **Property 10: Stage mapping is monotonic**
  - **Validates: Requirements 7.3**

- [ ] 6. Implement focus sessions
  - Create `src/engine/focus.ts` with `FocusSession`, `FocusResult`, `startFocusSession`, `completeFocusSession` and `abandonFocusSession`, as in the design.
  - Add example tests in `tests/engine/focus.test.ts`: complete exactly at 25 minutes from signal 30 gives 70, complete at 24:59 changes nothing, complete from 80 clamps to 100, abandon changes nothing.
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7, 10.5_

- [ ] 6.1 Write property test for abandoned sessions (Property 13)
  - Create `tests/engine/focus.property.test.ts`.
  - **Property 13: Abandoned focus session changes nothing**
  - **Validates: Requirements 6.4, 6.5, 6.6**

- [ ] 6.2 Write property test for the focus bonus (Property 14)
  - **Property 14: Focus bonus applies once, only on completion**
  - **Validates: Requirements 6.1, 6.2, 6.3, 6.5, 6.7**

- [ ] 7. Implement the antenna burst model
  - Create `src/engine/antenna.ts` with `FIRST_BURST_MS`, `MIN_BURST_MS`, `AntennaState`, `AntennaUse`, `newVisit` and `useAntenna`. The functions take no signal.
  - Add example tests in `tests/engine/antenna.test.ts` for the sequence 20000, 10000, 5000, 2500, 1250, 625, 312.5, 156.25, 0, 0 and for reset on `newVisit()`.
  - _Requirements: 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 10.5_

- [ ] 7.1 Write property test for decreasing bursts (Property 11)
  - Create `tests/engine/antenna.property.test.ts`.
  - **Property 11: Antenna bursts strictly decrease**
  - **Validates: Requirements 8.1, 8.2, 8.3**

- [ ] 7.2 Write property test for antenna and signal independence (Property 12)
  - **Property 12: Antenna never touches the signal and resets on a new visit**
  - **Validates: Requirements 8.4, 8.5, 8.6**

- [ ] 8. Assemble the public entry point and check portability
  - Create `src/engine/index.ts` with named re-exports of every public function, type and constant, including `stageForSignal`, `STAGE_THRESHOLDS` and `Stage` from `src/content/shared/stages.ts`.
  - Add `tests/engine/index.test.ts` that imports only from `src/engine/index.ts` in the Node environment and runs one passive step, one stage lookup, one focus completion and one antenna use.
  - Add a test that reads each file in `src/engine/` and fails if it contains `chrome.`, `document`, `window`, `localStorage`, `setTimeout`, `setInterval`, `Date.now`, `performance.now` or the word `any` as a type.
  - Run `npm test` and `npm run lint` and fix any failure.
  - _Requirements: 7.4, 10.1, 10.2, 10.3, 10.4, 10.5, 10.6_

- [ ] 9. Record the work
  - Append an entry to `docs/build-log.md` for each completed task group: what was added, the stage boundary decision, the sanitising choices (NaN signal becomes 100, negative time becomes 0), and any deviation from this spec.
  - _Requirements: 10.5_
