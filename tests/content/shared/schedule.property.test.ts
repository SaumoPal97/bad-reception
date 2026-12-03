import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  dutyRuns,
  dutySchedule,
  FIGURE_MS,
  figureRuns,
  figureSchedule,
  MIN_RUN_MS,
  ROLL_MS,
  rollRuns,
  rollSchedule,
  type ScheduleRun,
} from '../../../src/content/shared/schedule';
import { PROPERTY_RUNS, finiteTimeArb, seedArb, timeArb } from '../arbitraries';

type ScheduleKind = 'duty' | 'roll' | 'figure';

/** The top of each Schedule's stated parameter range: share 1, 6 rolls and 2 figures a minute. */
const PARAM_MAX: Readonly<Record<ScheduleKind, number>> = { duty: 1, roll: 6, figure: 2 };

/** A Schedule and its arguments as plain data; the functions are built inside each predicate. */
interface ScheduleSpec {
  readonly kind: ScheduleKind;
  readonly seed: number;
  readonly param: number;
  readonly basePeriodMs: number;
}

/** A Schedule's answer at a time, and its runs over a closed range. */
interface BuiltSchedule {
  readonly showingAt: (nowMs: number) => boolean;
  readonly runs: (fromMs: number, toMs: number) => readonly ScheduleRun[];
}

const kindArb: fc.Arbitrary<ScheduleKind> = fc.constantFrom('duty', 'roll', 'figure');

/** A fraction of the parameter range: uniform, plus the ends and values near them. */
const fractionArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 1, noNaN: true }),
  fc.constantFrom(0, 1, 0.5, 0.001, 0.999),
);

/** The Static uses a 2000 ms base period and the Searching_Panel 6000 ms. */
const basePeriodArb: fc.Arbitrary<number> = fc.oneof(
  fc.constantFrom(2000, 6000),
  fc.integer({ min: 1000, max: 10_000 }),
);

/** Any Schedule with a parameter anywhere in its stated range, 0 and the maximum included. */
const scheduleSpecArb: fc.Arbitrary<ScheduleSpec> = fc
  .record({ kind: kindArb, seed: seedArb, fraction: fractionArb, basePeriodMs: basePeriodArb })
  .map(({ kind, seed, fraction, basePeriodMs }): ScheduleSpec => ({
    kind,
    seed,
    param: fraction * PARAM_MAX[kind],
    basePeriodMs,
  }));

/** Any Schedule with its parameter exactly 0 (or -0). */
const zeroSpecArb: fc.Arbitrary<ScheduleSpec> = fc.record({
  kind: kindArb,
  seed: seedArb,
  param: fc.constantFrom(0, -0),
  basePeriodMs: basePeriodArb,
});

/** A range length of up to three minutes, so the run lists stay short. */
const rangeLengthArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 180_000 }),
  fc.double({ min: 0, max: 180_000, noNaN: true }),
);

function buildSchedule(spec: ScheduleSpec): BuiltSchedule {
  const { seed, param, basePeriodMs } = spec;
  switch (spec.kind) {
    case 'duty':
      return {
        showingAt: (t) => dutySchedule(seed, param, t, basePeriodMs),
        runs: (from, to) => dutyRuns(seed, param, basePeriodMs, from, to),
      };
    case 'roll':
      return {
        showingAt: (t) => rollSchedule(seed, param, t) !== null,
        runs: (from, to) => rollRuns(seed, param, from, to),
      };
    case 'figure':
      return {
        showingAt: (t) => figureSchedule(seed, param, t),
        runs: (from, to) => figureRuns(seed, param, from, to),
      };
  }
}

/** The Schedule function's own return value, so determinism covers the roll progress too. */
function rawAnswer(spec: ScheduleSpec, nowMs: number): boolean | number | null {
  switch (spec.kind) {
    case 'duty':
      return dutySchedule(spec.seed, spec.param, nowMs, spec.basePeriodMs);
    case 'roll':
      return rollSchedule(spec.seed, spec.param, nowMs);
    case 'figure':
      return figureSchedule(spec.seed, spec.param, nowMs);
  }
}

