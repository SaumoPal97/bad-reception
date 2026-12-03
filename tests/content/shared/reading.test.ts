import { describe, expect, it } from 'vitest';
import { buildReading, readingForSignal } from '../../../src/content/shared/reading';
import type { Settings, StoredState } from '../../../src/engine/state';

const T0 = 1_700_000_000_000;

const SETTINGS: Settings = {
  demoMode: false,
  calmEffects: false,
  muteEffectsSound: false,
  phoneWindow: true,
  rateOverrides: {},
};

/** A state with no tabs, read at its own settledAtMs, so settling leaves the signal unchanged. */
function stateWithSignal(signal: number): StoredState {
  return {
    version: 1,
    signal,
    settledAtMs: T0,
    tabs: {},
    focus: null,
    focusAbandonedBy: null,
    settings: SETTINGS,
  };
}

describe('buildReading', () => {
  it.each([
    [100, 0, 0],
    [90, 0, 0.5],
    [80, 0, 1],
    [70, 1, 0.5],
    [60, 1, 1],
    [50, 2, 0.5],
    [30, 3, 0.5],
    [20, 3, 1],
    [10, 4, 0.5],
    [0, 5, 0],
  ])('reads signal %s as stage %s with progress %s', (signal, stage, progress) => {
    const reading = buildReading(stateWithSignal(signal), T0);
    expect(reading.signal).toBe(signal);
    expect(reading.stage).toBe(stage);
    expect(reading.stageProgress).toBeCloseTo(progress, 10);
  });

  it('starts the next stage at progress near 0 just below a threshold', () => {
    const reading = buildReading(stateWithSignal(79.999), T0);
    expect(reading.stage).toBe(1);
    expect(reading.stageProgress).toBeCloseTo(0, 3);
  });

  it('settles before reading: away time refills the signal', () => {
    const reading = buildReading(stateWithSignal(50), T0 + 15 * 60_000);
    expect(reading.signal).toBeCloseTo(65, 10);
    expect(reading.stage).toBe(1);
    expect(reading.stageProgress).toBeCloseTo(0.75, 10);
  });

  it('does not mutate the state and lets no time pass for a NaN clock', () => {
    const state = stateWithSignal(42);
    const copy = structuredClone(state);
    const reading = buildReading(state, NaN);
    expect(state).toEqual(copy);
    expect(reading.signal).toBe(42);
  });
});

describe('readingForSignal', () => {
  it.each([100, 90, 80, 10, 0])('gives the reading buildReading gives for signal %s', (signal) => {
    expect(readingForSignal(signal)).toEqual(buildReading(stateWithSignal(signal), T0));
  });

  it('reads NaN as 100 and clamps out-of-range values', () => {
    expect(readingForSignal(NaN)).toEqual(readingForSignal(100));
    expect(readingForSignal(Infinity)).toEqual(readingForSignal(100));
    expect(readingForSignal(-5)).toEqual(readingForSignal(0));
  });
});
