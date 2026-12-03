import { describe, expect, it } from 'vitest';
import { DEFAULT_PARAMS, formatParams, parseParams, type FixtureParams } from './fixture/params';

describe('fixture URL parameters', () => {
  it('gives the defaults for an empty query', () => {
    expect(parseParams('')).toEqual(DEFAULT_PARAMS);
  });

  it('reads every parameter', () => {
    expect(
      parseParams('?mode=tv&view=fallback&signal=30&calm=1&mute=1&pixelfilter=0&seed=7&signoff=1'),
    ).toEqual({
      mode: 'tv',
      view: 'fallback',
      signal: 30,
      calm: true,
      mute: true,
      pixelFilter: false,
      seed: 7,
      signOff: true,
    });
  });

  it('accepts the tv-… shorthands, with an explicit view winning', () => {
    expect(parseParams('?mode=tv-viewport').view).toBe('viewport');
    expect(parseParams('?mode=tv-fallback').view).toBe('fallback');
    expect(parseParams('?mode=tv-canvas&view=player').view).toBe('player');
  });

  it('clamps the signal and falls back on bad values', () => {
    expect(parseParams('?signal=150').signal).toBe(100);
    expect(parseParams('?signal=-3').signal).toBe(0);
    expect(parseParams('?signal=79.5').signal).toBe(79.5);
    expect(parseParams('?signal=abc').signal).toBe(DEFAULT_PARAMS.signal);
    expect(parseParams('?signal=').signal).toBe(DEFAULT_PARAMS.signal);
  });

  it('leaves pixelFilter undefined unless it is given', () => {
    expect(parseParams('?mode=phone').pixelFilter).toBeUndefined();
    expect(parseParams('?mode=phone&pixelfilter=1').pixelFilter).toBe(true);
    expect(parseParams('?mode=phone&pixelfilter=yes').pixelFilter).toBeUndefined();
  });

  it('writes back what it reads', () => {
    const states: FixtureParams[] = [
      DEFAULT_PARAMS,
      { ...DEFAULT_PARAMS, mode: 'phone', signal: 0, pixelFilter: true, seed: 42 },
      { ...DEFAULT_PARAMS, view: 'viewport', signal: 12.25, calm: true, mute: true },
      { ...DEFAULT_PARAMS, signal: 0, signOff: true, pixelFilter: false, seed: -3 },
    ];
    for (const state of states) {
      expect(parseParams(formatParams(state))).toEqual(state);
    }
    expect(formatParams(DEFAULT_PARAMS)).toBe('?mode=tv&view=player&signal=50&seed=1');
  });

  it('accepts view=window in both modes (device-frame 10.3)', () => {
    expect(parseParams('?mode=tv&view=window').view).toBe('window');
    expect(parseParams('?mode=phone&view=window')).toEqual({
      ...DEFAULT_PARAMS,
      mode: 'phone',
      view: 'window',
    });
    expect(parseParams('?mode=phone&view=viewport').view).toBe(DEFAULT_PARAMS.view);
    for (const mode of ['tv', 'phone'] as const) {
      const state: FixtureParams = { ...DEFAULT_PARAMS, mode, view: 'window', signal: 0 };
      expect(parseParams(formatParams(state))).toEqual(state);
    }
    expect(formatParams({ ...DEFAULT_PARAMS, mode: 'phone', view: 'window' })).toBe(
      '?mode=phone&view=window&signal=50&seed=1',
    );
  });
});
