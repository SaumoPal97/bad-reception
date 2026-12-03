import { describe, expect, it } from 'vitest';
import { freshState, type Settings, type StoredState } from '../../src/engine/state';
import {
  PAGE_IDS,
  PAGE_ORDER,
  SWITCHES,
  pageUpdate,
  sliderValueText,
  tryItHref,
} from '../../src/popup/page';
import { buildView } from '../../src/popup/view-model';

const T = 1_700_000_000_000;

function stateWith(overrides: Partial<StoredState>): StoredState {
  return { ...freshState(T), ...overrides };
}

function settings(overrides: Partial<Settings>): Settings {
  return {
    demoMode: false,
    calmEffects: false,
    muteEffectsSound: false,
    phoneWindow: true,
    rateOverrides: {},
    ...overrides,
  };
}

describe('PAGE_ORDER', () => {
  it('lists the parts top to bottom as Requirement 1.4 orders them', () => {
    expect(PAGE_ORDER).toEqual([
      'br-title',
      'br-meter',
      'br-activity',
      'br-demo-label',
      'br-focus',
      'br-demo-slider-row',
      'br-switches',
      'br-status',
      'br-try-it',
    ]);
  });

  it('holds every part exactly once', () => {
    expect([...PAGE_ORDER].sort()).toEqual(Object.values(PAGE_IDS).sort());
  });
});

describe('SWITCHES', () => {
  it('labels and describes the four settings as Requirement 11 and device-frame 14.3 say', () => {
    expect(SWITCHES.map((s) => [s.key, s.label, s.description])).toEqual([
      ['calmEffects', 'Calm effects', 'Still effects with no motion or flicker.'],
      ['muteEffectsSound', 'Mute effects sound', 'No hiss from the TV.'],
      ['demoMode', 'Demo mode', 'Time runs faster, for demonstrations.'],
      ['phoneWindow', 'Phone window', 'Open Instagram and X in a phone-sized window.'],
    ]);
  });
});

describe('pageUpdate', () => {
  it('shows "Tuning in…" and disables every control before the first read', () => {
    const update = pageUpdate(buildView(undefined, T));
    expect(update.signalText).toEqual({ text: 'Tuning in…', hidden: false });
    expect(update.meter.hidden).toBe(true);
    expect(update.focusControl.disabled).toBe(true);
    expect(update.demoSlider.disabled).toBe(true);
    expect(update.switches.calmEffects.disabled).toBe(true);
    expect(update.switches.muteEffectsSound.disabled).toBe(true);
    expect(update.switches.demoMode.disabled).toBe(true);
    expect(update.switches.phoneWindow.disabled).toBe(true);
  });

  it('hides the Demo_Label, Demo_Slider and Countdown when they are null', () => {
    const model = buildView(freshState(T), T);
    expect(model.demoLabel).toBeNull();
    expect(model.demoSliderValue).toBeNull();
    expect(model.countdown).toBeNull();
    const update = pageUpdate(model);
    expect(update.demoLabel.hidden).toBe(true);
    expect(update.demoSlider.hidden).toBe(true);
    expect(update.demoSlider.value).toBeNull();
    expect(update.countdown.hidden).toBe(true);
    expect(update.outcome).toEqual({ text: 'No focus session yet.', hidden: false });
    expect(update.meter).toEqual({ hidden: false, barCount: 5, displayed: 100 });
    expect(update.focusControl.disabled).toBe(false);
  });

  it('hides the Outcome_Text while a session runs and shows the Countdown', () => {
    const state = stateWith({
      focus: { status: 'running', startedAtMs: T, lengthMs: 1_500_000 },
    });
    const model = buildView(state, T);
    expect(model.outcome).toBeNull();
    const update = pageUpdate(model);
    expect(update.outcome.hidden).toBe(true);
    expect(update.countdown).toEqual({ text: '25:00 left', hidden: false });
    expect(update.focusControl.action).toBe('cancel');
  });

  it('gives the Focus_Control the model focusLabel', () => {
    const model = buildView(freshState(T), T);
    expect(pageUpdate(model).focusControl.text).toBe(model.focusLabel);
    expect(model.focusLabel).toBe('Start 25-minute focus session');
  });

  it('writes the slider value and its aria-valuetext in demo mode', () => {
    const state = stateWith({ signal: 42, settings: settings({ demoMode: true }) });
    const update = pageUpdate(buildView(state, T));
    expect(update.demoLabel.hidden).toBe(false);
    expect(update.demoSlider.hidden).toBe(false);
    expect(update.demoSlider.disabled).toBe(false);
    expect(update.demoSlider.value).toBe('42');
    expect(update.demoSlider.ariaValueText).toBe('Signal 42 of 100');
  });

  it('checks each switch exactly when its setting is on', () => {
    const state = stateWith({ settings: settings({ muteEffectsSound: true }) });
    const { switches } = pageUpdate(buildView(state, T));
    expect(switches.calmEffects.checked).toBe(false);
    expect(switches.muteEffectsSound.checked).toBe(true);
    expect(switches.demoMode.checked).toBe(false);
    expect(switches.phoneWindow.checked).toBe(true);
    const off = stateWith({ settings: settings({ phoneWindow: false }) });
    expect(pageUpdate(buildView(off, T)).switches.phoneWindow.checked).toBe(false);
  });
});

describe('sliderValueText', () => {
  it('is the Signal_Text of the value, clamped and rounded', () => {
    expect(sliderValueText(42)).toBe('Signal 42 of 100');
    expect(sliderValueText(0)).toBe('Signal 0 of 100');
    expect(sliderValueText(150)).toBe('Signal 100 of 100');
    expect(sliderValueText(Number.NaN)).toBe('Signal 0 of 100');
  });
});

describe('tryItHref', () => {
  it('gives no link for an empty or non-https address', () => {
    expect(tryItHref('')).toBeNull();
    expect(tryItHref('http://example.org/')).toBeNull();
    expect(tryItHref('not a url')).toBeNull();
    expect(tryItHref('javascript:alert(1)')).toBeNull();
  });

  it('keeps an https address as given', () => {
    expect(tryItHref('https://example.org/try/')).toBe('https://example.org/try/');
  });
});
