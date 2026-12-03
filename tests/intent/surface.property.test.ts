import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Site } from '../../src/intent/hosts';
import { surfaceFor, type Surface } from '../../src/intent/surface';
import { parseUrl } from '../../src/intent/url';
import { PROPERTY_RUNS, trackedUrlArb } from './arbitraries';

/** The ten YouTube surfaces from the Glossary, written out independently. */
const YOUTUBE_SURFACES: ReadonlySet<Surface> = new Set<Surface>([
  'home',
  'shorts',
  'watch',
  'search',
  'subscriptions',
  'channel',
  'playlist',
  'history',
  'library',
  'other',
]);

/** The ten social surfaces from the Glossary, written out independently. */
const SOCIAL_SURFACES: ReadonlySet<Surface> = new Set<Surface>([
  'home',
  'explore',
  'search',
  'reels',
  'profile',
  'post',
  'messages',
  'settings',
  'compose',
  'other',
]);

function surfacesFor(site: Site): ReadonlySet<Surface> {
  return site === 'youtube' ? YOUTUBE_SURFACES : SOCIAL_SURFACES;
}

describe('surface mapping properties', () => {
  // Feature: intent-detection, Property 10: Surface mapping matches the tables
  // Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9, 4.10, 6.1, 6.2, 6.3,
  // 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 6.13, 6.14, 6.15, 6.16, 6.17, 6.18
  it('Property 10: surface mapping matches the tables', () => {
    fc.assert(
      fc.property(trackedUrlArb, ({ url, site, surface }) => {
        const parsed = parseUrl(url);
        if (parsed === null) {
          throw new Error(`parseUrl returned null for a tracked URL: ${url}`);
        }
        expect(parsed.site).toBe(site);
        const actual = surfaceFor(parsed);
        expect(surfacesFor(site).has(actual)).toBe(true);
        expect(actual).toBe(surface);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
