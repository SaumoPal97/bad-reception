export interface EngineConfig {
  /** Signal points lost per minute of passive viewing. Must exceed the intentional rate. */
  readonly passiveDrainPerMinute: number;
  /** Signal points lost per minute of intentional viewing. At least 0. */
  readonly intentionalDrainPerMinute: number;
  /** Signal points gained per minute away from tracked sites. At least 0. */
  readonly awayRefillPerMinute: number;
  /** Signal points granted by a completed focus session, 0..100. */
  readonly focusBonus: number;
  /** Focus session length in minutes. Greater than 0. */
  readonly focusSessionMinutes: number;
  /** Demo-mode time multiplier, 1..10000. */
  readonly demoMultiplier: number;
}

export type ConfigValidation =
  | { readonly ok: true; readonly config: EngineConfig }
  | { readonly ok: false; readonly errors: readonly string[] };

/** The product defaults. Frozen. */
export const DEFAULT_CONFIG: EngineConfig = Object.freeze({
  passiveDrainPerMinute: 4.0,
  intentionalDrainPerMinute: 1.5,
  awayRefillPerMinute: 1.0,
  focusBonus: 40,
  focusSessionMinutes: 25,
  demoMultiplier: 60,
});

const CONFIG_KEYS: readonly (keyof EngineConfig)[] = [
  'passiveDrainPerMinute',
  'intentionalDrainPerMinute',
  'awayRefillPerMinute',
  'focusBonus',
  'focusSessionMinutes',
  'demoMultiplier',
];

/**
 * Builds a configuration from the defaults plus a partial override.
 *
 * Invariants: never throws; never changes DEFAULT_CONFIG or the overrides
 * object; returns a new frozen object; override fields that are undefined
 * keep the default; it merges only and does not validate, so call
 * validateConfig on the result.
 */
export function createConfig(overrides: Partial<EngineConfig> = {}): EngineConfig {
  const merged: { -readonly [K in keyof EngineConfig]: EngineConfig[K] } = { ...DEFAULT_CONFIG };
  for (const key of CONFIG_KEYS) {
    const value = overrides[key];
    if (value !== undefined) {
      merged[key] = value;
    }
  }
  return Object.freeze(merged);
}

/**
 * Checks a configuration against every rule.
 *
 * Invariants: never throws; returns ok: true with the same candidate object
 * if and only if every field is finite and in range and the passive drain is
 * strictly greater than the intentional drain; otherwise returns ok: false
 * with a non-empty list holding every violated rule (one error per
 * non-finite field).
 */
export function validateConfig(candidate: EngineConfig): ConfigValidation {
  const errors: string[] = [];

  for (const key of CONFIG_KEYS) {
    if (!Number.isFinite(candidate[key])) {
      errors.push(`${key} must be a finite number`);
    }
  }

  const passive = candidate.passiveDrainPerMinute;
  const intentional = candidate.intentionalDrainPerMinute;
  const refill = candidate.awayRefillPerMinute;
  const bonus = candidate.focusBonus;
  const minutes = candidate.focusSessionMinutes;
  const multiplier = candidate.demoMultiplier;

  if (Number.isFinite(passive) && Number.isFinite(intentional) && !(passive > intentional)) {
    errors.push('passiveDrainPerMinute must be greater than intentionalDrainPerMinute');
  }
  if (Number.isFinite(intentional) && intentional < 0) {
    errors.push('intentionalDrainPerMinute must be at least 0');
  }
  if (Number.isFinite(refill) && refill < 0) {
    errors.push('awayRefillPerMinute must be at least 0');
  }
  if (Number.isFinite(bonus) && (bonus < 0 || bonus > 100)) {
    errors.push('focusBonus must be between 0 and 100');
  }
  if (Number.isFinite(minutes) && !(minutes > 0)) {
    errors.push('focusSessionMinutes must be greater than 0');
  }
  if (Number.isFinite(multiplier) && (multiplier < 1 || multiplier > 10000)) {
    errors.push('demoMultiplier must be between 1 and 10000');
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, config: candidate };
}
