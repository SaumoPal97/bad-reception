import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  formatOptions,
  parseOptions,
  type DisplayMode,
  type PageOptions,
} from '../../src/demo/options';
import { PROPERTY_RUNS, pageOptionsArb, queryStringArb } from './arbitraries';

// Reference model of the Options_Parser, written from Requirement 6 and Property 1 in
// design.md without reusing anything from src/demo/options.ts (not even SIGNAL_GRAMMAR).

/** Percent-decodes one part, keeping the part as written when it does not decode. */
function modelDecode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** Whether a character is one of the ASCII digits 0 to 9. */
function isAsciiDigit(ch: string): boolean {
  return ch.length === 1 && ch >= '0' && ch <= '9';
}

/**
 * The Signal_Grammar as a hand-written scanner: an optional `+` or `-`, then digits,
 * then optionally a `.` and more digits, with at least one digit in total, and nothing
 * else in the string.
 */
function modelMatchesGrammar(value: string): boolean {
  let i = 0;
  if (value.charAt(i) === '+' || value.charAt(i) === '-') i += 1;
  let wholeDigits = 0;
  while (i < value.length && isAsciiDigit(value.charAt(i))) {
    wholeDigits += 1;
    i += 1;
  }
  let fractionDigits = 0;
  if (value.charAt(i) === '.') {
    i += 1;
    while (i < value.length && isAsciiDigit(value.charAt(i))) {
      fractionDigits += 1;
      i += 1;
    }
  }
  return i === value.length && wholeDigits + fractionDigits > 0;
}

/** Splits on every `&` with a manual scan. */
function modelSplitEntries(body: string): string[] {
  const entries: string[] = [];
  let start = 0;
  for (let i = 0; i < body.length; i += 1) {
    if (body.charAt(i) === '&') {
      entries.push(body.substring(start, i));
      start = i + 1;
    }
  }
  entries.push(body.substring(start));
  return entries;
}

/** The reference Options_Parser. */
function modelParse(query: string): PageOptions {
  const body = query.charAt(0) === '?' ? query.substring(1) : query;
  const firstValues = new Map<string, string>();
  for (const entry of modelSplitEntries(body)) {
    const eq = entry.indexOf('=');
    const rawName = eq < 0 ? entry : entry.substring(0, eq);
    const rawValue = eq < 0 ? '' : entry.substring(eq + 1);
    const name = modelDecode(rawName);
    if ((name === 'signal' || name === 'calm' || name === 'mode') && !firstValues.has(name)) {
      firstValues.set(name, modelDecode(rawValue));
    }
  }

  const signalValue = firstValues.get('signal');
  let signal: number | null = null;
  if (signalValue !== undefined && modelMatchesGrammar(signalValue)) {
    const n = Number(signalValue);
    const clamped = n < 0 ? 0 : n > 100 ? 100 : n;
    const rounded = Math.floor(clamped + 0.5);
    signal = rounded === 0 ? 0 : rounded;
  }
  const calm = firstValues.get('calm') === '1';
  const modeValue = firstValues.get('mode');
  const mode: DisplayMode = modeValue === 'tv' ? 'tv' : modeValue === 'phone' ? 'phone' : 'both';
  return { signal, calm, mode };
}

describe('Property 1: URL option parsing is total and bounded', () => {
  // Feature: try-it-page, Property 1: URL option parsing is total and bounded
  // Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7
  it('parseOptions never throws and equals the reference model', () => {
    fc.assert(
      fc.property(queryStringArb, (query) => {
        const actual = parseOptions(query);
        const expected = modelParse(query);
        expect(actual).toEqual(expected);
        expect(Object.is(actual.signal, -0)).toBe(false);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 1: URL option parsing is total and bounded
  // Validates: Requirements 6.1, 6.4, 6.5, 6.6
  it('signal is null or a whole number 0..100, and calm and mode have their types', () => {
    fc.assert(
      fc.property(queryStringArb, (query) => {
        const { signal, calm, mode } = parseOptions(query);
        if (signal !== null) {
          expect(Number.isInteger(signal)).toBe(true);
          expect(signal).toBeGreaterThanOrEqual(0);
          expect(signal).toBeLessThanOrEqual(100);
          expect(Object.is(signal, -0)).toBe(false);
        }
        expect(typeof calm).toBe('boolean');
        expect(['both', 'tv', 'phone']).toContain(mode);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 1: URL option parsing is total and bounded
  // Validates: Requirements 6.7
  it('one leading ? is optional', () => {
    fc.assert(
      fc.property(queryStringArb, (query) => {
        fc.pre(!query.startsWith('?'));
        expect(parseOptions(`?${query}`)).toEqual(parseOptions(query));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

describe('Property 2: Formatting options round-trips', () => {
  // Feature: try-it-page, Property 2: Formatting options round-trips
  // Validates: Requirements 6.8
  it('formatOptions writes exactly the non-default entries', () => {
    fc.assert(
      fc.property(pageOptionsArb, (options) => {
        const query = formatOptions(options);
        const isDefault = options.signal === null && !options.calm && options.mode === 'both';
        if (isDefault) {
          expect(query).toBe('');
          return;
        }
        expect(query.startsWith('?')).toBe(true);
        expect(query.includes('signal=')).toBe(options.signal !== null);
        expect(query.includes('calm=1')).toBe(options.calm);
        expect(query.includes('mode=')).toBe(options.mode !== 'both');
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 2: Formatting options round-trips
  // Validates: Requirements 6.9
  it('parseOptions(formatOptions(o)) deep-equals o for valid options', () => {
    fc.assert(
      fc.property(pageOptionsArb, (options) => {
        expect(parseOptions(formatOptions(options))).toEqual(options);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: try-it-page, Property 2: Formatting options round-trips
  // Validates: Requirements 6.10
  it('parse, format, parse gives the same options as one parse', () => {
    fc.assert(
      fc.property(queryStringArb, (query) => {
        const once = parseOptions(query);
        expect(parseOptions(formatOptions(once))).toEqual(once);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
