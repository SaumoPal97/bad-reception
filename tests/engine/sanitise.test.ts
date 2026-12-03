import { describe, expect, it } from 'vitest';
import {
  FRESH_SIGNAL,
  MAX_ELAPSED_MS,
  sanitiseContext,
  sanitiseElapsedMs,
  sanitiseSignal,
} from '../../src/engine/sanitise';

describe('sanitiseSignal', () => {
  it('replaces NaN with the fresh-install value', () => {
    expect(sanitiseSignal(NaN)).toBe(100);
    expect(FRESH_SIGNAL).toBe(100);
  });

  it('clamps out-of-range and infinite values', () => {
    expect(sanitiseSignal(-5)).toBe(0);
    expect(sanitiseSignal(150)).toBe(100);
    expect(sanitiseSignal(Infinity)).toBe(100);
    expect(sanitiseSignal(-Infinity)).toBe(0);
  });

  it('leaves in-range values unchanged', () => {
    expect(sanitiseSignal(0)).toBe(0);
    expect(sanitiseSignal(42.5)).toBe(42.5);
    expect(sanitiseSignal(100)).toBe(100);
  });
});

describe('sanitiseElapsedMs', () => {
  it('treats negative and NaN as 0', () => {
    expect(sanitiseElapsedMs(-1)).toBe(0);
    expect(sanitiseElapsedMs(-Infinity)).toBe(0);
    expect(sanitiseElapsedMs(NaN)).toBe(0);
  });

  it('keeps positive values, including infinity, without capping', () => {
    expect(sanitiseElapsedMs(0)).toBe(0);
    expect(sanitiseElapsedMs(1234)).toBe(1234);
    expect(sanitiseElapsedMs(MAX_ELAPSED_MS * 2)).toBe(MAX_ELAPSED_MS * 2);
    expect(sanitiseElapsedMs(Infinity)).toBe(Infinity);
  });
});

describe('sanitiseContext', () => {
  it('keeps the three known contexts', () => {
    expect(sanitiseContext('passive')).toBe('passive');
    expect(sanitiseContext('intentional')).toBe('intentional');
    expect(sanitiseContext('away')).toBe('away');
  });

  it('maps unknown values to away', () => {
    expect(sanitiseContext('')).toBe('away');
    expect(sanitiseContext('PASSIVE')).toBe('away');
    expect(sanitiseContext('untracked')).toBe('away');
  });
});

describe('MAX_ELAPSED_MS', () => {
  it('is 365 days in milliseconds', () => {
    expect(MAX_ELAPSED_MS).toBe(31_536_000_000);
  });
});
