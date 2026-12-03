import { describe, expect, it } from 'vitest';
import {
  STAGE_ANNOUNCE_INTERVAL_MS,
  announceStage,
  startStageAnnouncer,
} from '../../src/demo/announcer';

describe('announceStage', () => {
  it('uses a 1000 ms interval', () => {
    expect(STAGE_ANNOUNCE_INTERVAL_MS).toBe(1000);
  });

  it('starts empty', () => {
    expect(startStageAnnouncer()).toEqual({ text: '', changedAtMs: -Infinity });
  });

  it.each([0, 16.7, -5000, 1e12])('changes on the first call at %d ms', (nowMs) => {
    const result = announceStage(startStageAnnouncer(), 'Stage: Clear', nowMs);
    expect(result).toEqual({
      changed: true,
      state: { text: 'Stage: Clear', changedAtMs: nowMs },
    });
  });

  it('never changes for the same text', () => {
    const first = announceStage(startStageAnnouncer(), 'Stage: Weak', 0).state;
    for (const nowMs of [0, 999, 1000, 5000, 1e9]) {
      const result = announceStage(first, 'Stage: Weak', nowMs);
      expect(result.changed).toBe(false);
      expect(result.state).toBe(first);
    }
  });

  it('holds a new text 999 ms after the last change and lets it through at 1000 ms', () => {
    const first = announceStage(startStageAnnouncer(), 'Stage: Clear', 500).state;
    const held = announceStage(first, 'Stage: Weak', 1499);
    expect(held.changed).toBe(false);
    expect(held.state).toBe(first);
    const through = announceStage(held.state, 'Stage: Weak', 1500);
    expect(through).toEqual({
      changed: true,
      state: { text: 'Stage: Weak', changedAtMs: 1500 },
    });
  });

  it('never changes at a NaN time after the first call', () => {
    const first = announceStage(startStageAnnouncer(), 'Stage: Clear', 0).state;
    for (const want of ['Stage: Poor', 'Stage: Off-air', 'Stage: Clear']) {
      const result = announceStage(first, want, NaN);
      expect(result.changed).toBe(false);
      expect(result.state).toBe(first);
    }
  });

  it('never changes at a non-finite time, even on the first call', () => {
    for (const nowMs of [NaN, Infinity, -Infinity]) {
      expect(announceStage(startStageAnnouncer(), 'Stage: Clear', nowMs).changed).toBe(false);
    }
  });
});
