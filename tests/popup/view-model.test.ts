import { describe, expect, it } from 'vitest';
import { freshState, type Settings, type StoredState } from '../../src/engine/state';
import { buildView } from '../../src/popup/view-model';

const T = 1_700_000_000_000;

function stateWith(overrides: Partial<StoredState>): StoredState {
  return { ...freshState(T), ...overrides };
}

function demoSettings(rateOverrides: Settings['rateOverrides'] = {}): Settings {
  return {
    demoMode: true,
    calmEffects: false,
    muteEffectsSound: false,
    phoneWindow: true,
    rateOverrides,
  };
}

describe('buildView before the first read', () => {
  it('is not loaded and locks every control', () => {
    const model = buildView(undefined, T);
    expect(model.loaded).toBe(false);
    expect(model.signalText).toBe('Tuning in…');
    expect(model.controlsDisabled).toBe(true);
    expect(model.focusAction).toBe('start');
    expect(model.countdown).toBeNull();
    expect(model.outcome).toBeNull();
    expect(model.demoLabel).toBeNull();
    expect(model.demoSliderValue).toBeNull();
    expect(model.displayedSignal).toBe(0);
    expect(model.barCount).toBe(0);
  });
});

describe('buildView signal, bars and activity', () => {
  it('shows a fresh state at full signal', () => {
    const model = buildView(freshState(T), T);
    expect(model.loaded).toBe(true);
    expect(model.controlsDisabled).toBe(false);
    expect(model.displayedSignal).toBe(100);
    expect(model.barCount).toBe(5);
    expect(model.signalText).toBe('Signal 100 of 100');
    expect(model.stageName).toBe('Clear');
    expect(model.announceText).toBe('Signal 100 of 100, Clear');
    expect(model.activityText).toBe('Full signal. Nothing is draining.');
    expect(model.outcome).toBe('No focus session yet.');
    expect(model.countdown).toBeNull();
  });

  it('rounds 79.6 down, keeping the number in the same stage as the bars', () => {
    const model = buildView(stateWith({ signal: 79.6 }), T);
    expect(model.signalText).toBe('Signal 79 of 100');
    expect(model.barCount).toBe(4);
    expect(model.stageName).toBe('Weak');
    expect(model.activityText).toBe('Refilling while you are away from tracked sites.');
  });

  it('shows Off-air with no bars at signal 0 on a passive tab', () => {
    const state = stateWith({
      signal: 0,
      tabs: { '1': { context: 'passive', lastReportMs: T } },
    });
    const model = buildView(state, T);
    expect(model.stageName).toBe('Off-air');
    expect(model.barCount).toBe(0);
    expect(model.signalText).toBe('Signal 0 of 100');
    expect(model.activityText).toBe(
      'No signal left: the site is off the air and blocked until signal returns. It refills while you are away from tracked sites.',
    );
  });

  it('never mutates its input', () => {
    const state = stateWith({
      signal: 55,
      tabs: { '3': { context: 'intentional', lastReportMs: T } },
      focus: { status: 'running', startedAtMs: T, lengthMs: 1_500_000 },
    });
    const before = structuredClone(state);
    buildView(state, T + 60_000);
    expect(state).toEqual(before);
  });
});

describe('buildView focus session', () => {
  it('offers a 25-minute session with the stay-away hint by default', () => {
    const model = buildView(freshState(T), T);
    expect(model.focusAction).toBe('start');
    expect(model.focusLabel).toBe('Start 25-minute focus session');
    expect(model.focusHint).toBe(
      'Stay away from tracked sites until the session ends to get signal back.',
    );
  });

  it('offers the shortened session in demo mode', () => {
    const model = buildView(stateWith({ settings: demoSettings() }), T);
    expect(model.focusLabel).toBe('Start 25-second focus session');
    expect(model.focusHint).toBe('Demo mode: a 25-minute session runs in 25 seconds.');
  });

  it('counts down a default demo session from 0:25 and offers cancel', () => {
    const state = stateWith({
      settings: demoSettings(),
      focus: { status: 'running', startedAtMs: T, lengthMs: 25_000 },
    });
    const model = buildView(state, T);
    expect(model.countdown).toBe('0:25 left');
    expect(model.focusAction).toBe('cancel');
    expect(model.focusLabel).toBe('Cancel focus session');
    expect(model.focusHint).toBe('Opening a tracked site before the session ends abandons it.');
    expect(model.outcome).toBeNull();
  });

  it('completes a session whose end has passed at nowMs (Requirement 10.7)', () => {
    const state = stateWith({
      signal: 50,
      focus: { status: 'running', startedAtMs: T, lengthMs: 1_500_000 },
    });
    const model = buildView(state, T + 1_500_000);
    expect(model.focusAction).toBe('start');
    expect(model.countdown).toBeNull();
    expect(model.outcome).toBe(
      'Last session completed and added up to 40 signal (the maximum is 100).',
    );
  });

  it('does not move the countdown when demoMultiplier changes mid-session', () => {
    const focus = { status: 'running', startedAtMs: T, lengthMs: 25_000 } as const;
    const before = buildView(stateWith({ settings: demoSettings(), focus }), T + 5000);
    const after = buildView(
      stateWith({ settings: demoSettings({ demoMultiplier: 10 }), focus }),
      T + 5000,
    );
    expect(before.countdown).toBe('0:20 left');
    expect(after.countdown).toBe(before.countdown);
  });

  it('says why an abandoned session ended', () => {
    const state = stateWith({
      focus: { status: 'abandoned', startedAtMs: T, lengthMs: 1_500_000 },
      focusAbandonedBy: 'tracked-site',
    });
    expect(buildView(state, T).outcome).toBe(
      'Last session abandoned: you opened a tracked site during it. No signal was added.',
    );
  });
});

describe('buildView demo mode and switches', () => {
  it('shows the Demo_Label and a slider at the Displayed_Signal while demo mode is on', () => {
    const model = buildView(stateWith({ signal: 42.7, settings: demoSettings() }), T);
    expect(model.demoLabel).toBe('Demo mode is on: time runs 60 times faster.');
    expect(model.demoSliderValue).toBe(42);
    expect(model.demoSliderValue).toBe(model.displayedSignal);
    expect(model.settings).toEqual({
      calmEffects: false,
      muteEffectsSound: false,
      demoMode: true,
      phoneWindow: true,
    });
  });

  it('shows no Demo_Label or slider while demo mode is off', () => {
    const settings: Settings = {
      demoMode: false,
      calmEffects: true,
      muteEffectsSound: true,
      phoneWindow: false,
      rateOverrides: {},
    };
    const model = buildView(stateWith({ settings }), T);
    expect(model.demoLabel).toBeNull();
    expect(model.demoSliderValue).toBeNull();
    expect(model.settings).toEqual({
      calmEffects: true,
      muteEffectsSound: true,
      demoMode: false,
      phoneWindow: false,
    });
  });

  it('returns finite numbers for a NaN or infinite clock', () => {
    for (const nowMs of [Number.NaN, Infinity, -Infinity]) {
      const model = buildView(stateWith({ signal: 63.2 }), nowMs);
      expect(model.displayedSignal).toBe(63);
      expect(Number.isFinite(model.barCount)).toBe(true);
    }
  });
});
