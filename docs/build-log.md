# Build log

## 2026-12-03

- Spec and task: none. Project setup session, no application code written.
- Built: Kiro configuration only. Five hooks in `.kiro/hooks/` (lint-on-save, test-after-task, build-log, manifest-guard, no-network-guard) with two helper scripts in `.kiro/hooks/scripts/`. Two custom agents in `.kiro/agents/` (effects-artist, reviewer). The Playwright MCP config in `.kiro/settings/mcp.json` is not created yet: the write was denied by a permission rule.
- Counterexamples and bugs: None. Nothing was executed in this session, so the hooks, agents and MCP config are untested.
- Kiro features used: steering files (read first), hooks, custom agents, MCP.

### Review of the setup session (same day)

- The two task hooks used the trigger name `PostTaskExecution`, which Kiro had inferred. The hook schema reference names it `PostTaskExec`; corrected by hand in `build-log.json` and `test-after-task.json`.
- `.kiro/settings/mcp.json` added by hand with the Playwright server config Kiro proposed, since Kiro's own write to that path was denied.
- `no-network-guard.mjs` was run against five sample events (clean write, `fetch(` in `src/`, a write outside `src/`, an edit removing `eval(`, and unparseable input). It blocked only the `fetch(` write, as intended.
- The setup session was run through Kiro CLI in headless mode with file read and write tools only.

## 2026-12-03

- Spec and tasks: `signal-engine`, tasks 1 to 9.
- Built:
  - Tooling: `package.json`, `tsconfig.json`, `vitest.config.ts`, ESLint flat config, Prettier config.
  - `src/engine/`: `sanitise.ts`, `config.ts`, `signal.ts`, `focus.ts`, `antenna.ts` and `index.ts`, which re-exports the stage mapping.
  - `src/content/shared/stages.ts`: stage thresholds and `stageForSignal`.
  - Tests: example tests per module, shared arbitraries in `tests/engine/arbitraries.ts`, and property tests for all 15 design properties (200 runs each).
    - Signal: Properties 1 to 7.
    - Config: Property 8.
    - Stages: Properties 9 and 10.
    - Antenna: Properties 11 and 12.
    - Focus: Properties 13 and 14.
    - Sanitisers: Property 15.
  - Final run: `npm test` passes 84 tests in 14 files. `npm run lint` (ESLint and `tsc --noEmit`) exits clean.
- Counterexamples and bugs:
  - Property 6 failed on the first run. fast-check reported seed 1256879797, shrunk 34 times, to: signal 0, context `away`, config with `awayRefillPerMinute` 5e-324 (a subnormal), and a generated fraction of 1.48e-22. The test derived the elapsed time as `fraction * room / rate`, which overflowed to Infinity. The engine capped the time at 365 days and returned about 2.6e-318, which is correct. The test's expected value was `rate * Infinity`, which is Infinity.
  - Cause: a test bug, plus a loose spec. The property did not say that the elapsed time must stay within the 365-day cap, where the step is linear. A subnormal rate is a valid config, and the absolute tolerance of 1e-9 is sound near zero.
  - Changes: the test now caps the generated minutes at the 365-day limit. Property 6 in `design.md` and Requirements 3.1 to 3.3 in `requirements.md` now state that the rate applies after the cap. The engine code did not change.
- Lint findings:
  - `.kiro/hooks/scripts/*.mjs` failed `no-undef` on `process`. Fixed by declaring `process` as a read-only global for that path.
  - The allowance for `content/shared/stages` in `no-restricted-imports` never worked: a negated glob cannot re-include a file inside a directory an earlier glob excluded. It was replaced by a regex pattern, `(^|/)content/(?!shared/stages$)`.
  - The regex first failed ESLint's config schema because `patterns` cannot mix strings and objects. The other three globs were moved into a `group` object. The operator confirmed that a probe import of `../content/tv/effect` is rejected and `../content/shared/stages` is accepted.
- Design decisions and deviations:
  - Stage boundary values belong to the better stage (80 is stage 0, 60 is stage 1). Stage 4 is above 0 and below 20, and stage 5 is exactly 0.
  - A NaN signal becomes 100. Negative or NaN elapsed time becomes 0.
  - Focus session length is not scaled by the demo multiplier.
  - `DEFAULT_CONFIG` and the result of `createConfig` are frozen. `createConfig` ignores override fields that are undefined.
  - Added dev dependencies `@eslint/js` and `@types/node`, which the spec did not list.
  - Property 8 is covered by two tests, and Property 7 by two tests.
  - The strict half of Property 4 is asserted only when the rate gap is at least 1e-6 after scaling and the passive result is not clamped.
- How it was run: Kiro CLI in headless mode with file read and write tools only. The agent could not run commands. The operator ran `npm install`, `npm test` and `npm run lint` and reported the results back in the session.
- Kiro features used: specs (requirements, design, tasks), steering files, workspace rules, property-based testing from the spec's correctness properties.
