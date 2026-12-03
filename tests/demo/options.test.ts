import { describe, expect, it } from 'vitest';
import { stageForSignal } from '../../src/content/shared/stages';
import {
  OPENING_SIGNAL,
  formatOptions,
  parseOptions,
  type DisplayMode,
  type PageOptions,
} from '../../src/demo/options';
import { STAGE_MIDPOINTS } from '../content/arbitraries';

const DEFAULTS: PageOptions = { signal: null, calm: false, mode: 'both' };

describe('parseOptions', () => {
  it.each(['?', ''])('gives the defaults for %j', (query) => {
    expect(parseOptions(query)).toEqual(DEFAULTS);
  });

  it.each([
    ['?signal=45', 45],
    ['?signal=99.5', 100],
    ['?signal=-3', 0],
    ['?signal=1e2', null],
    ['?signal=%ZZ', null],
    ['?signal=+5', 5],
    ['?signal=30&signal=70', 30],
    ['?Signal=30', null],
  ])('reads %j as signal %j', (query, signal) => {
    expect(parseOptions(query).signal).toBe(signal);
  });

  it('writes a rounded -0 as 0', () => {
    expect(Object.is(parseOptions('?signal=-0.4').signal, 0)).toBe(true);
  });

  it('reads calm and mode exactly', () => {
    expect(parseOptions('calm=1&mode=phone')).toEqual({ signal: null, calm: true, mode: 'phone' });
    expect(parseOptions('?calm=true&mode=TV')).toEqual(DEFAULTS);
  });
});

describe('OPENING_SIGNAL', () => {
  it('is 45, in stage 2', () => {
    expect(OPENING_SIGNAL).toBe(45);
    expect(stageForSignal(OPENING_SIGNAL)).toBe(2);
  });
});

describe('formatOptions', () => {
  it('gives the empty string for the defaults', () => {
    expect(formatOptions(DEFAULTS)).toBe('');
  });

  it('sanitises an out-of-range or fractional signal as the parser would', () => {
    expect(formatOptions({ ...DEFAULTS, signal: 99.5 })).toBe('?signal=100');
    expect(formatOptions({ ...DEFAULTS, signal: -0 })).toBe('?signal=0');
    expect(formatOptions({ ...DEFAULTS, signal: NaN })).toBe('');
  });

  describe('the screenshot list', () => {
    const modes: readonly DisplayMode[] = ['tv', 'phone'];
    const cases = STAGE_MIDPOINTS.flatMap((signal) =>
      modes.flatMap((mode) =>
        [false, true].map((calm) => ({
          options: { signal, calm, mode },
          address: `?signal=${String(signal)}${calm ? '&calm=1' : ''}&mode=${mode}`,
        })),
      ),
    );

    it('covers six signals in two modes, with and without calm', () => {
      expect(cases).toHaveLength(24);
    });

    it.each(cases)('$address parses back to its options', ({ options, address }) => {
      expect(formatOptions(options)).toBe(address);
      expect(parseOptions(address)).toEqual(options);
    });
  });
});
