import { describe, expect, it } from 'vitest';
import { SIGN_OFF_LINES } from '../../../src/content/shared/messages';
import {
  SIGN_OFF_MS,
  SIGN_OFF_SCALE,
  signOffAt,
  signOffSlateLayout,
} from '../../../src/content/tv/sign-off';

describe('signOffAt', () => {
  it('shows static, then the slate, then the Test_Card from 3500 ms', () => {
    expect(signOffAt(0)).toBe('static');
    expect(signOffAt(1000)).toBe('slate');
    expect(signOffAt(3499)).toBe('slate');
    expect(signOffAt(3500)).toBe('testCard');
    expect(signOffAt(SIGN_OFF_MS)).toBe('testCard');
  });

  it('lasts from 2000 to 6000 ms in all', () => {
    expect(SIGN_OFF_MS).toBeGreaterThanOrEqual(2000);
    expect(SIGN_OFF_MS).toBeLessThanOrEqual(6000);
  });
});

describe('signOffSlateLayout', () => {
  it('sets the sign-off lines, in order, at 4x on a 1920 × 1080 Screen', () => {
    const texts = signOffSlateLayout(1920, 1080).shapes.flatMap((s) =>
      s.kind === 'text' ? [s] : [],
    );
    expect(texts.map((t) => t.text)).toEqual([...SIGN_OFF_LINES]);
    expect(texts.every((t) => t.scale === SIGN_OFF_SCALE)).toBe(true);
  });
});
