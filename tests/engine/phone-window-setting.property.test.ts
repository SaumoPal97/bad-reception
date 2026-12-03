import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { freshState, repairState, type StoredState } from '../../src/engine/state';
import { PROPERTY_RUNS, clockArb, storedStateArb } from './arbitraries';

const runs = { numRuns: PROPERTY_RUNS };

/** Values that are not booleans, as an older or corrupted store could hold. */
const notBooleanArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.constantFrom<unknown>(undefined, null, 0, 1, '', 'true', 'false', [], {}, Number.NaN),
  fc.anything().filter((value) => typeof value !== 'boolean'),
);

/** The settings without `phoneWindow`, as a state written before the setting existed. */
function withoutPhoneWindow(state: StoredState): Record<string, unknown> {
  const settings = Object.fromEntries(
    Object.entries(state.settings).filter(([key]) => key !== 'phoneWindow'),
  );
  return { ...state, settings };
}

describe('Feature: device-frame, Property 12: A state without the Phone_Window_Setting is repaired to on', () => {
  it('repairs a missing phoneWindow to true and keeps every other field', () => {
    fc.assert(
      fc.property(storedStateArb, clockArb, (state, nowMs) => {
        const older = withoutPhoneWindow(state);
        expect(Object.hasOwn(older.settings as object, 'phoneWindow')).toBe(false);
        const repaired = repairState(older, nowMs);
        expect(repaired.settings.phoneWindow).toBe(true);
        expect(repaired).toEqual({ ...state, settings: { ...state.settings, phoneWindow: true } });
      }),
      runs,
    );
  });

  it('repairs a non-boolean phoneWindow to true and keeps every other field', () => {
    fc.assert(
      fc.property(storedStateArb, notBooleanArb, clockArb, (state, junk, nowMs) => {
        const value = { ...state, settings: { ...state.settings, phoneWindow: junk } };
        const repaired = repairState(value, nowMs);
        expect(repaired).toEqual({ ...state, settings: { ...state.settings, phoneWindow: true } });
      }),
      runs,
    );
  });

  it('keeps a stored true or false unchanged', () => {
    fc.assert(
      fc.property(storedStateArb, fc.boolean(), clockArb, (state, phoneWindow, nowMs) => {
        const value: StoredState = { ...state, settings: { ...state.settings, phoneWindow } };
        expect(repairState(value, nowMs)).toEqual(value);
      }),
      runs,
    );
  });

  it('is on in the fresh state and in a state with no settings at all', () => {
    expect(freshState(0).settings.phoneWindow).toBe(true);
    fc.assert(
      fc.property(storedStateArb, notBooleanArb, clockArb, (state, junk, nowMs) => {
        const repaired = repairState({ ...state, settings: junk }, nowMs);
        expect(repaired.settings.phoneWindow).toBe(true);
      }),
      runs,
    );
  });
});
