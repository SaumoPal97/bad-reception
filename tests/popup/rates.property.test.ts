import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  createConfig,
  repairState,
  validateConfig,
  type RateOverrides,
} from '../../src/engine';
import {
  RATE_FIELDS,
  RATE_KEYS,
  UNREADABLE_TEXT,
  planRates,
  rateTextsFor,
  resetRates,
  type RateKey,
  type RateTexts,
} from '../../src/popup/rates';
import { PROPERTY_RUNS, storedStateArb } from '../engine/arbitraries';

/** Stored overrides from valid states, so every one passes validateConfig. */
const storedOverridesArb: fc.Arbitrary<RateOverrides> = storedStateArb.map(
  (s) => s.settings.rateOverrides,
);

const noNegZero = (v: number): number => (v === 0 ? 0 : v);

/** `validateConfig(createConfig(o))` for an overrides object, field by field. */
function validOverrides(o: RateOverrides): boolean {
  const partial: { -readonly [K in keyof typeof DEFAULT_CONFIG]?: number } = {};
  for (const key of Object.keys(DEFAULT_CONFIG) as (keyof typeof DEFAULT_CONFIG)[]) {
    const value = o[key];
    if (typeof value === 'number') partial[key] = value;
  }
  return validateConfig(createConfig(partial)).ok;
}

/** Text a person might type: blanks, numbers in and out of range, and junk. */
const textArb: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom('', ' ', '0', '-0', '1.5', '4', '+3', '.5', '5.', '1e2', '100', '101'),
  fc.constantFrom('-1', 'abc', '1e400', 'NaN', 'Infinity', '0x10', '1,5', UNREADABLE_TEXT),
  fc.double({ noNaN: true, noDefaultInfinity: true }).map((v) => String(v)),
  fc.double({ min: 0, max: 120, noNaN: true }).map((v) => String(v)),
  fc.string(),
);

const textsArb: fc.Arbitrary<RateTexts> = fc.record({
  passiveDrainPerMinute: textArb,
  intentionalDrainPerMinute: textArb,
  awayRefillPerMinute: textArb,
  focusBonus: textArb,
});

/** Only empty fields or numbers written by String, so every field is readable. */
const cleanTextArb: fc.Arbitrary<string> = fc.oneof(
  fc.constant(''),
  fc.double({ min: -5, max: 120, noNaN: true }).map((v) => String(noNegZero(v))),
  fc.constantFrom('0', '1.5', '4', '100'),
);

const cleanTextsArb: fc.Arbitrary<RateTexts> = fc.record({
  passiveDrainPerMinute: cleanTextArb,
  intentionalDrainPerMinute: cleanTextArb,
  awayRefillPerMinute: cleanTextArb,
  focusBonus: cleanTextArb,
});

function inRange(key: RateKey, value: number): boolean {
  const spec = RATE_FIELDS.find((f) => f.key === key);
  if (spec === undefined) return false;
  return value >= spec.min && (spec.max === null || value <= spec.max);
}

/** The value a field stands for: its number, or the default when empty. */
function effective(texts: RateTexts, key: RateKey): number {
  const text = texts[key].trim();
  return text === '' ? DEFAULT_CONFIG[key] : Number(text);
}

