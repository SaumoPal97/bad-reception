import { describe, expect, it } from 'vitest';
import { newVisit, useAntenna, type AntennaState } from '../../src/engine/antenna';

function bursts(count: number): number[] {
  let state: AntennaState = newVisit();
  const result: number[] = [];
  for (let i = 0; i < count; i++) {
    const use = useAntenna(state);
    result.push(use.burstMs);
    state = use.state;
  }
  return result;
}

describe('antenna', () => {
  it('follows the halving sequence and then stays at 0', () => {
    expect(bursts(10)).toEqual([20000, 10000, 5000, 2500, 1250, 625, 312.5, 156.25, 0, 0]);
  });

  it('resets on a new visit', () => {
    let state: AntennaState = newVisit();
    for (let i = 0; i < 5; i++) {
      state = useAntenna(state).state;
    }
    expect(useAntenna(state).burstMs).toBeLessThan(20000);
    expect(useAntenna(newVisit()).burstMs).toBe(20000);
  });

  it('does not change the state passed in', () => {
    const state = Object.freeze({ usesThisVisit: 2 });
    const use = useAntenna(state);
    expect(state.usesThisVisit).toBe(2);
    expect(use.state.usesThisVisit).toBe(3);
  });

  it('treats an invalid use count as a fresh visit', () => {
    expect(useAntenna({ usesThisVisit: NaN }).burstMs).toBe(20000);
    expect(useAntenna({ usesThisVisit: -3 }).burstMs).toBe(20000);
  });
});
