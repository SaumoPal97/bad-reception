import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { classify } from '../../src/intent/classify';
import { initialTabState, reduceTab, type TabState } from '../../src/intent/reducer';
import { pageKey } from '../../src/intent/url';
import {
  PROPERTY_RUNS,
  foldUrls,
  junkStringArb,
  perturbUrl,
  reachableTabStateArb,
  reportedUrlArb,
} from './arbitraries';

const VALID_INTENTS: readonly string[] = ['passive', 'intentional', 'untracked'];

/** A reachable state as produced, after a JSON round trip, or after a structured clone. */
const storedTabStateArb: fc.Arbitrary<TabState> = fc
  .tuple(reachableTabStateArb, fc.constantFrom('same', 'json', 'clone'))
  .map(([state, copy]) => {
    if (copy === 'json') return JSON.parse(JSON.stringify(state)) as TabState;
    if (copy === 'clone') return structuredClone(state);
    return state;
  });

/** Any reported string: junk, full-unicode text, or a tracked or untracked URL. */
const anyReportedStringArb: fc.Arbitrary<string> = fc.oneof(
  junkStringArb,
  fc.string({ unit: 'binary' }),
  fc.string({ unit: 'grapheme' }),
  reportedUrlArb,
);

/**
 * The key the Reducer compares for a reported string: its Page_Key, or a
 * malformed-page sentinel built the same way the Reducer builds it.
 */
function reducerKey(reportedUrl: string): string {
  return pageKey(reportedUrl) ?? `!malformed:${reportedUrl}`;
}

/** True when `value` is a string, `null`, or a plain object holding only such values. */
function isPlainData(value: unknown): boolean {
  if (value === null || typeof value === 'string') return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return Object.values(value).every(isPlainData);
}

/** True when `url` is an absolute http or https URL that `perturbUrl` can rebuild. */
function isHttpUrl(url: string): boolean {
  if (pageKey(url) === null) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/** A reachable Tab_State and its current URL under another fragment, when that can be built. */
interface RefragmentCase {
  readonly state: TabState;
  readonly refragmented: string | null;
}

/** The state paired with its current URL under another fragment, when that can be built. */
function refragmentCase(state: TabState): fc.Arbitrary<RefragmentCase> {
  const url = state.currentUrl;
  if (url === null || !isHttpUrl(url)) return fc.constant({ state, refragmented: null });
  const fragmentOnly = { query: false, hostCase: false, slashes: false };
  return perturbUrl(url, fragmentOnly).map((refragmented) => ({ state, refragmented }));
}

/** A reachable state, paired with the same current URL under another fragment when it has one. */
const refragmentCaseArb: fc.Arbitrary<RefragmentCase> = reachableTabStateArb.chain(refragmentCase);

/** Drops every URL whose reducer key equals the key of the URL just before it. */
function withoutConsecutiveRepeats(urls: readonly string[]): string[] {
  const kept: string[] = [];
  let lastKey: string | null = null;
  for (const url of urls) {
    const key = reducerKey(url);
    if (key === lastKey) continue;
    kept.push(url);
    lastKey = key;
  }
  return kept;
}

/** A non-empty URL sequence in which no two consecutive URLs share a reducer key. */
const distinctStepsArb: fc.Arbitrary<string[]> = fc
  .array(reportedUrlArb, { minLength: 1, maxLength: 8 })
  .map(withoutConsecutiveRepeats);

describe('intent-detection reducer properties', () => {
  // Feature: intent-detection, Property 12: The reducer agrees with the classifier on the last step
  // Validates: Requirements 9.3, 9.5, 9.6
  it('Property 12: the reducer agrees with the classifier on the last step', () => {
    fc.assert(
      fc.property(distinctStepsArb, (urls) => {
        const last = urls[urls.length - 1];
        if (last === undefined) throw new Error('sequence must not be empty');
        const secondToLast = urls[urls.length - 2] ?? null;
        const final = foldUrls(urls);
        expect(final.classification).toEqual(classify(last, secondToLast));

        const single = reduceTab(initialTabState, last);
        expect(single.classification).toEqual(classify(last, null));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: intent-detection, Property 13: The reducer ignores a repeated page key and never mutates its input
  // Validates: Requirements 9.2, 9.4, 9.7, 9.8
  it('Property 13: the reducer ignores a repeated page key and never mutates its input', () => {
    expect(isPlainData(initialTabState)).toBe(true);

    fc.assert(
      fc.property(reachableTabStateArb, reportedUrlArb, (state, reportedUrl) => {
        const snapshot = structuredClone(state);
        const result = reduceTab(state, reportedUrl);
        expect(state).toEqual(snapshot);
        if (reducerKey(reportedUrl) === state.currentKey) expect(result).toBe(state);
        expect(isPlainData(result)).toBe(true);
        expect(JSON.parse(JSON.stringify(result))).toEqual(result);
      }),
      { numRuns: PROPERTY_RUNS },
    );

    fc.assert(
      fc.property(refragmentCaseArb, ({ state, refragmented }) => {
        const snapshot = structuredClone(state);
        if (state.currentUrl !== null) expect(reduceTab(state, state.currentUrl)).toBe(state);
        if (refragmented !== null) expect(reduceTab(state, refragmented)).toBe(state);
        expect(state).toEqual(snapshot);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: intent-detection, Property 14: The reducer never throws
  // Validates: Requirements 9.9, 11.2
  it('Property 14: the reducer never throws', () => {
    fc.assert(
      fc.property(storedTabStateArb, anyReportedStringArb, (state, reportedUrl) => {
        // A throw here fails the property with the counterexample.
        const result = reduceTab(state, reportedUrl);
        expect(VALID_INTENTS).toContain(result.classification.intent);
        if (result !== state) expect(result.currentUrl).toBe(reportedUrl);
        if (pageKey(reportedUrl) === null) expect(result.classification.intent).toBe('untracked');
      }),
      { numRuns: PROPERTY_RUNS },
    );

    for (const empty of ['', ' ', 'not a url']) {
      expect(reduceTab(initialTabState, empty).classification.intent).toBe('untracked');
    }
  });
});