describe('Feature: popup, Property 16: Rates are sent only when every field is empty or valid and passive drains faster', () => {
  it('sends nothing unless every field is empty or valid and passive > intentional', () => {
    fc.assert(
      fc.property(storedOverridesArb, textsArb, (stored, typed) => {
        const before = structuredClone(stored);
        const plan = planRates(stored, typed);
        expect(stored).toEqual(before);
        expect(plan.fields.map((f) => f.key)).toEqual(RATE_KEYS);
        expect(plan.send === null).toBe(plan.fields.some((f) => f.invalid));
        for (const field of plan.fields) {
          expect(field.invalid).toBe(field.message !== null);
          expect(field.text).toBe(typed[field.key]);
        }
        const send = plan.send;
        if (send === null) return;
        for (const key of RATE_KEYS) {
          const text = typed[key].trim();
          if (text === '') {
            expect(Object.hasOwn(send, key)).toBe(false);
          } else {
            const value = Number(text);
            expect(Number.isFinite(value)).toBe(true);
            expect(inRange(key, value)).toBe(true);
            expect(send[key]).toBe(noNegZero(value));
          }
        }
        expect(effective(typed, 'passiveDrainPerMinute')).toBeGreaterThan(
          effective(typed, 'intentionalDrainPerMinute'),
        );
        expect(validOverrides(send)).toBe(true);
        for (const [field, value] of Object.entries(stored)) {
          if (!(RATE_KEYS as readonly string[]).includes(field)) expect(send[field]).toBe(value);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('sends exactly when readable fields are in range and passive > intentional', () => {
    fc.assert(
      fc.property(storedOverridesArb, cleanTextsArb, (stored, typed) => {
        const allInRange = RATE_KEYS.every(
          (key) => typed[key] === '' || inRange(key, Number(typed[key])),
        );
        const faster =
          effective(typed, 'passiveDrainPerMinute') >
          effective(typed, 'intentionalDrainPerMinute');
        expect(planRates(stored, typed).send !== null).toBe(allInRange && faster);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

describe('Feature: popup, Property 17: Resetting the rates always gives empty overrides', () => {
  it('reset is {} and stays {} through the stored state', () => {
    fc.assert(
      fc.property(storedStateArb, (state) => {
        const reset = resetRates();
        expect(reset).toEqual({});
        const stored = repairState(
          { ...state, settings: { ...state.settings, rateOverrides: reset } },
          state.settledAtMs,
        );
        expect(stored.settings.rateOverrides).toEqual({});
        expect(rateTextsFor(stored.settings.rateOverrides)).toEqual({
          passiveDrainPerMinute: '',
          intentionalDrainPerMinute: '',
          awayRefillPerMinute: '',
          focusBonus: '',
        });
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

/** A valid set of the four Rates fields, refill and bonus sometimes left out. */
const validRatesArb: fc.Arbitrary<RateOverrides> = fc
  .record({
    intentional: fc.double({ min: 0, max: 1000, noNaN: true }).map(noNegZero),
    gap: fc.double({ min: 0.001, max: 1000, noNaN: true }),
    refill: fc.option(fc.double({ min: 0, max: 1000, noNaN: true }).map(noNegZero)),
    bonus: fc.option(fc.double({ min: 0, max: 100, noNaN: true }).map(noNegZero)),
  })
  .map(({ intentional, gap, refill, bonus }) => ({
    passiveDrainPerMinute: intentional + gap,
    intentionalDrainPerMinute: intentional,
    ...(refill === null ? {} : { awayRefillPerMinute: refill }),
    ...(bonus === null ? {} : { focusBonus: bonus }),
  }));

describe('Feature: popup, Property 18: A valid set of rates round-trips through the stored state', () => {
  it('fills, sends, stores and fills again unchanged', () => {
    fc.assert(
      fc.property(storedStateArb, validRatesArb, (state, rates) => {
        const others: { [field: string]: number } = {};
        for (const [field, value] of Object.entries(state.settings.rateOverrides)) {
          if (!(RATE_KEYS as readonly string[]).includes(field)) others[field] = value;
        }
        const overrides: RateOverrides = { ...others, ...rates };
        fc.pre(validOverrides(overrides));

        const texts = rateTextsFor(overrides);
        const plan = planRates(state.settings.rateOverrides, texts);
        expect(plan.send).toEqual(overrides);

        const stored = repairState(
          { ...state, settings: { ...state.settings, rateOverrides: plan.send } },
          state.settledAtMs,
        );
        expect(stored.settings.rateOverrides).toEqual(overrides);
        expect(rateTextsFor(stored.settings.rateOverrides)).toEqual(texts);
        expect(planRates(stored.settings.rateOverrides, texts).send).toEqual(overrides);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
