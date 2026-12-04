import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { freshState, settle, weekTotals, type DayRecord } from '../../src/engine';
import { buildView } from '../../src/popup/view-model';
import { minutesText, weekView, weekdayName } from '../../src/popup/week-text';
import { PROPERTY_RUNS, clockArb, storedStateArb } from '../engine/arbitraries';

function day(key: string, extra: Partial<DayRecord> = {}): DayRecord {
  return { day: key, passiveSeconds: 0, intentionalSeconds: 0, zeroCount: 0, focusCount: 0, ...extra };
}

describe('the weekly report text', () => {
  it('reads an empty or missing record as nothing yet', () => {
    const empty = {
      feeds: 'Time on feeds: 0 minutes',
      videos: 'Time on chosen videos: 0 minutes',
      offAir: 'Times off the air: 0',
      focus: 'Focus sessions completed: 0',
      busiest: 'Busiest day: none yet',
    };
    expect(weekView(undefined)).toEqual(empty);
    expect(weekView([])).toEqual(empty);
  });

  it('shows whole minutes, never rounded up, and the busiest weekday', () => {
    const view = weekView([
      day('2026-06-14', { passiveSeconds: 119, intentionalSeconds: 3600, zeroCount: 1 }),
      day('2026-06-15', { passiveSeconds: 61, focusCount: 2 }),
    ]);
    expect(view.feeds).toBe('Time on feeds: 3 minutes');
    expect(view.videos).toBe('Time on chosen videos: 60 minutes');
    expect(view.offAir).toBe('Times off the air: 1');
    expect(view.focus).toBe('Focus sessions completed: 2');
    expect(view.busiest).toBe('Busiest day: Sunday');
    expect(minutesText(60)).toBe('1 minute');
    expect(minutesText(59.9)).toBe('0 minutes');
    expect(minutesText(Number.NaN)).toBe('0 minutes');
    expect(weekdayName('2026-06-15')).toBe('Monday');
    expect(weekdayName('junk')).toBe('none yet');
  });

  it('is in the loaded view and absent from the not-loaded one', () => {
    expect(buildView(undefined, 0).week).toBeUndefined();
    expect(buildView(freshState(0), 0).week).toEqual(weekView([]));
  });
});

describe('Feature: weekly-report, Property 5: the popup shows the week in whole minutes', () => {
  it('shows floor(total seconds / 60) and the week sums for any state and clock', () => {
    fc.assert(
      fc.property(storedStateArb, clockArb, (state, nowMs) => {
        const projected = settle(state, nowMs);
        const totals = weekTotals(projected.week ?? []);
        const week = buildView(state, nowMs).week;
        expect(week).toEqual(weekView(projected.week));
        const number = (text: string | undefined): number => Number(/(\d+)(?: minutes?)?$/.exec(text ?? '')?.[1]);
        expect(number(week?.feeds)).toBe(Math.floor(totals.passiveSeconds / 60));
        expect(number(week?.videos)).toBe(Math.floor(totals.intentionalSeconds / 60));
        expect(number(week?.offAir)).toBe(totals.zeroCount);
        expect(number(week?.focus)).toBe(totals.focusCount);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
