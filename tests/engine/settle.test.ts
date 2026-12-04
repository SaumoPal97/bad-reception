import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../src/engine/config';
import {
  HEARTBEAT_MS,
  STALE_LIMIT_MS,
  combinedContextAt,
  effectiveTime,
  settle,
} from '../../src/engine/settle';
import type { Settings, StoredState, TabEntry } from '../../src/engine/state';
import { localDayKey } from '../../src/engine/week';
import { WEEK_MS } from './arbitraries';

const T0 = 1_700_000_000_000;
const MINUTE_MS = 60_000;

const SETTINGS: Settings = {
  demoMode: false,
  calmEffects: false,
  muteEffectsSound: false,
  phoneWindow: true,
  rateOverrides: {},
};

function makeState(fields: Partial<StoredState> = {}): StoredState {
  return {
    version: 1,
    signal: 50,
    settledAtMs: T0,
    tabs: {},
    focus: null,
    focusAbandonedBy: null,
    settings: SETTINGS,
    ...fields,
  };
}

function tab(context: TabEntry['context'], lastReportMs: number): TabEntry {
  return { context, lastReportMs };
}

describe('constants', () => {
  it('uses a 25 s stale limit and a 10 s heartbeat', () => {
    expect(STALE_LIMIT_MS).toBe(25_000);
    expect(HEARTBEAT_MS).toBe(10_000);
  });
});

describe('effectiveTime', () => {
  it('is the later of the reading and settledAtMs, or settledAtMs when not finite', () => {
    const state = makeState();
    expect(effectiveTime(state, T0 + 5)).toBe(T0 + 5);
    expect(effectiveTime(state, T0 - 5)).toBe(T0);
    expect(effectiveTime(state, NaN)).toBe(T0);
    expect(effectiveTime(state, Infinity)).toBe(T0);
    expect(effectiveTime(state, -Infinity)).toBe(T0);
  });
});

describe('combinedContextAt', () => {
  it('prefers passive, then intentional, then away, counting only live entries', () => {
    const intentional = tab('intentional', T0);
    const passive = tab('passive', T0);
    const stalePassive = tab('passive', T0 - 25_000);
    expect(combinedContextAt({}, T0)).toBe('away');
    expect(combinedContextAt({ '1': intentional }, T0)).toBe('intentional');
    expect(combinedContextAt({ '1': intentional, '2': passive }, T0)).toBe('passive');
    expect(combinedContextAt({ '1': intentional, '2': stalePassive }, T0)).toBe('intentional');
  });
});

