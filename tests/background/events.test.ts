import { describe, expect, it } from 'vitest';
import { reduceEvent, type Event } from '../../src/background/events';
import type { FocusSession } from '../../src/engine/focus';
import { settle } from '../../src/engine/settle';
import { freshState, type StoredState } from '../../src/engine/state';
import type { Intent } from '../../src/intent/classify';

const T0 = 1_700_000_000_000;
const MINUTE = 60_000;
const SESSION_MS = 25 * MINUTE;

const running: FocusSession = { status: 'running', startedAtMs: T0, lengthMs: SESSION_MS };

function stateWith(overrides: Partial<StoredState>): StoredState {
  return { ...freshState(T0), ...overrides };
}

function withDemo(state: StoredState, demoMode: boolean): StoredState {
  return { ...state, settings: { ...state.settings, demoMode } };
}

function report(tabId: number, intent: Intent, visible = true): Event {
  return { kind: 'report', tabId, intent, visible };
}

describe('reduceEvent', () => {
  it('records a Viewing report at the Effective_Time', () => {
    const result = reduceEvent(freshState(T0), report(7, 'passive'), T0 + 5000);
    expect(result.state.settledAtMs).toBe(T0 + 5000);
    expect(result.state.tabs).toEqual({ '7': { context: 'passive', lastReportMs: T0 + 5000 } });
    expect(result.response).toEqual({ ok: true, state: result.state });

    // A backward clock reading counts as settledAtMs.
    const backward = reduceEvent(freshState(T0), report(7, 'intentional'), T0 - MINUTE);
    expect(backward.state.tabs).toEqual({ '7': { context: 'intentional', lastReportMs: T0 } });
  });

  it('removes the entry on a hidden or untracked report and keeps the other tabs', () => {
    const state = stateWith({
      tabs: {
        '3': { context: 'passive', lastReportMs: T0 },
        '4': { context: 'intentional', lastReportMs: T0 },
      },
    });
    const hidden = reduceEvent(state, report(3, 'passive', false), T0 + 1000);
    expect(hidden.state.tabs).toEqual({ '4': { context: 'intentional', lastReportMs: T0 } });
    // One second of passive viewing was settled before the entry was removed.
    expect(hidden.state.signal).toBeCloseTo(100 - 4 / 60, 9);

    const untracked = reduceEvent(state, report(4, 'untracked'), T0);
    expect(untracked.state.tabs).toEqual({ '3': { context: 'passive', lastReportMs: T0 } });
  });

  it('start-focus gives 25 minutes with demo off and 25 s with demo on at 60x', () => {
    const off = reduceEvent(freshState(T0), { kind: 'start-focus' }, T0 + 1000);
    expect(off.state.focus).toEqual({
      status: 'running',
      startedAtMs: T0 + 1000,
      lengthMs: 1_500_000,
    });

    const on = reduceEvent(withDemo(freshState(T0), true), { kind: 'start-focus' }, T0);
    expect(on.state.focus).toEqual({ status: 'running', startedAtMs: T0, lengthMs: 25_000 });
  });

  it('ignores a second start-focus while a session is running', () => {
    const first = reduceEvent(freshState(T0), { kind: 'start-focus' }, T0);
    const second = reduceEvent(first.state, { kind: 'start-focus' }, T0 + MINUTE);
    expect(second.state.focus).toEqual(first.state.focus);
  });

  it('cancel-focus abandons the session and keeps the settled signal', () => {
    const state = stateWith({ signal: 50, focus: running });
    const result = reduceEvent(state, { kind: 'cancel-focus' }, T0 + MINUTE);
    expect(result.state.focus).toEqual({ ...running, status: 'abandoned' });
    expect(result.state.signal).toBe(51);
    expect(result.state.signal).toBe(settle(state, T0 + MINUTE).signal);
  });

  it('a Viewing report during a session abandons it and no bonus follows', () => {
    const state = stateWith({ signal: 50, focus: running });
    const viewed = reduceEvent(state, report(7, 'passive'), T0 + MINUTE);
    expect(viewed.state.focus?.status).toBe('abandoned');
    expect(viewed.state.signal).toBe(51);

    // 25 s of passive drain, then away until well past the Session_End, and no bonus.
    const later = reduceEvent(viewed.state, { kind: 'tick' }, T0 + 2_000_000);
    expect(later.state.focus?.status).toBe('abandoned');
    expect(later.state.signal).toBeCloseTo(51 - (4 * 25) / 60 + 1_915_000 / MINUTE, 9);
  });

  it('update-settings with invalid overrides changes nothing but settling', () => {
    const state = stateWith({
      signal: 60,
      tabs: { '2': { context: 'intentional', lastReportMs: T0 } },
      focus: running,
    });
    const event: Event = {
      kind: 'update-settings',
      settings: {
        demoMode: true,
        calmEffects: true,
        rateOverrides: { passiveDrainPerMinute: 1 },
      },
    };
    const result = reduceEvent(state, event, T0 + 5000);
    expect(result.state).toEqual(settle(state, T0 + 5000));
  });

  it('update-settings sets the fields it holds and keeps a running lengthMs', () => {
    const state = stateWith({ focus: running });
    const event: Event = {
      kind: 'update-settings',
      settings: { demoMode: true, rateOverrides: { focusSessionMinutes: 5 } },
    };
    const result = reduceEvent(state, event, T0);
    expect(result.state.settings).toEqual({
      demoMode: true,
      calmEffects: false,
      muteEffectsSound: false,
      phoneWindow: true,
      rateOverrides: { focusSessionMinutes: 5 },
    });
    expect(result.state.focus).toEqual(running);
  });

  it('update-settings sets phoneWindow and keeps the other settings', () => {
    const result = reduceEvent(
      freshState(T0),
      { kind: 'update-settings', settings: { phoneWindow: false } },
      T0,
    );
    expect(result.state.settings).toEqual({ ...freshState(T0).settings, phoneWindow: false });
  });

  it('set-signal is ignored with demo off and applied with demo on', () => {
    const state = stateWith({ signal: 50 });
    const off = reduceEvent(state, { kind: 'set-signal', signal: 10 }, T0);
    expect(off.state).toEqual(settle(state, T0));
    expect(off.state.signal).toBe(50);

    const on = reduceEvent(withDemo(state, true), { kind: 'set-signal', signal: 10 }, T0 + 1000);
    expect(on.state.signal).toBe(10);
  });

  it('tick after the Session_End gives the bonus once; a later focus-end adds none', () => {
    const state = stateWith({ signal: 30, focus: running });
    // 25 min away (+25), the bonus (+40), then 1 min away (+1).
    const tick = reduceEvent(state, { kind: 'tick' }, T0 + SESSION_MS + MINUTE);
    expect(tick.state.focus).toEqual({ ...running, status: 'completed' });
    expect(tick.state.signal).toBe(96);

    // Only one more minute away (+1), and no second bonus.
    const end = reduceEvent(tick.state, { kind: 'focus-end' }, T0 + SESSION_MS + 2 * MINUTE);
    expect(end.state.focus).toEqual({ ...running, status: 'completed' });
    expect(end.state.signal).toBe(97);
  });

  it('get-state only settles', () => {
    const state = stateWith({
      signal: 40,
      tabs: { '1': { context: 'passive', lastReportMs: T0 } },
    });
    const result = reduceEvent(state, { kind: 'get-state' }, T0 + MINUTE);
    expect(result.state).toEqual(settle(state, T0 + MINUTE));
  });
});

