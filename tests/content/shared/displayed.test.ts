import { describe, expect, it } from 'vitest';
import {
  BURST_ONSET_RATE,
  EASE_MS,
  SLEW_RATE,
  slewSignal,
} from '../../../src/content/shared/displayed';

describe('displayed constants', () => {
  it('has the rates and ease duration from the spec', () => {
    expect(SLEW_RATE).toBe(50);
    expect(BURST_ONSET_RATE).toBe(400);
    expect(EASE_MS).toBe(2000);
  });
});

describe('slewSignal', () => {
  it('takes 2000 ms to follow a jump from 100 to 0 at SLEW_RATE', () => {
    expect(slewSignal(100, 0, 1000, SLEW_RATE)).toBe(50);
    expect(slewSignal(100, 0, 1999, SLEW_RATE)).toBeGreaterThan(0);
    expect(slewSignal(100, 0, 2000, SLEW_RATE)).toBe(0);
    expect(slewSignal(slewSignal(100, 0, 1000, SLEW_RATE), 0, 1000, SLEW_RATE)).toBe(0);
  });

  it('clears from 0 to 100 in 250 ms at BURST_ONSET_RATE', () => {
    expect(slewSignal(0, 100, 125, BURST_ONSET_RATE)).toBe(50);
    expect(slewSignal(0, 100, 250, BURST_ONSET_RATE)).toBe(100);
  });

  it('leaves the signal unchanged for a negative elapsed time', () => {
    expect(slewSignal(70, 0, -500, SLEW_RATE)).toBe(70);
    expect(slewSignal(70, 100, -1, BURST_ONSET_RATE)).toBe(70);
  });

  it('counts a non-finite elapsed time as 0', () => {
    expect(slewSignal(70, 0, Number.NaN, SLEW_RATE)).toBe(70);
    expect(slewSignal(70, 0, Number.POSITIVE_INFINITY, SLEW_RATE)).toBe(70);
  });

  it('never overshoots the target', () => {
    expect(slewSignal(30, 40, 10_000, SLEW_RATE)).toBe(40);
    expect(slewSignal(40, 30, 10_000, SLEW_RATE)).toBe(30);
  });

  it('clamps the signals to 0..100, with NaN as 100', () => {
    expect(slewSignal(150, -20, 0, SLEW_RATE)).toBe(100);
    expect(slewSignal(150, -20, 10_000, SLEW_RATE)).toBe(0);
    expect(slewSignal(Number.NaN, 0, 0, SLEW_RATE)).toBe(100);
  });
});
