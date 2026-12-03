import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../src/engine/config';
import {
  STATE_VERSION,
  activeConfig,
  freshState,
  repairState,
  type StoredState,
  type TabEntry,
} from '../../src/engine/state';

const NOW = 1_700_000_000_000;

const VALID: StoredState = {
  version: 1,
  signal: 42.5,
  settledAtMs: NOW,
  tabs: Object.fromEntries<TabEntry>([
    ['7', { context: 'passive', lastReportMs: NOW - 5000 }],
    ['12', { context: 'intentional', lastReportMs: NOW }],
  ]),
  focus: { status: 'running', startedAtMs: NOW - 60_000, lengthMs: 1_500_000 },
  settings: {
    demoMode: true,
    calmEffects: false,
    muteEffectsSound: true,
    rateOverrides: { passiveDrainPerMinute: 5 },
  },
};

function withField(field: string, value: unknown): Record<string, unknown> {
  return { ...VALID, [field]: value };
}

function withSettings(field: string, value: unknown): Record<string, unknown> {
  return { ...VALID, settings: { ...VALID.settings, [field]: value } };
}

describe('freshState', () => {
  it('builds the fresh install state', () => {
    expect(freshState(NOW)).toEqual({
      version: 1,
      signal: 100,
      settledAtMs: NOW,
      tabs: {},
      focus: null,
      settings: {
        demoMode: false,
        calmEffects: false,
        muteEffectsSound: false,
        rateOverrides: {},
      },
    });
    expect(STATE_VERSION).toBe(1);
  });

  it('stores a non-finite clock reading as 0', () => {
    expect(freshState(NaN).settledAtMs).toBe(0);
    expect(freshState(Infinity).settledAtMs).toBe(0);
    expect(freshState(-Infinity).settledAtMs).toBe(0);
  });
});

describe('repairState', () => {
  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a string', 'state'],
    ['an array', [1, 2, 3]],
  ])('gives the fresh state for %s', (_label, value) => {
    expect(repairState(value, NOW)).toEqual(freshState(NOW));
  });

  it('uses 100 for a non-number signal and sanitises a number', () => {
    expect(repairState(withField('signal', 'abc'), NOW).signal).toBe(100);
    expect(repairState(withField('signal', 150), NOW).signal).toBe(100);
    expect(repairState(withField('signal', -5), NOW).signal).toBe(0);
  });

  it('uses the clock reading for a NaN settledAtMs', () => {
    expect(repairState(withField('settledAtMs', NaN), NOW + 1000).settledAtMs).toBe(NOW + 1000);
  });

  it('drops tab keys that are not decimal non-negative integers', () => {
    const entry: TabEntry = { context: 'passive', lastReportMs: NOW - 1000 };
    const tabs = Object.fromEntries([
      ['-1', entry],
      ['1.5', entry],
      ['abc', entry],
      ['7', entry],
    ]);
    expect(Object.keys(repairState(withField('tabs', tabs), NOW).tabs)).toEqual(['7']);
  });

  it('drops a Tab_Entry with a bad context and keeps the others', () => {
    const tabs = Object.fromEntries([
      ['3', { context: 'away', lastReportMs: NOW }],
      ['4', { context: 'intentional', lastReportMs: NOW }],
    ]);
    const kept = Object.fromEntries([['4', { context: 'intentional', lastReportMs: NOW }]]);
    expect(repairState(withField('tabs', tabs), NOW).tabs).toEqual(kept);
  });

  it('clamps a future lastReportMs to settledAtMs', () => {
    const tabs = Object.fromEntries([['9', { context: 'passive', lastReportMs: NOW + 60_000 }]]);
    expect(repairState(withField('tabs', tabs), NOW).tabs['9']).toEqual({
      context: 'passive',
      lastReportMs: NOW,
    });
  });

  it('uses null for a focus with lengthMs 0 or an unknown status', () => {
    const zeroLength = { status: 'running', startedAtMs: NOW, lengthMs: 0 };
    const unknownStatus = { status: 'paused', startedAtMs: NOW, lengthMs: 1_500_000 };
    expect(repairState(withField('focus', zeroLength), NOW).focus).toBeNull();
    expect(repairState(withField('focus', unknownStatus), NOW).focus).toBeNull();
  });

  it('uses false for a non-boolean flag', () => {
    const fromString = repairState(withSettings('demoMode', 'yes'), NOW).settings;
    const fromNumber = repairState(withSettings('muteEffectsSound', 1), NOW).settings;
    expect(fromString.demoMode).toBe(false);
    expect(fromNumber.muteEffectsSound).toBe(false);
    expect(fromNumber.demoMode).toBe(true);
  });

  it('empties overrides with an unknown field or passive equal to intentional', () => {
    const extraField = { passiveDrainPerMinute: 5, loudness: 3 };
    const equalRates = { passiveDrainPerMinute: 2, intentionalDrainPerMinute: 2 };
    const fromExtra = repairState(withSettings('rateOverrides', extraField), NOW).settings;
    const fromEqual = repairState(withSettings('rateOverrides', equalRates), NOW).settings;
    expect(fromExtra.rateOverrides).toEqual({});
    expect(fromEqual.rateOverrides).toEqual({});
  });

  it('repairs version 2 with an extra field to version 1 without it', () => {
    const repaired = repairState({ ...VALID, version: 2, extra: true }, NOW);
    expect(repaired).toEqual(VALID);
    expect(Object.keys(repaired)).not.toContain('extra');
  });

  it('keeps a valid state that went through structuredClone or JSON', () => {
    const cloned: unknown = structuredClone(VALID);
    const parsed: unknown = JSON.parse(JSON.stringify(VALID));
    expect(cloned).toEqual(VALID);
    expect(parsed).toEqual(VALID);
    expect(repairState(cloned, NOW + 5000)).toEqual(VALID);
    expect(repairState(parsed, NOW + 5000)).toEqual(VALID);
  });

  it('does not throw for a throwing getter or a revoked proxy', () => {
    const hostile = {
      get signal(): number {
        throw new Error('boom');
      },
      settledAtMs: NOW,
    };
    const { proxy, revoke } = Proxy.revocable({}, {});
    revoke();
    expect(repairState(hostile, NOW)).toEqual(freshState(NOW));
    expect(repairState(proxy, NOW)).toEqual(freshState(NOW));
  });
});

describe('activeConfig', () => {
  it('applies valid overrides and falls back to the defaults otherwise', () => {
    expect(activeConfig(VALID.settings).passiveDrainPerMinute).toBe(5);
    const invalid = { ...VALID.settings, rateOverrides: { passiveDrainPerMinute: 1 } };
    expect(activeConfig(invalid)).toBe(DEFAULT_CONFIG);
  });
});
