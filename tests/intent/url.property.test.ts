import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { classify } from '../../src/intent/classify';
import { pageKey } from '../../src/intent/url';
import {
  PROPERTY_RUNS,
  perturbUrl,
  previousInputArb,
  trackedUrlArb,
  type Perturbations,
} from './arbitraries';

/** Only the fragment may change. */
const FRAGMENT_ONLY: Perturbations = {
  fragment: true,
  query: false,
  hostCase: false,
  slashes: false,
};

/** Only the letter case of the host may change. */
const HOST_CASE_ONLY: Perturbations = {
  fragment: false,
  query: false,
  hostCase: true,
  slashes: false,
};

/** Only the query string may change. */
const QUERY_ONLY: Perturbations = {
  fragment: false,
  query: true,
  hostCase: false,
  slashes: false,
};

/** Two variants of one tracked URL that differ only in the parts `which` allows. */
function variantPairArb(which: Perturbations): fc.Arbitrary<[string, string]> {
  return trackedUrlArb.chain(({ url }) => {
    const variant = perturbUrl(url, which);
    return fc.tuple(variant, variant);
  });
}

/** True when the two URLs have different query strings as `URL.search` gives them. */
function hasDifferentQueries([a, b]: [string, string]): boolean {
  return new URL(a).search !== new URL(b).search;
}

/** Returns the page key, failing the property if a tracked URL has none. */
function keyOf(url: string): string {
  const key = pageKey(url);
  if (key === null) {
    throw new Error(`pageKey returned null for a tracked URL: ${url}`);
  }
  return key;
}

describe('page key properties', () => {
  // Feature: intent-detection, Property 15: Page keys ignore the fragment and fold host case
  // Validates: Requirements 9.1, 3.1, 3.2, 3.3
  it('Property 15: page keys ignore the fragment and fold host case', () => {
    fc.assert(
      fc.property(variantPairArb(FRAGMENT_ONLY), ([a, b]) => {
        expect(keyOf(a)).toBe(keyOf(b));
      }),
      { numRuns: PROPERTY_RUNS },
    );

    fc.assert(
      fc.property(variantPairArb(HOST_CASE_ONLY), ([a, b]) => {
        expect(keyOf(a)).toBe(keyOf(b));
      }),
      { numRuns: PROPERTY_RUNS },
    );

    const differentQueryArb = variantPairArb(QUERY_ONLY).filter(hasDifferentQueries);
    fc.assert(
      fc.property(differentQueryArb, previousInputArb, ([a, b], previous) => {
        expect(keyOf(a)).not.toBe(keyOf(b));
        expect(classify(a, previous)).toEqual(classify(b, previous));
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
