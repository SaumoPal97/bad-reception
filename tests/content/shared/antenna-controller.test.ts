import { describe, expect, it } from 'vitest';
import {
  antennaPhase,
  startAntenna,
  targetSignal,
  useControl,
} from '../../../src/content/shared/antenna-controller';
import { EASE_MS } from '../../../src/content/shared/displayed';

describe('useControl', () => {
  it('gives a 20000 ms Burst on the first use and 10000 ms on the next counted use', () => {
    const first = useControl(startAntenna(), 1000);
    expect(first.burst).toEqual({ startMs: 1000, endMs: 21000 });
    expect(first.antenna).toEqual({ usesThisVisit: 1 });

    const second = useControl(first, 30000);
    expect(second.burst).toEqual({ startMs: 30000, endMs: 40000 });
    expect(second.antenna).toEqual({ usesThisVisit: 2 });
  });

  it('ignores a use while a Burst is running', () => {
    const first = useControl(startAntenna(), 1000);
    expect(useControl(first, 1000)).toBe(first);
    expect(useControl(first, 20999)).toBe(first);
  });

  it('keeps the previous Burst when the engine gives a zero-length one', () => {
    const spent = { antenna: { usesThisVisit: 64 }, burst: { startMs: 0, endMs: 100 } };
    const next = useControl(spent, 500);
    expect(next.burst).toBe(spent.burst);
    expect(next.antenna).toEqual({ usesThisVisit: 64 });
  });

  it('ignores non-finite and backwards times', () => {
    const first = useControl(startAntenna(), 1000);
    expect(useControl(first, Number.NaN)).toBe(first);
    expect(useControl(first, Number.POSITIVE_INFINITY)).toBe(first);
    expect(useControl(first, 500)).toBe(first);
  });
});

describe('antennaPhase', () => {
  it('runs burst, then ease for EASE_MS, then idle', () => {
    const c = useControl(startAntenna(), 1000);
    expect(antennaPhase(startAntenna(), 1000)).toBe('idle');
    expect(antennaPhase(c, 999)).toBe('idle');
    expect(antennaPhase(c, 1000)).toBe('burst');
    expect(antennaPhase(c, 21000)).toBe('ease');
    expect(antennaPhase(c, 21000 + EASE_MS - 1)).toBe('ease');
    expect(antennaPhase(c, 21000 + EASE_MS)).toBe('idle');
    expect(antennaPhase(c, Number.NaN)).toBe('idle');
  });
});

describe('targetSignal', () => {
  const c = useControl(startAntenna(), 1000);

  it('is 100 during the Burst and the live signal when idle', () => {
    expect(targetSignal(c, 40, 5000)).toBe(100);
    expect(targetSignal(c, 40, 21000 + EASE_MS)).toBe(40);
    expect(targetSignal(startAntenna(), 40, 5000)).toBe(40);
  });

  it('is 70 half way through the Ease_Back with live signal 40', () => {
    expect(targetSignal(c, 40, 21000 + EASE_MS / 2)).toBe(70);
  });

  it('stays in 0..100 for non-finite live signals and times', () => {
    for (const live of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -5, 250]) {
      for (const now of [Number.NaN, Number.NEGATIVE_INFINITY, 0, 5000, 22000, 1e9]) {
        const target = targetSignal(c, live, now);
        expect(target).toBeGreaterThanOrEqual(0);
        expect(target).toBeLessThanOrEqual(100);
      }
    }
  });
});