describe('reduceEvent focusAbandonedBy', () => {
  it('cancel-focus during a session records cancel', () => {
    const result = reduceEvent(stateWith({ focus: running }), { kind: 'cancel-focus' }, T0 + 1000);
    expect(result.state.focus?.status).toBe('abandoned');
    expect(result.state.focusAbandonedBy).toBe('cancel');
  });

  it('a Viewing report during a session records tracked-site', () => {
    const result = reduceEvent(stateWith({ focus: running }), report(7, 'intentional'), T0 + 1000);
    expect(result.state.focus?.status).toBe('abandoned');
    expect(result.state.focusAbandonedBy).toBe('tracked-site');
  });

  it('a hidden or untracked report leaves the session running and the field null', () => {
    const state = stateWith({ focus: running });
    for (const event of [report(7, 'passive', false), report(7, 'untracked')]) {
      const result = reduceEvent(state, event, T0 + 1000);
      expect(result.state.focus).toEqual(running);
      expect(result.state.focusAbandonedBy).toBeNull();
    }
  });

  it('start-focus after an abandoned session sets the field to null', () => {
    const state = stateWith({
      focus: { ...running, status: 'abandoned' },
      focusAbandonedBy: 'tracked-site',
    });
    const result = reduceEvent(state, { kind: 'start-focus' }, T0 + MINUTE);
    expect(result.state.focus?.status).toBe('running');
    expect(result.state.focusAbandonedBy).toBeNull();
  });

  it('cancel-focus with no running session changes nothing but settling', () => {
    const abandoned = stateWith({
      focus: { ...running, status: 'abandoned' },
      focusAbandonedBy: 'tracked-site',
    });
    for (const state of [freshState(T0), abandoned]) {
      const result = reduceEvent(state, { kind: 'cancel-focus' }, T0 + MINUTE);
      expect(result.state).toEqual(settle(state, T0 + MINUTE));
    }
  });
});
