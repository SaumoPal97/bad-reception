/**
 * The Rates section of the popup's settings (popup Requirement 23): four number fields for
 * the passive drain, the intentional drain, the refill while away and the focus bonus,
 * saved into the stored `rateOverrides` that the engine already honours.
 *
 * Pure and total: no DOM, Chrome API, timer, clock or random source. `planRates` turns the
 * stored overrides and the text typed in each field into what each field shows and the
 * overrides to send, so every rule is tested without a browser.
 */

import {
  DEFAULT_CONFIG,
  createConfig,
  validateConfig,
  type EngineConfig,
  type RateOverrides,
} from '../engine';

/** The four engine fields the Rates section edits, in display order. */
export type RateKey =
  | 'passiveDrainPerMinute'
  | 'intentionalDrainPerMinute'
  | 'awayRefillPerMinute'
  | 'focusBonus';

/** What the user typed in each field. An empty (or blank) field means "use the default". */
export type RateTexts = { readonly [K in RateKey]: string };

/** One field's fixed description. */
export interface RateFieldSpec {
  readonly key: RateKey;
  /** The kebab-case name used in element ids, for example `passive-drain`. */
  readonly slug: string;
  /** The visible label. */
  readonly label: string;
  /** The smallest accepted value. */
  readonly min: number;
  /** The largest accepted value, or null when there is none. */
  readonly max: number | null;
  /** The engine's default, written as the field's placeholder. */
  readonly placeholder: string;
}

/** What one field shows. */
export interface RateFieldState {
  readonly key: RateKey;
  /** The text the field holds. */
  readonly text: string;
  /** True when the text is not empty and cannot be saved. */
  readonly invalid: boolean;
  /** A short plain message saying what to fix, or null when the field is fine. */
  readonly message: string | null;
}

/** What the Rates section shows and sends for one set of typed texts. */
export interface RatesPlan {
  /** One state per field, in `RATE_FIELDS` order. */
  readonly fields: readonly RateFieldState[];
  /**
   * The whole `rateOverrides` to send with `update-settings`, or null when anything is
   * invalid and nothing may be sent.
   */
  readonly send: RateOverrides | null;
}

/** The message for a field whose text is not a number. */
export const NOT_A_NUMBER_MESSAGE = 'Enter a number.';

/** The message for a drain or refill below 0. */
export const AT_LEAST_ZERO_MESSAGE = 'Enter 0 or more.';

/** The message for a focus bonus outside 0 to 100. */
export const BONUS_RANGE_MESSAGE = 'Enter a number from 0 to 100.';

/** The message on the passive field when it does not drain faster than intentional. */
export const PASSIVE_FASTER_MESSAGE = 'Must be more than the intentional drain.';

/**
 * The text a page passes for a number input the browser cannot read (`validity.badInput`),
 * where `value` would be empty. It is never a valid number, so the field is marked.
 */
export const UNREADABLE_TEXT = 'not a number';

const BONUS_MAX = 100;

/**
 * The four Rates fields, in display order.
 *
 * Invariants: frozen; one entry per `RateKey`; every placeholder is `String` of the
 * engine's `DEFAULT_CONFIG` value; the ranges are those `validateConfig` accepts for each
 * field on its own (drains and refill 0 or more, bonus 0 to 100); the passive drain must
 * also be greater than the intentional drain, which `planRates` checks across fields.
 */
export const RATE_FIELDS: readonly RateFieldSpec[] = Object.freeze([
  {
    key: 'passiveDrainPerMinute',
    slug: 'passive-drain',
    label: 'Passive drain per minute',
    min: 0,
    max: null,
    placeholder: String(DEFAULT_CONFIG.passiveDrainPerMinute),
  },
  {
    key: 'intentionalDrainPerMinute',
    slug: 'intentional-drain',
    label: 'Intentional drain per minute',
    min: 0,
    max: null,
    placeholder: String(DEFAULT_CONFIG.intentionalDrainPerMinute),
  },
  {
    key: 'awayRefillPerMinute',
    slug: 'refill-away',
    label: 'Refill while away per minute',
    min: 0,
    max: null,
    placeholder: String(DEFAULT_CONFIG.awayRefillPerMinute),
  },
  {
    key: 'focusBonus',
    slug: 'focus-bonus',
    label: 'Focus bonus',
    min: 0,
    max: BONUS_MAX,
    placeholder: String(DEFAULT_CONFIG.focusBonus),
  },
] satisfies RateFieldSpec[]);

/** The `RateKey`s in display order. */
export const RATE_KEYS: readonly RateKey[] = Object.freeze(RATE_FIELDS.map((f) => f.key));

const RATE_KEY_SET: ReadonlySet<string> = new Set<string>(RATE_KEYS);

/** A decimal number as a person or a number input writes it, with an optional exponent. */
const NUMBER_TEXT = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

/** A parsed field: empty, a finite number, or text that is not a number. */
type Parsed =
  | { readonly kind: 'empty' }
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'bad' };

