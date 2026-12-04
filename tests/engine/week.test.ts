import { describe, expect, it } from 'vitest';
import { settle } from '../../src/engine/settle';
import { freshState, repairState, type StoredState } from '../../src/engine/state';
import {
  localDayKey,
  pruneWeek,
  recordFocus,
  recordViewing,
  recordZero,
  repairWeek,
  weekTotals,
  type DayRecord,
} from '../../src/engine/week';

const NOON = new Date(2026, 5, 15, 12, 0, 0, 0).getTime();
const MINUTE = 60_000;

function day(key: string, extra: Partial<DayRecord> = {}): DayRecord {
  return { day: key, passiveSeconds: 0, intentionalSeconds: 0, zeroCount: 0, focusCount: 0, ...extra };
}

function viewing(signal: number, context: 'passive' | 'intentional'): StoredState {
  return {
    ...freshState(NOON),
    signal,
    tabs: { '1': { context, lastReportMs: NOON } },
  };
}

describe('the weekly record in settle', () => {
  it('counts passive and intentional viewing in real seconds', () => {
    const passive = settle(viewing(100, 'passive'), NOON + 10_000).week ?? [];
    expect(passive).toEqual([day('2026-06-15', { passiveSeconds: 10 })]);
    const intentional = settle(viewing(100, 'intentional'), NOON + 10_000).week ?? [];
    expect(intentional).toEqual([day('2026-06-15', { intentionalSeconds: 10 })]);
  });

  it('counts real time in demo mode, and only until the tab goes stale', () => {
    const demo = viewing(100, 'passive');
    const state = { ...demo, settings: { ...demo.settings, demoMode: true } };
    const week = settle(state, NOON + 10 * MINUTE).week ?? [];
    // 25 real seconds at 60x passive drain is 25 scaled minutes at -4 per minute: exactly 100,
    // so the signal reaches zero once, at the end of the stale limit.
    expect(week).toEqual([day('2026-06-15', { passiveSeconds: 25, zeroCount: 1 })]);
  });

  it('records nothing while away', () => {
    const away = settle(freshState(NOON), NOON + 10 * MINUTE);
    expect(away.week).toEqual([]);
  });

  it('counts the signal reaching zero once, and not again while it stays there', () => {
    const state = viewing(0.5, 'passive');
    const first = settle(state, NOON + 20_000);
    expect(first.signal).toBe(0);
    expect(first.week?.[0]?.zeroCount).toBe(1);
    const second = settle(first, NOON + 25_000);
    expect(second.week?.[0]?.zeroCount).toBe(1);
  });

  it('counts a completed focus session once', () => {
    const base = freshState(NOON);
    const state: StoredState = {
      ...base,
      focus: { status: 'running', startedAtMs: NOON, lengthMs: 25 * MINUTE },
    };
    const done = settle(state, NOON + 30 * MINUTE);
    expect(done.focus?.status).toBe('completed');
    expect(done.week?.[0]?.focusCount).toBe(1);
    expect(settle(done, NOON + 40 * MINUTE).week?.[0]?.focusCount).toBe(1);
  });

  it('drops days older than the last seven', () => {
    const state: StoredState = {
      ...freshState(NOON),
      week: [day('2026-06-08'), day('2026-06-09', { zeroCount: 1 }), day('2026-06-15')],
    };
    expect((settle(state, NOON).week ?? []).map((r) => r.day)).toEqual(['2026-06-09', '2026-06-15']);
  });

  it('leaves a state that has no record and nothing to record without one', () => {
    const { week: _week, ...bare } = freshState(NOON);
    void _week;
    expect(settle(bare, NOON + MINUTE).week).toBeUndefined();
  });
});

describe('repairing the weekly record', () => {
  it('gives an empty record for a state without one and keeps the rest', () => {
    const { week: _week, ...bare } = freshState(NOON);
    void _week;
    expect(repairState(bare, NOON)).toEqual(freshState(NOON));
  });

  it('drops bad days and duplicates and keeps date order', () => {
    const repaired = repairWeek([
      day('2026-06-15', { passiveSeconds: 5 }),
      { day: '2026-13-01' },
      { day: '2026-06-14', passiveSeconds: -4, zeroCount: 1.5 },
      day('2026-06-15', { passiveSeconds: 99 }),
      null,
      'x',
    ]);
    expect(repaired).toEqual([day('2026-06-14'), day('2026-06-15', { passiveSeconds: 5 })]);
    expect(repairWeek('nope')).toEqual([]);
  });
});

describe('recording helpers', () => {
  it('adds one to the day of the moment, and splits viewing at midnight', () => {
    expect(recordZero([], NOON)).toEqual([day('2026-06-15', { zeroCount: 1 })]);
    expect(recordFocus([], NOON)).toEqual([day('2026-06-15', { focusCount: 1 })]);
    const midnight = new Date(2026, 5, 16).getTime();
    expect(recordViewing([], 'passive', midnight - 2000, midnight + 3000)).toEqual([
      day('2026-06-15', { passiveSeconds: 2 }),
      day('2026-06-16', { passiveSeconds: 3 }),
    ]);
    expect(recordViewing([], 'away', 0, MINUTE)).toEqual([]);
  });

  it('prunes to the last seven days and totals what is left', () => {
    const week = [
      day('2026-06-01', { passiveSeconds: 900 }),
      day('2026-06-14', { passiveSeconds: 60, intentionalSeconds: 60, zeroCount: 1 }),
      day('2026-06-15', { passiveSeconds: 30, focusCount: 2 }),
    ];
    const kept = pruneWeek(week, NOON);
    expect(kept.map((r) => r.day)).toEqual(['2026-06-14', '2026-06-15']);
    expect(weekTotals(kept)).toEqual({
      passiveSeconds: 90,
      intentionalSeconds: 60,
      zeroCount: 1,
      focusCount: 2,
      busiestDay: '2026-06-14',
    });
    expect(weekTotals([]).busiestDay).toBeNull();
    expect(localDayKey(Number.NaN)).toBe(localDayKey(0));
  });
});
