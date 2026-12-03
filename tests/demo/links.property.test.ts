import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isRepoUrl, pagesUrlFor } from '../../src/demo/links';
import { isValidRepoUrl } from '../../scripts/demo-check.mjs';
import { PROPERTY_RUNS, badRepoUrlArb, ownerArb, repoArb } from './arbitraries';

const runs = { numRuns: PROPERTY_RUNS };

/** A valid non-empty REPO_URL with its parts. */
const goodRepoArb = fc
  .record({ owner: ownerArb, repo: repoArb })
  .map(({ owner, repo }) => ({ owner, repo, url: `https://github.com/${owner}/${repo}` }));

/** Every kind of generated string: "", valid addresses, near misses and any string. */
const anyRepoStringArb: fc.Arbitrary<string> = fc.oneof(
  fc.constant(''),
  goodRepoArb.map(({ url }) => url),
  badRepoUrlArb,
  fc.string(),
  fc.string({ unit: 'binary' }),
);

describe('Property 11: The repository address and the try-it address agree', () => {
  // Feature: try-it-page, Property 11: The repository address and the try-it address agree
  // **Validates: Requirements 5.1, 5.2**
  it('a valid address is accepted and maps to https://<owner lower>.github.io/<repo>/', () => {
    fc.assert(
      fc.property(goodRepoArb, ({ owner, repo, url }) => {
        expect(isRepoUrl(url)).toBe(true);
        expect(pagesUrlFor(url)).toBe(`https://${owner.toLowerCase()}.github.io/${repo}/`);
      }),
      runs,
    );
  });

  // Feature: try-it-page, Property 11: The repository address and the try-it address agree
  // **Validates: Requirements 5.1, 5.2**
  it('an invalid address is rejected and gives an empty try-it address', () => {
    fc.assert(
      fc.property(badRepoUrlArb, (url) => {
        expect(isRepoUrl(url)).toBe(false);
        expect(pagesUrlFor(url)).toBe('');
      }),
      runs,
    );
  });

  // Feature: try-it-page, Property 11: The repository address and the try-it address agree
  // **Validates: Requirements 5.1, 5.2**
  it('the empty address is accepted and gives an empty try-it address', () => {
    expect(isRepoUrl('')).toBe(true);
    expect(pagesUrlFor('')).toBe('');
  });

  // Feature: try-it-page, Property 11: The repository address and the try-it address agree
  // **Validates: Requirements 5.1, 5.2, 5.5**
  it('the Demo_Check rule agrees with isRepoUrl, and pagesUrlFor is "" exactly off the non-empty valid set', () => {
    fc.assert(
      fc.property(anyRepoStringArb, (url) => {
        const valid = isRepoUrl(url);
        expect(isValidRepoUrl(url)).toBe(valid);
        expect(pagesUrlFor(url) !== '').toBe(valid && url !== '');
      }),
      runs,
    );
  });
});
