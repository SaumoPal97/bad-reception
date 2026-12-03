import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  createConfig,
  validateConfig,
  type EngineConfig,
} from '../../src/engine/config';

function errorsFor(overrides: Partial<EngineConfig>): readonly string[] {
  const result = validateConfig(createConfig(overrides));
  if (result.ok) {
    throw new Error('expected the configuration to be invalid');
  }
  return result.errors;
}

describe('DEFAULT_CONFIG', () => {
  it('has the product defaults', () => {
    expect(DEFAULT_CONFIG).toEqual({
      passiveDrainPerMinute: 4.0,
      intentionalDrainPerMinute: 1.5,
      awayRefillPerMinute: 1.0,
      focusBonus: 40,
      focusSessionMinutes: 25,
      demoMultiplier: 60,
    });
  });

  it('is frozen', () => {
    expect(Object.isFrozen(DEFAULT_CONFIG)).toBe(true);
  });

  it('passes validation', () => {
    expect(validateConfig(DEFAULT_CONFIG)).toEqual({ ok: true, config: DEFAULT_CONFIG });
  });
});

describe('createConfig', () => {
  it('returns the defaults without overrides', () => {
    expect(createConfig()).toEqual(DEFAULT_CONFIG);
  });

  it('applies overrides without changing the defaults', () => {
    const config = createConfig({ passiveDrainPerMinute: 6 });
    expect(config.passiveDrainPerMinute).toBe(6);
    expect(config.intentionalDrainPerMinute).toBe(1.5);
    expect(DEFAULT_CONFIG.passiveDrainPerMinute).toBe(4.0);
  });

  it('ignores undefined override fields', () => {
    expect(createConfig({ focusBonus: undefined })).toEqual(DEFAULT_CONFIG);
  });
});

describe('validateConfig', () => {
  it('rejects passive equal to intentional', () => {
    expect(errorsFor({ passiveDrainPerMinute: 1.5 })).toHaveLength(1);
  });

  it('rejects passive below intentional', () => {
    expect(errorsFor({ passiveDrainPerMinute: 1 })).toHaveLength(1);
  });

  it('rejects non-finite values, one error per field', () => {
    expect(errorsFor({ awayRefillPerMinute: NaN })).toHaveLength(1);
    expect(errorsFor({ focusBonus: Infinity })).toHaveLength(1);
    expect(errorsFor({ demoMultiplier: -Infinity })).toHaveLength(1);
    expect(errorsFor({ passiveDrainPerMinute: NaN })).toHaveLength(1);
  });

  it('rejects negative intentional drain and negative refill', () => {
    expect(errorsFor({ intentionalDrainPerMinute: -0.1 }).length).toBeGreaterThan(0);
    expect(errorsFor({ awayRefillPerMinute: -0.1 })).toHaveLength(1);
  });

  it('rejects a focus bonus outside 0..100', () => {
    expect(errorsFor({ focusBonus: -1 })).toHaveLength(1);
    expect(errorsFor({ focusBonus: 100.5 })).toHaveLength(1);
  });

  it('rejects a focus length of 0 or less', () => {
    expect(errorsFor({ focusSessionMinutes: 0 })).toHaveLength(1);
    expect(errorsFor({ focusSessionMinutes: -5 })).toHaveLength(1);
  });

  it('rejects a multiplier outside 1..10000', () => {
    expect(errorsFor({ demoMultiplier: 0.5 })).toHaveLength(1);
    expect(errorsFor({ demoMultiplier: 10001 })).toHaveLength(1);
  });

  it('accepts the range boundaries', () => {
    const edge = createConfig({
      intentionalDrainPerMinute: 0,
      awayRefillPerMinute: 0,
      focusBonus: 100,
      demoMultiplier: 10000,
    });
    expect(validateConfig(edge).ok).toBe(true);
    expect(validateConfig(createConfig({ focusBonus: 0, demoMultiplier: 1 })).ok).toBe(true);
  });

  it('reports every violated rule', () => {
    const errors = errorsFor({
      passiveDrainPerMinute: -3,
      intentionalDrainPerMinute: -2,
      awayRefillPerMinute: -1,
      focusBonus: 500,
      focusSessionMinutes: 0,
      demoMultiplier: 0,
    });
    expect(errors).toHaveLength(6);
  });
});
