import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { HISS_MAX, hissGain, type HissInput } from '../../../src/content/shared/hiss-gain';
import { PROPERTY_RUNS } from '../arbitraries';

/** A number in 0..1, with the ends and the middle over-represented. */
const unitArb: fc.Arbitrary<number> = fc.oneof(
  fc.double({ min: 0, max: 1, noNaN: true }),
  fc.constantFrom(0, 1, 0.5),
);

/** Any number: in range, just out of range, far out of range, -0, NaN and ±Infinity. */
const anyNumberArb: fc.Arbitrary<number> = fc.oneof(
  unitArb,
  fc.constantFrom(NaN, Infinity, -Infinity, -0, -1e-9, 1 + 1e-9, -1, 2, 1e308),
  fc.double(),
);

/** Any setting of the four on/off inputs. */
const flagsArb = fc.record({
  muted: fc.boolean(),
  paused: fc.boolean(),
  muteSetting: fc.boolean(),
  visible: fc.boolean(),
});

/** Any Hiss input, with any numbers and any flags. */
const anyInputArb: fc.Arbitrary<HissInput> = fc
  .record({ hissLevel: anyNumberArb, volume: anyNumberArb, flags: flagsArb })
  .map(({ hissLevel, volume, flags }): HissInput => ({ hissLevel, volume, ...flags }));

type SilentReason = 'muted' | 'paused' | 'muteSetting' | 'hidden';

/** Any Hiss input where at least one of the four reasons for silence holds. */
const silentInputArb: fc.Arbitrary<HissInput> = fc
  .record({
    base: anyInputArb,
    reason: fc.constantFrom<SilentReason>('muted', 'paused', 'muteSetting', 'hidden'),
  })
  .map(({ base, reason }): HissInput => {
    switch (reason) {
      case 'muted':
        return { ...base, muted: true };
      case 'paused':
        return { ...base, paused: true };
      case 'muteSetting':
        return { ...base, muteSetting: true };
      case 'hidden':
        return { ...base, visible: false };
    }
  });

/** An audible, playing, visible video with in-range hiss level and volume. */
const audibleInRangeArb: fc.Arbitrary<HissInput> = fc
  .record({ hissLevel: unitArb, volume: unitArb })
  .map(({ hissLevel, volume }): HissInput => ({
    hissLevel,
    volume,
    muted: false,
    paused: false,
    muteSetting: false,
    visible: true,
  }));

/** Clamps to 0..1, counting NaN and ±Infinity as 0, as Requirement 18 states. */
function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

describe('Property 17: Hiss is never louder than the picture and silent when it should be', () => {
  // Feature: reception-effects, Property 17: Hiss is never louder than the picture and silent
  // when it should be (a finite gain from 0 to min(volume, 0.3 × hissLevel), each clamped)
  // Validates: Requirements 18.3, 18.4, 18.5, 18.6
  it('is a finite gain no louder than the volume or 0.3 × the hiss level', () => {
    fc.assert(
      fc.property(anyInputArb, (input) => {
        const gain = hissGain(input);
        const bound = Math.min(clampUnit(input.volume), HISS_MAX * clampUnit(input.hissLevel));
        expect(Number.isFinite(gain)).toBe(true);
        expect(gain).toBeGreaterThanOrEqual(0);
        expect(gain).toBeLessThanOrEqual(HISS_MAX);
        expect(gain).toBeLessThanOrEqual(bound);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 17: Hiss is never louder than the picture and silent
  // when it should be (0 when muted, paused, the mute setting is on or the page is hidden)
  // Validates: Requirements 18.3, 18.4, 18.5, 18.6
  it('is 0 when muted, paused, the mute setting is on or the page is hidden', () => {
    fc.assert(
      fc.property(silentInputArb, (input) => {
        expect(hissGain(input)).toBe(0);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 17: Hiss is never louder than the picture and silent
  // when it should be (otherwise 0.3 × hissLevel × volume for in-range values)
  // Validates: Requirements 18.3, 18.4, 18.5, 18.6
  it('equals 0.3 × hiss level × volume while audible, playing and visible', () => {
    fc.assert(
      fc.property(audibleInRangeArb, (input) => {
        expect(hissGain(input)).toBe(HISS_MAX * input.hissLevel * input.volume);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  // Feature: reception-effects, Property 17: Hiss is never louder than the picture and silent
  // when it should be (a non-finite hiss level or volume counts as 0)
  // Validates: Requirements 18.3, 18.4, 18.5, 18.6
  it('is 0 when the hiss level or the volume is not finite', () => {
    fc.assert(
      fc.property(
        anyInputArb,
        fc.constantFrom(NaN, Infinity, -Infinity),
        fc.boolean(),
        (base, bad, onLevel) => {
          const input = onLevel ? { ...base, hissLevel: bad } : { ...base, volume: bad };
          expect(hissGain(input)).toBe(0);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