describe('settle', () => {
  it('drains for exactly 25 s over a one-week gap and refills for the rest', () => {
    const state = makeState({
      tabs: { '1': tab('passive', T0) },
      settings: { ...SETTINGS, rateOverrides: { awayRefillPerMinute: 0.001 } },
    });
    const result = settle(state, T0 + WEEK_MS);

    const drain = DEFAULT_CONFIG.passiveDrainPerMinute * (25_000 / MINUTE_MS);
    const refill = 0.001 * ((WEEK_MS - 25_000) / MINUTE_MS);
    expect(result.signal).toBeCloseTo(50 - drain + refill, 9);
    expect(result.settledAtMs).toBe(T0 + WEEK_MS);
    expect(result.tabs).toEqual({});

    // With the default refill the rest of the week restores the full signal.
    const defaults = makeState({ tabs: { '1': tab('passive', T0) } });
    expect(settle(defaults, T0 + WEEK_MS).signal).toBe(100);
  });

  it('drains at the passive rate when passive and intentional tabs both view', () => {
    const both = makeState({
      tabs: { '1': tab('passive', T0), '2': tab('intentional', T0) },
    });
    const reversed = makeState({
      tabs: { '2': tab('intentional', T0), '1': tab('passive', T0) },
    });
    const passiveOnly = makeState({ tabs: { '1': tab('passive', T0) } });
    const intentionalOnly = makeState({ tabs: { '2': tab('intentional', T0) } });
    const now = T0 + 10_000;

    const result = settle(both, now);
    expect(result.signal).toBeCloseTo(50 - 4 * (10_000 / MINUTE_MS), 9);
    expect(result.signal).toBe(settle(passiveOnly, now).signal);
    expect(result.signal).toBe(settle(reversed, now).signal);
    expect(result.signal).toBeLessThan(settle(intentionalOnly, now).signal);
  });

  it('changes nothing but pruning for a NaN, infinite or backward clock', () => {
    const live = tab('passive', T0);
    const state = makeState({
      tabs: { '1': live, '2': tab('intentional', T0 - 25_000) },
      focus: { status: 'running', startedAtMs: T0 - 1000, lengthMs: 1_500_000 },
    });
    const expected = { ...state, tabs: { '1': live } };

    for (const nowMs of [NaN, Infinity, -Infinity, T0 - 1000, T0 - WEEK_MS]) {
      expect(settle(state, nowMs)).toEqual(expected);
    }
  });

  it('applies viewing before a Session_End, then the bonus, then away time', () => {
    const state = makeState({
      signal: 0.5,
      // The tab's stale limit ends at the same moment as the session.
      tabs: { '1': tab('passive', T0 - 15_000) },
      focus: { status: 'running', startedAtMs: T0 - 1_490_000, lengthMs: 1_500_000 },
    });

    // 10 s passive drains 0.5 to 0, the bonus gives 40, then 60 s away adds 1.
    const result = settle(state, T0 + 70_000);
    expect(result.signal).toBeCloseTo(41, 9);
    expect(result.focus).toEqual({
      status: 'completed',
      startedAtMs: T0 - 1_490_000,
      lengthMs: 1_500_000,
    });
    expect(result.tabs).toEqual({});

    const atEnd = settle(state, T0 + 10_000);
    expect(atEnd.signal).toBe(40);
    expect(atEnd.focus?.status).toBe('completed');
  });

  it('completes a session that ended before settledAtMs at settledAtMs', () => {
    const live = tab('passive', T0);
    const focus = { status: 'running', startedAtMs: T0 - 1_560_000, lengthMs: 1_500_000 } as const;
    const state = makeState({ signal: 70, tabs: { '1': live }, focus });

    // The bonus lifts 70 to 100 first, then 25 s of passive viewing drains it.
    const result = settle(state, T0 + 25_000);
    expect(result.signal).toBeCloseTo(100 - 4 * (25_000 / MINUTE_MS), 9);
    expect(result.focus).toEqual({ ...focus, status: 'completed' });

    const now = settle(state, T0);
    // Completing at settledAtMs counts one focus session on that local day.
    const week = [
      {
        day: localDayKey(T0),
        passiveSeconds: 0,
        intentionalSeconds: 0,
        zeroCount: 0,
        focusCount: 1,
      },
    ];
    expect(now).toEqual({
      ...state,
      signal: 100,
      focus: { ...focus, status: 'completed' },
      week,
    });
  });

  it('keeps the 25 s stale limit in real time when demo mode is on', () => {
    const state = makeState({
      signal: 100,
      tabs: { '1': tab('intentional', T0) },
      settings: { ...SETTINGS, demoMode: true },
    });

    // At 60x, 25 s of intentional viewing is 25 minutes and the 35 s away is 35 minutes.
    const result = settle(state, T0 + 60_000);
    expect(result.signal).toBeCloseTo(100 - 1.5 * 25 + 1 * 35, 9);
    expect(result.tabs).toEqual({});
  });

  it('prunes tabs whose stale limit ended by the settled time and keeps live ones', () => {
    const live = tab('passive', T0);
    const state = makeState({
      tabs: {
        '3': tab('intentional', T0 - 20_000),
        '4': tab('passive', T0 - 15_000),
        '5': live,
      },
    });

    const result = settle(state, T0 + 10_000);
    expect(result.tabs).toEqual({ '5': live });
    expect(result.tabs['5']).toBe(live);
    expect(result.settings).toBe(state.settings);
    expect(state.tabs['3']).toBeDefined();
  });
});
