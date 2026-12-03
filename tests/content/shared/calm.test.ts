import { describe, expect, it } from 'vitest';
import { calmFlag } from '../../../src/content/shared/calm';

describe('calmFlag', () => {
  it.each([
    [false, false, false],
    [true, false, true],
    [false, true, true],
    [true, true, true],
  ])(
    'with reduced motion %s and calm effects %s gives %s',
    (prefersReducedMotion, calmEffects, expected) => {
      expect(calmFlag(prefersReducedMotion, calmEffects)).toBe(expected);
    },
  );
});