/** Parses one field's text. Never throws; -0 becomes 0. */
function parseRate(text: string): Parsed {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (trimmed === '') return { kind: 'empty' };
  if (!NUMBER_TEXT.test(trimmed)) return { kind: 'bad' };
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return { kind: 'bad' };
  return { kind: 'number', value: value === 0 ? 0 : value };
}

/** The message for one field taken on its own, or null when it is empty or in range. */
function ownMessage(spec: RateFieldSpec, parsed: Parsed): string | null {
  if (parsed.kind === 'empty') return null;
  if (parsed.kind === 'bad') return NOT_A_NUMBER_MESSAGE;
  if (parsed.value < spec.min) {
    return spec.max === null ? AT_LEAST_ZERO_MESSAGE : BONUS_RANGE_MESSAGE;
  }
  if (spec.max !== null && parsed.value > spec.max) return BONUS_RANGE_MESSAGE;
  return null;
}

/**
 * The text each field starts with for some stored overrides.
 *
 * Invariants: pure and never throws; a field whose key holds a finite number in `stored`
 * gets `String` of it, which `Number` reads back to the same value; every other field gets
 * the empty string (use the default). Fields not edited here are ignored.
 */
export function rateTextsFor(stored: RateOverrides): RateTexts {
  const text = (key: RateKey): string => {
    const value: unknown = Object.hasOwn(stored, key) ? stored[key] : undefined;
    return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
  };
  return {
    passiveDrainPerMinute: text('passiveDrainPerMinute'),
    intentionalDrainPerMinute: text('intentionalDrainPerMinute'),
    awayRefillPerMinute: text('awayRefillPerMinute'),
    focusBonus: text('focusBonus'),
  };
}

/**
 * What the Rates section shows and sends for the stored overrides and the typed texts.
 *
 * Invariants:
 * - pure and never throws; reads only its arguments and changes neither;
 * - a field is fine when its text is empty or blank (use the default), or is a decimal
 *   number in its range; otherwise it is `invalid` with a short message;
 * - the passive drain must be greater than the intentional drain, each taken as its typed
 *   value or, when empty, the engine default; when both fields are fine on their own but
 *   this fails, the passive field is `invalid` with `PASSIVE_FASTER_MESSAGE`;
 * - `send` is null whenever any field is invalid; otherwise it is the stored overrides
 *   without the four Rates fields, plus each non-empty field's number, and
 *   `validateConfig(createConfig(send))` passes (if it does not, `send` is null);
 * - a valid set therefore round-trips: `planRates(s, rateTextsFor(o)).send` equals `o`
 *   whenever `o` holds valid Rates fields and `s` holds the same other fields as `o`.
 */
export function planRates(stored: RateOverrides, typed: RateTexts): RatesPlan {
  const parsed = new Map<RateKey, Parsed>();
  const messages = new Map<RateKey, string | null>();
  for (const spec of RATE_FIELDS) {
    const p = parseRate(typed[spec.key]);
    parsed.set(spec.key, p);
    messages.set(spec.key, ownMessage(spec, p));
  }

  const effective = (key: RateKey): number => {
    const p = parsed.get(key);
    return p !== undefined && p.kind === 'number' ? p.value : DEFAULT_CONFIG[key];
  };
  const passiveKey: RateKey = 'passiveDrainPerMinute';
  const intentionalKey: RateKey = 'intentionalDrainPerMinute';
  if (
    messages.get(passiveKey) === null &&
    messages.get(intentionalKey) === null &&
    !(effective(passiveKey) > effective(intentionalKey))
  ) {
    messages.set(passiveKey, PASSIVE_FASTER_MESSAGE);
  }

  const fields: RateFieldState[] = RATE_FIELDS.map((spec) => {
    const message = messages.get(spec.key) ?? null;
    return { key: spec.key, text: typed[spec.key], invalid: message !== null, message };
  });

  let send: RateOverrides | null = null;
  if (fields.every((f) => !f.invalid)) {
    const next: { [field: string]: number } = {};
    for (const [field, value] of Object.entries(stored)) {
      if (!RATE_KEY_SET.has(field)) next[field] = value;
    }
    for (const key of RATE_KEYS) {
      const p = parsed.get(key);
      if (p !== undefined && p.kind === 'number') next[key] = p.value;
    }
    send = validateConfig(createConfig(toPartialConfig(next))).ok ? next : null;
  }
  return { fields, send };
}

const CONFIG_KEYS = Object.keys(DEFAULT_CONFIG) as readonly (keyof EngineConfig)[];

/** The known engine fields of an overrides object, typed for `createConfig`. */
function toPartialConfig(overrides: RateOverrides): Partial<EngineConfig> {
  const partial: { -readonly [K in keyof EngineConfig]?: number } = {};
  for (const key of CONFIG_KEYS) {
    const value = Object.hasOwn(overrides, key) ? overrides[key] : undefined;
    if (typeof value === 'number') partial[key] = value;
  }
  return partial;
}

/**
 * The overrides "Reset to defaults" sends: always the empty object, which the
 * Event_Reducer stores as "no overrides".
 *
 * Invariants: pure; a new empty object on every call.
 */
export function resetRates(): RateOverrides {
  return {};
}
