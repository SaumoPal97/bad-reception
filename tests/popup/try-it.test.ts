import { describe, expect, it } from 'vitest';
import { TRY_IT_URL } from '../../src/popup/try-it';

describe('TRY_IT_URL', () => {
  it('is empty or an absolute https: URL (Requirements 13.2, 13.3)', () => {
    if (TRY_IT_URL === '') {
      expect(TRY_IT_URL).toBe('');
      return;
    }
    // `new URL` with no base throws for a relative address, so this also checks it is absolute.
    expect(new URL(TRY_IT_URL).protocol).toBe('https:');
  });
});
