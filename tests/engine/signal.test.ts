import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../src/engine/config';
import { advanceSignal } from '../../src/engine/signal';

const MINUTE = 60_000;
const WEEK = 7 * 24 * 60 * MINUTE;

describe('advanceSignal with default rates over one minute', () => {
  it('drains 4 points when passive', () => {
    const result = advanceSignal(
      { signal: 100, context: 'passive', elapsedMs: MINUTE, demoMode: false },
      DEFAULT_CONFIG,
    );
    expect(result).toBeCloseTo(96, 9);
  });

  it('drains 1.5 points when intentional', () => {
    const result = advanceSignal(
      { signal: 100, context: 'intentional', elapsedMs: MINUTE, demoMode: false },
      DEFAULT_CONFIG,
    );
    expect(result).toBeCloseTo(98.5, 9);
  });

  it('refills 1 point when away', () => {
    const result = advanceSignal(
      { signal: 50, context: 'away', elapsedMs: MINUTE, demoMode: false },
      DEFAULT_CONFIG,
    );
    expect(result).toBeCloseTo(51, 9);
  });
});

describe('advanceSignal edge cases', () => {
  it('returns the sanitised signal for zero elapsed time', () => {
    const base = { context: 'passive', elapsedMs: 0, demoMode: false } as const;
    expect(advanceSignal({ ...base, signal: 63.25 }, DEFAULT_CONFIG)).toBe(63.25);
    expect(advanceSignal({ ...base, signal: NaN }, DEFAULT_CONFIG)).toBe(100);
    expect(advanceSignal({ ...base, signal: -4 }, DEFAULT_CONFIG)).toBe(0);
  });

  it('drains to 0 after a week of passive viewing from 100', () => {
    const result = advanceSignal(
      { signal: 100, context: 'passive', elapsedMs: WEEK, demoMode: false },
      DEFAULT_CONFIG,
    );
    expect(result).toBe(0);
  });

  it('refills to 100 after a week away from 0', () => {
    const result = advanceSignal(
      { signal: 0, context: 'away', elapsedMs: WEEK, demoMode: false },
      DEFAULT_CONFIG,
    );
    expect(result).toBe(100);
  });

  it('handles infinite and invalid elapsed time without NaN', () => {
    const base = { signal: 50, context: 'passive', demoMode: true } as const;
    expect(advanceSignal({ ...base, elapsedMs: Infinity }, DEFAULT_CONFIG)).toBe(0);
    expect(advanceSignal({ ...base, elapsedMs: NaN }, DEFAULT_CONFIG)).toBe(50);
    expect(advanceSignal({ ...base, elapsedMs: -MINUTE }, DEFAULT_CONFIG)).toBe(50);
  });

  it('does not lower the signal for an unknown context', () => {
    const result = advanceSignal(
      {
        signal: 50,
        context: 'untracked' as unknown as 'away',
        elapsedMs: MINUTE,
        demoMode: false,
      },
      DEFAULT_CONFIG,
    );
    expect(result).toBeGreaterThanOrEqual(50);
  });
});

describe('advanceSignal in demo mode', () => {
  it('runs 60 times faster by default', () => {
    const result = advanceSignal(
      { signal: 100, context: 'passive', elapsedMs: 1000, demoMode: true },
      DEFAULT_CONFIG,
    );
    expect(result).toBeCloseTo(96, 9);
  });

  it('uses the elapsed time unchanged when demo mode is off', () => {
    const result = advanceSignal(
      { signal: 100, context: 'passive', elapsedMs: 1000, demoMode: false },
      DEFAULT_CONFIG,
    );
    expect(result).toBeCloseTo(100 - 4 / 60, 9);
  });
});
