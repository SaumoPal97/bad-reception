import { describe, expect, it } from 'vitest';
import { STAGE_THRESHOLDS, stageForSignal } from '../../../src/content/shared/stages';

describe('stageForSignal', () => {
  it.each([
    [100, 0],
    [80, 0],
    [79.999, 1],
    [60, 1],
    [59.999, 2],
    [40, 2],
    [39.999, 3],
    [20, 3],
    [19.999, 4],
    [0.001, 4],
    [0, 5],
  ])('maps signal %s to stage %s', (signal, stage) => {
    expect(stageForSignal(signal)).toBe(stage);
  });

  it('sanitises NaN and out-of-range input', () => {
    expect(stageForSignal(NaN)).toBe(0);
    expect(stageForSignal(Infinity)).toBe(0);
    expect(stageForSignal(250)).toBe(0);
    expect(stageForSignal(-Infinity)).toBe(5);
    expect(stageForSignal(-3)).toBe(5);
  });

  it('exposes the thresholds', () => {
    expect([...STAGE_THRESHOLDS]).toEqual([80, 60, 40, 20]);
  });
});
