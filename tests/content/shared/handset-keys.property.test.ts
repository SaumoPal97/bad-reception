import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  keyAction,
  keyLabel,
  scrollDelta,
  siteForHost,
} from '../../../src/content/shared/handset-keys';
import { HANDSET_KEY_CAPS } from '../../../src/content/shared/frame-layout';
import { PROPERTY_RUNS } from '../arbitraries';

const CONTROL_KEYS = ['softLeft', 'softRight', 'up', 'down', 'center'] as const;
const MAPPED_DIGITS = ['1', '2', '3', '4'] as const;
const ORIGIN = 'https://site.example';

/** Every key the Handset has, plus arbitrary text. */
const keyArb: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom<string>(...CONTROL_KEYS, ...HANDSET_KEY_CAPS),
  fc.string(),
);

const siteArb: fc.Arbitrary<string> = fc.oneof(
  fc.constantFrom('instagram', 'x', 'other'),
  fc.string(),
);

describe('Feature: device-frame, Property 13: The Handset keys map to actions', () => {
  it('is total: every key and site gives an action or null, never a throw', () => {
    fc.assert(
      fc.property(keyArb, siteArb, fc.boolean(), (key, site, blocked) => {
        const action = keyAction(key, site, blocked);
        expect(action === null || typeof action.kind === 'string').toBe(true);
        expect(keyLabel(key, site).length).toBeGreaterThan(0);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('gives only paths that start with one "/" and stay on the same site', () => {
    fc.assert(
      fc.property(keyArb, siteArb, (key, site) => {
        const action = keyAction(key, site, false);
        if (action === null || action.kind !== 'go') return;
        expect(action.path.startsWith('/')).toBe(true);
        expect(action.path.startsWith('//')).toBe(false);
        expect(action.path.includes('\\')).toBe(false);
        expect(new URL(action.path, ORIGIN).origin).toBe(ORIGIN);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('gives no action for an unmapped key', () => {
    fc.assert(
      fc.property(keyArb, siteArb, (key, site) => {
        const isControl = (CONTROL_KEYS as readonly string[]).includes(key);
        const isPlace =
          (MAPPED_DIGITS as readonly string[]).includes(key) &&
          (site === 'instagram' || site === 'x');
        if (isControl || isPlace) return;
        expect(keyAction(key, site, false)).toBeNull();
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('gives every digit and the centre key no action on another site', () => {
    fc.assert(
      fc.property(fc.constantFrom(...HANDSET_KEY_CAPS), (key) => {
        expect(keyAction(key, 'other', false)).toBeNull();
        expect(keyAction('center', 'x', false)).toBeNull();
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('gives no action while blocked', () => {
    fc.assert(
      fc.property(keyArb, siteArb, (key, site) => {
        expect(keyAction(key, site, true)).toBeNull();
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('names the site from its host only by whole domain', () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z0-9]{1,12}$/), (label) => {
        expect(siteForHost(`${label}.instagram.com`)).toBe('instagram');
        expect(siteForHost(`${label}.x.com`)).toBe('x');
        expect(siteForHost(`${label}x.com`)).toBe('other');
        expect(siteForHost(`instagram.com.${label}.test`)).toBe('other');
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('scrolls by most of the height, never past it, and up is the mirror of down', () => {
    fc.assert(
      fc.property(fc.oneof(fc.double({ noNaN: false }), fc.integer({ min: 0, max: 5000 })), (h) => {
        const down = scrollDelta('down', h);
        const up = scrollDelta('up', h);
        expect(Number.isFinite(down)).toBe(true);
        expect(down).toBeGreaterThanOrEqual(0);
        expect(Object.is(down, -0)).toBe(false);
        expect(Object.is(up, -0)).toBe(false);
        expect(up === 0 ? down === 0 : up === -down).toBe(true);
        if (!Number.isFinite(h) || h <= 0) {
          expect(down).toBe(0);
          expect(up).toBe(0);
        }
        if (Number.isFinite(h) && h > 0) expect(down).toBeLessThanOrEqual(h);
        if (Number.isFinite(h) && h >= 10 && h < 1e15) expect(down).toBeGreaterThan(h / 2);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