/**
 * Checks the runs over a finite range `[fromMs, toMs]` against the Schedule: they cover
 * the range in order, each boundary is a real change, and the Schedule gives each run's
 * state at its start and strictly inside it.
 */
function expectRunsMatch(
  schedule: BuiltSchedule,
  runs: readonly ScheduleRun[],
  fromMs: number,
  toMs: number,
): void {
  expect(runs.length).toBeGreaterThan(0);
  expect(runs.at(0)?.startMs).toBe(Math.max(0, fromMs));
  expect(runs.at(-1)?.endMs).toBe(Math.max(0, toMs));
  runs.forEach((run, i) => {
    expect(run.endMs).toBeGreaterThanOrEqual(run.startMs);
    expect(schedule.showingAt(run.startMs)).toBe(run.showing);
    const mid = run.startMs + (run.endMs - run.startMs) / 2;
    if (mid > run.startMs && mid < run.endMs) {
      expect(schedule.showingAt(mid)).toBe(run.showing);
    }
    const next = runs[i + 1];
    if (next !== undefined) {
      expect(next.startMs).toBe(run.endMs);
      expect(next.showing).not.toBe(run.showing);
    }
  });
}

describe('Property 7: Schedules are deterministic, quiet at zero and slow', () => {
  // Feature: reception-effects, Property 7: Schedules are deterministic, quiet at zero and slow
  // (the same arguments always give the same answer and the same runs)
  // Validates: Requirements 6.1, 6.2, 6.3, 6.4, 3.9
  it('returns the same answer and the same runs for the same arguments', () => {
    fc.assert(
      fc.property(
        scheduleSpecArb,
        fc.array(timeArb, { minLength: 1, maxLength: 8 }),
        finiteTimeArb,
        rangeLengthArb,
        (spec, times, fromMs, lengthMs) => {
          for (const t of times) {
            expect(rawAnswer(spec, t)).toBe(rawAnswer(spec, t));
            expect(rawAnswer({ ...spec }, t)).toBe(rawAnswer(spec, t));
          }
          const schedule = buildSchedule(spec);
          expect(schedule.runs(fromMs, fromMs + lengthMs)).toEqual(
            buildSchedule({ ...spec }).runs(fromMs, fromMs + lengthMs),
          );
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 7: Schedules are deterministic, quiet at zero and slow
  // (a parameter of 0 means not showing at every time, and one hidden run over any range)
  // Validates: Requirements 6.1, 6.2, 6.3, 6.4, 3.9
  it('is never showing when its parameter is 0', () => {
    fc.assert(
      fc.property(
        zeroSpecArb,
        fc.array(timeArb, { minLength: 1, maxLength: 8 }),
        finiteTimeArb,
        rangeLengthArb,
        (spec, times, fromMs, lengthMs) => {
          const schedule = buildSchedule(spec);
          for (const t of times) {
            expect(schedule.showingAt(t)).toBe(false);
          }
          if (spec.kind === 'roll') {
            for (const t of times) expect(rollSchedule(spec.seed, spec.param, t)).toBeNull();
          }
          const toMs = fromMs + lengthMs;
          // Times below 0 count as 0; Math.max also turns a -0 into 0, as the Schedule does.
          const run = { startMs: Math.max(0, fromMs), endMs: Math.max(0, toMs), showing: false };
          expect(schedule.runs(fromMs, toMs)).toEqual([run]);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 7: Schedules are deterministic, quiet at zero and slow
  // (over [t, t + 1000], counted exactly from the run boundaries, at most 3 changes)
  // Validates: Requirements 6.1, 6.2, 6.3, 6.4, 3.9
  it('changes at most 3 times in any closed 1000 ms window', () => {
    fc.assert(
      fc.property(scheduleSpecArb, finiteTimeArb, (spec, t) => {
        const schedule = buildSchedule(spec);
        const runs = schedule.runs(t, t + 1000);
        expectRunsMatch(schedule, runs, t, t + 1000);
        expect(runs.length - 1).toBeLessThanOrEqual(3);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 7: Schedules are deterministic, quiet at zero and slow
  // (every duty run not cut by the range lasts at least 500 ms, and every roll 1400 ms)
  // Validates: Requirements 6.1, 6.2, 6.3, 6.4, 3.9
  it('keeps duty runs at least 500 ms and every roll exactly 1400 ms', () => {
    fc.assert(
      fc.property(scheduleSpecArb, finiteTimeArb, rangeLengthArb, (spec, fromMs, lengthMs) => {
        const schedule = buildSchedule(spec);
        const toMs = fromMs + lengthMs;
        const runs = schedule.runs(fromMs, toMs);
        expectRunsMatch(schedule, runs, fromMs, toMs);
        const inner = runs.slice(1, -1);
        if (spec.kind === 'duty') {
          for (const run of inner) {
            expect(run.endMs - run.startMs).toBeGreaterThanOrEqual(MIN_RUN_MS);
          }
        }
        if (spec.kind === 'roll') {
          for (const run of runs) {
            if (run.showing) expect(run.endMs - run.startMs).toBeLessThanOrEqual(ROLL_MS);
          }
          for (const run of inner) {
            if (!run.showing) continue;
            expect(run.endMs - run.startMs).toBe(ROLL_MS);
            expect(rollSchedule(spec.seed, spec.param, run.startMs)).toBe(0);
          }
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

/** The Static's base period and the Property 9 window length, in milliseconds. */
const STATIC_BASE_PERIOD_MS = 2000;
const SHARE_WINDOW_MS = 60_000;

/**
 * A staticShare in 0..1: uniform (which also yields subnormals and values a hair from 0
 * and 1), plus the ends, the edges of the 2000 ms slot (m = 0.25) and of a slot longer
 * than the window (m = 1/120), and values that snap to constant.
 */
const staticShareArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 1, noNaN: true }),
  fc.constantFrom(
    0,
    1,
    0.5,
    0.25,
    0.75,
    0.25 - 1e-9,
    0.75 + 1e-9,
    1 / 120,
    119 / 120,
    1e-3,
    1 - 1e-3,
    1e-12,
    1 - 1e-12,
    2 ** -40,
    1 - 2 ** -40,
    Number.MIN_VALUE,
    1 - Number.EPSILON / 2,
  ),
);

/** The total showing time of a run list, from its exact boundaries. */
function showingMs(runs: readonly ScheduleRun[]): number {
  return runs.reduce((sum, run) => (run.showing ? sum + (run.endMs - run.startMs) : sum), 0);
}

describe('Property 9: Static covers the share of time the Look asks for', () => {
  // Feature: reception-effects, Property 9: Static covers the share of time the Look asks for
  // (the showing time over [t, t + 60 000), summed from the run boundaries, is within
  // 0.05 × 60 000 ms of share × 60 000)
  // Validates: Requirements 6.6
  //
  // Why the bound holds: each slot shows round(share × P) ms, so whole slots are off by at
  // most 0.5 ms each (31 slots at most); a slot cut by the window's start or end is off by
  // at most share × (1 − share) × P ≤ about 500 ms. When P is longer than the window
  // (min(share, 1 − share) < 1/120), the window holds at most two showing (or hidden)
  // runs of about 500 ms, so the error is at most about 1000 ms. Either way the error is
  // about 0.017 of the window. Times start at 0, because times below 0 count as 0 and
  // would shorten the window.
  it('shows for share × 60 000 ms, within 0.05, over any 60 000 ms window', () => {
    fc.assert(
      fc.property(seedArb, staticShareArb, finiteTimeArb, (seed, share, t) => {
        const toMs = t + SHARE_WINDOW_MS;
        const runs = dutyRuns(seed, share, STATIC_BASE_PERIOD_MS, t, toMs);
        // Math.max turns a -0 into 0, as the Schedule does.
        expect(runs.at(0)?.startMs).toBe(Math.max(0, t));
        expect(runs.at(-1)?.endMs).toBe(toMs);
        const covered = showingMs(runs) / SHARE_WINDOW_MS;
        expect(Math.abs(covered - share)).toBeLessThanOrEqual(0.05);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

/** The least time between the starts of any two figures, and the Property 10 window. */
const FIGURE_GAP_MS = 15_000;

/** A figureRate in 0..2: uniform, plus 0, the maximum 2 (a figure in every slot) and 1. */
const figureRateArb: fc.Arbitrary<number> = fractionArb.map(
  (fraction) => fraction * PARAM_MAX.figure,
);

/** A range length of up to four minutes (at most 9 figure slots), whole or fractional. */
const figureRangeLengthArb: fc.Arbitrary<number> = fc.oneof(
  fc.integer({ min: 0, max: 240_000 }),
  fc.double({ min: 0, max: 240_000, noNaN: true }),
  fc.constantFrom(FIGURE_GAP_MS, 30_000, 60_000),
);

/** The figure Schedule with its arguments, for the shared run checks. */
function figureSpec(seed: number, perMinute: number): ScheduleSpec {
  return { kind: 'figure', seed, param: perMinute, basePeriodMs: STATIC_BASE_PERIOD_MS };
}

describe('Property 10: The figure is brief and rare', () => {
  // Feature: reception-effects, Property 10: The figure is brief and rare
  // (every showing run lasts at most 250 ms, exactly 250 ms unless cut by the range, and
  // the starts of any two showing runs are at least 15 000 ms apart)
  // Validates: Requirements 6.7
  //
  // Why the spacing also holds for a first run cut by the range: figure starts in
  // neighbouring slots are at least 30 000 − 14 749 = 15 251 ms apart, and the cut start
  // lies less than 250 ms after the real start, so the gap is still above 15 000 ms.
  it('shows each figure for at most 250 ms, with starts at least 15 000 ms apart', () => {
    fc.assert(
      fc.property(
        seedArb,
        figureRateArb,
        finiteTimeArb,
        figureRangeLengthArb,
        (seed, perMinute, fromMs, lengthMs) => {
          const spec = figureSpec(seed, perMinute);
          const schedule = buildSchedule(spec);
          const toMs = fromMs + lengthMs;
          const runs = figureRuns(seed, perMinute, fromMs, toMs);
          expectRunsMatch(schedule, runs, fromMs, toMs);
          const showing = runs.filter((run) => run.showing);
          for (const run of showing) {
            expect(run.endMs - run.startMs).toBeLessThanOrEqual(FIGURE_MS);
          }
          for (const run of runs.slice(1, -1)) {
            if (run.showing) expect(run.endMs - run.startMs).toBe(FIGURE_MS);
          }
          showing.forEach((run, i) => {
            const next = showing[i + 1];
            if (next !== undefined) {
              expect(next.startMs - run.startMs).toBeGreaterThanOrEqual(FIGURE_GAP_MS);
            }
          });
          if (perMinute === 0) expect(showing).toEqual([]);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 10: The figure is brief and rare
  // (any closed 15 000 ms window holds at most one showing run)
  // Validates: Requirements 6.7
  it('holds at most one figure in any 15 000 ms window', () => {
    fc.assert(
      fc.property(seedArb, figureRateArb, finiteTimeArb, (seed, perMinute, t) => {
        const schedule = buildSchedule(figureSpec(seed, perMinute));
        const runs = figureRuns(seed, perMinute, t, t + FIGURE_GAP_MS);
        expectRunsMatch(schedule, runs, t, t + FIGURE_GAP_MS);
        expect(runs.filter((run) => run.showing).length).toBeLessThanOrEqual(1);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
