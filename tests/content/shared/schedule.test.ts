import { describe, expect, it } from 'vitest';
import {
  dutyRuns,
  dutySchedule,
  FIGURE_MS,
  figureRuns,
  figureSchedule,
  hash32,
  MIN_RUN_MS,
  NOISE_TICK_MS,
  noiseTick,
  ROLL_MS,
  rollRuns,
  rollSchedule,
  unit,
} from '../../../src/content/shared/schedule';

const SEED = 0x2545f491;

describe('hash32 and unit', () => {
  it('gives the same value for the same arguments', () => {
    expect(hash32(SEED, 7, 2)).toBe(hash32(SEED, 7, 2));
    expect(unit(SEED, 7, 2)).toBe(unit(SEED, 7, 2));
  });

  it('returns a 32-bit unsigned integer and a unit fraction', () => {
    const h = hash32(SEED, 123_456_789_012);
    expect(Number.isInteger(h)).toBe(true);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThan(2 ** 32);
    const u = unit(SEED, 3);
    expect(u).toBeGreaterThanOrEqual(0);
    expect(u).toBeLessThan(1);
  });

  it('changes with the seed and the slot', () => {
    expect(hash32(SEED, 1)).not.toBe(hash32(SEED, 2));
    expect(hash32(SEED, 1)).not.toBe(hash32(SEED + 1, 1));
    expect(hash32(SEED, 1, 1)).not.toBe(hash32(SEED, 1, 2));
  });
});

describe('dutySchedule', () => {
  it('always shows with share 1 and never with share 0', () => {
    for (let t = 0; t <= 100_000; t += 137) {
      expect(dutySchedule(SEED, 1, t, 2000)).toBe(true);
      expect(dutySchedule(SEED, 0, t, 2000)).toBe(false);
    }
  });

  it('is not showing for non-finite inputs and treats negative times as 0', () => {
    expect(dutySchedule(SEED, 0.5, NaN, 2000)).toBe(false);
    expect(dutySchedule(SEED, 0.5, Infinity, 2000)).toBe(false);
    expect(dutySchedule(SEED, NaN, 1000, 2000)).toBe(false);
    expect(dutySchedule(SEED, 0.5, 1000, NaN)).toBe(false);
    expect(dutySchedule(SEED, 0.5, -5000, 2000)).toBe(dutySchedule(SEED, 0.5, 0, 2000));
  });

  it('keeps every inner run at least MIN_RUN_MS, even near share 0 and 1', () => {
    for (const share of [0.001, 0.05, 0.25, 0.5, 0.9, 0.999]) {
      const runs = dutyRuns(SEED, share, 2000, 0, 600_000);
      for (const run of runs.slice(1, -1)) {
        expect(run.endMs - run.startMs).toBeGreaterThanOrEqual(MIN_RUN_MS);
      }
    }
  });

  it('agrees with its runs and shows close to the requested share', () => {
    const runs = dutyRuns(SEED, 0.8, 2000, 1234, 61_234);
    let shown = 0;
    for (const run of runs) {
      expect(dutySchedule(SEED, 0.8, run.startMs, 2000)).toBe(run.showing);
      if (run.showing) shown += run.endMs - run.startMs;
    }
    expect(Math.abs(shown / 60_000 - 0.8)).toBeLessThanOrEqual(0.05);
  });
});

describe('rollSchedule', () => {
  it('rolls once for 1400 ms inside each 10000 ms slot at 6 per minute', () => {
    // The range stops short of slot 1, which starts at 10 000 ms.
    const runs = rollRuns(SEED, 6, 0, 9_999);
    const rolls = runs.filter((r) => r.showing);
    expect(rolls).toHaveLength(1);
    const roll = rolls[0];
    expect(roll).toBeDefined();
    if (roll === undefined) return;
    expect(roll.endMs - roll.startMs).toBe(ROLL_MS);
    expect(roll.startMs).toBeGreaterThanOrEqual(0);
    expect(roll.endMs).toBeLessThanOrEqual(10_000 - MIN_RUN_MS);
    expect(rollSchedule(SEED, 6, roll.startMs)).toBe(0);
    expect(rollSchedule(SEED, 6, roll.startMs + 700)).toBeCloseTo(0.5);
    expect(rollSchedule(SEED, 6, roll.endMs)).toBeNull();
  });

  it('never rolls at rate 0 or for a non-finite time', () => {
    expect(rollRuns(SEED, 0, 0, 120_000)).toEqual([
      { startMs: 0, endMs: 120_000, showing: false },
    ]);
    expect(rollSchedule(SEED, 6, NaN)).toBeNull();
  });
});

describe('figureSchedule', () => {
  it('shows each figure for FIGURE_MS and never at rate 0', () => {
    // At rate 2 every 30 000 ms slot holds one figure: slots 0 to 9 lie in this range.
    const runs = figureRuns(SEED, 2, 0, 299_999);
    const figures = runs.filter((r) => r.showing);
    expect(figures).toHaveLength(10);
    for (const f of figures) expect(f.endMs - f.startMs).toBe(FIGURE_MS);
    expect(figureSchedule(SEED, 0, figures[0]?.startMs ?? 0)).toBe(false);
  });
});

describe('noiseTick', () => {
  it('steps every 84 ms', () => {
    expect(NOISE_TICK_MS).toBe(84);
    expect(noiseTick(0)).toBe(0);
    expect(noiseTick(83.9)).toBe(0);
    expect(noiseTick(84)).toBe(1);
    expect(noiseTick(167)).toBe(1);
    expect(noiseTick(168)).toBe(2);
    expect(noiseTick(-50)).toBe(0);
    expect(noiseTick(NaN)).toBe(0);
  });
});
