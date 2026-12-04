import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { repairState, type StoredState, type TabEntry } from '../../src/engine/state';
import { settle, STALE_LIMIT_MS } from '../../src/engine/settle';
import {
  WEEK_DAYS,
  localDayKey,
  pruneWeek,
  recordFocus,
  recordViewing,
  recordZero,
  repairWeek,
  weekTotals,
  type DayRecord,
} from '../../src/engine/week';
import { PROPERTY_RUNS, clockArb, junkValueArb, storedStateArb } from './arbitraries';

/** Local noon of a calendar day, an integer number of milliseconds. */
function noon(year: number, month: number, day: number): number {
  return new Date(year, month, day, 12, 0, 0, 0).getTime();
}

function isWeekValid(week: readonly DayRecord[]): boolean {
  if (week.length > WEEK_DAYS) return false;
  return week.every((record, i) => i === 0 || (week[i - 1]?.day ?? '') < record.day);
}

function withoutWeek(state: StoredState): Omit<StoredState, 'week'> {
  const copy: { [key: string]: unknown } = { ...state };
  delete copy['week'];
  return copy as unknown as Omit<StoredState, 'week'>;
}

describe('Feature: weekly-report, Property 1: totals never go down as time passes', () => {
  it('keeps every surviving day at least as large after a settle', () => {
    fc.assert(
      fc.property(storedStateArb, clockArb, (state, nowMs) => {
        const after = settle(state, nowMs).week ?? [];
        for (const before of state.week ?? []) {
          const same = after.find((record) => record.day === before.day);
          if (same === undefined) continue;
          expect(same.passiveSeconds).toBeGreaterThanOrEqual(before.passiveSeconds);
          expect(same.intentionalSeconds).toBeGreaterThanOrEqual(before.intentionalSeconds);
          expect(same.zeroCount).toBeGreaterThanOrEqual(before.zeroCount);
          expect(same.focusCount).toBeGreaterThanOrEqual(before.focusCount);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

describe('Feature: weekly-report, Property 2: the record never holds more than seven days', () => {
  it('holds at most seven days in date order after settling, repairing and recording', () => {
    fc.assert(
      fc.property(
        storedStateArb,
        clockArb,
        fc.double({ min: 0, max: 1e14, noNaN: true }),
        (state, nowMs, atMs) => {
          expect(isWeekValid(settle(state, nowMs).week ?? [])).toBe(true);
          expect(isWeekValid(recordZero(state.week ?? [], atMs))).toBe(true);
          expect(isWeekValid(recordFocus(state.week ?? [], atMs))).toBe(true);
          expect(isWeekValid(recordViewing(state.week ?? [], 'passive', atMs, atMs + 3e5))).toBe(
            true,
          );
          expect(isWeekValid(pruneWeek(state.week ?? [], nowMs))).toBe(true);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('repairs any junk to a valid record of at most seven days', () => {
    fc.assert(
      fc.property(junkValueArb, clockArb, (junk, nowMs) => {
        expect(isWeekValid(repairState(junk, nowMs).week ?? [])).toBe(true);
      }),
      { numRuns: PROPERTY_RUNS },
    );
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(isWeekValid(repairWeek(value))).toBe(true);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('keeps only the last seven days when pruning', () => {
    fc.assert(
      fc.property(storedStateArb, clockArb, (state, nowMs) => {
        const kept = pruneWeek(state.week ?? [], nowMs);
        for (const record of kept) {
          expect((state.week ?? []).some((r) => r.day === record.day)).toBe(true);
        }
        expect(pruneWeek(kept, nowMs)).toEqual(kept);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

describe('Feature: weekly-report, Property 3: time is counted exactly once', () => {
  const seedArb = fc.record({
    year: fc.integer({ min: 2001, max: 2040 }),
    month: fc.integer({ min: 0, max: 11 }),
    day: fc.integer({ min: 1, max: 28 }),
    tabs: fc.uniqueArray(
      fc.record({
        id: fc.nat({ max: 40 }),
        context: fc.constantFrom<TabEntry['context']>('passive', 'intentional'),
        age: fc.integer({ min: 0, max: 40_000 }),
      }),
      { selector: (tab) => tab.id, maxLength: 6 },
    ),
    elapsed: fc.integer({ min: 0, max: 6 * 3_600_000 }),
    demoMode: fc.boolean(),
    signal: fc.constantFrom(0, 30, 100),
  });

  it('records exactly the real viewing time settled in the day, even in demo mode', () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const from = noon(seed.year, seed.month, seed.day);
        const to = from + seed.elapsed;
        const tabs: { [id: string]: TabEntry } = {};
        for (const tab of seed.tabs) {
          tabs[String(tab.id)] = { context: tab.context, lastReportMs: from - tab.age };
        }
        const start = repairState(
          {
            version: 1,
            signal: seed.signal,
            settledAtMs: from,
            tabs,
            focus: null,
            focusAbandonedBy: null,
            settings: { demoMode: seed.demoMode },
          },
          from,
        );
        const windowEnd = (kind: 'passive' | 'any'): number => {
          const ends = seed.tabs
            .filter((tab) => kind === 'any' || tab.context === 'passive')
            .map((tab) => from - tab.age + STALE_LIMIT_MS);
          return ends.length === 0 ? from : Math.min(to, Math.max(from, ...ends));
        };
        const passiveEnd = windowEnd('passive');
        const anyEnd = windowEnd('any');
        const week = settle(start, to).week ?? [];
        const passive = week.reduce((sum, r) => sum + Math.round(r.passiveSeconds * 1000), 0);
        const intentional = week.reduce(
          (sum, r) => sum + Math.round(r.intentionalSeconds * 1000),
          0,
        );
        expect(passive).toBe(passiveEnd - from);
        expect(passive + intentional).toBe(anyEnd - from);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('adds the same whether an interval is settled whole or in two steps', () => {
    fc.assert(
      fc.property(seedArb, fc.double({ min: 0, max: 1, noNaN: true }), (seed, fraction) => {
        const from = noon(seed.year, seed.month, seed.day);
        const to = from + seed.elapsed;
        const middle = from + Math.round(seed.elapsed * fraction);
        const tabs: { [id: string]: TabEntry } = {};
        for (const tab of seed.tabs) {
          tabs[String(tab.id)] = { context: tab.context, lastReportMs: from - tab.age };
        }
        const start = repairState(
          {
            version: 1,
            signal: seed.signal,
            settledAtMs: from,
            tabs,
            focus: null,
            focusAbandonedBy: null,
            settings: { demoMode: seed.demoMode },
          },
          from,
        );
        const whole = settle(start, to).week;
        const split = settle(settle(start, middle), to).week;
        expect(split).toEqual(whole);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('splits a stretch across local midnight onto the two days, once each', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2001, max: 2040 }),
        fc.integer({ min: 0, max: 11 }),
        fc.integer({ min: 1, max: 27 }),
        fc.integer({ min: 0, max: 600_000 }),
        fc.integer({ min: 0, max: 600_000 }),
        (year, month, day, before, after) => {
          const midnight = new Date(year, month, day + 1).getTime();
          const week = recordViewing([], 'passive', midnight - before, midnight + after);
          const total = week.reduce((sum, r) => sum + Math.round(r.passiveSeconds * 1000), 0);
          expect(total).toBe(before + after);
          expect(week.length).toBe((before > 0 ? 1 : 0) + (after > 0 ? 1 : 0));
          expect(weekTotals(week).intentionalSeconds).toBe(0);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

describe('Feature: weekly-report, Property 4: a state without the record is repaired to an empty one', () => {
  it('adds an empty record and changes no other field', () => {
    fc.assert(
      fc.property(storedStateArb, clockArb, (state, nowMs) => {
        const repaired = repairState(withoutWeek(state), nowMs);
        expect(repaired.week).toEqual([]);
        expect(withoutWeek(repaired)).toEqual(withoutWeek(repairState(state, nowMs)));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('keeps a valid record through repair and a JSON round trip', () => {
    fc.assert(
      fc.property(storedStateArb, clockArb, (state, nowMs) => {
        const repaired = repairState(JSON.parse(JSON.stringify(state)) as unknown, nowMs);
        expect(repaired.week).toEqual(state.week);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

describe('weekly report: one record per day', () => {
  it('names the local day', () => {
    expect(localDayKey(noon(2026, 4, 9))).toBe('2026-05-09');
  });
});
