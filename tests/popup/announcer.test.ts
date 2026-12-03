import { describe, expect, it } from 'vitest';
import { ANNOUNCE_INTERVAL_MS, announce, startAnnouncer } from '../../src/popup/announcer';

const A = 'Signal 80 of 100, Clear';
const B = 'Signal 79 of 100, Weak';

describe('announce', () => {
  it('uses a 5000 ms Announce_Interval', () => {
    expect(ANNOUNCE_INTERVAL_MS).toBe(5000);
  });

  it('starts empty and changes on the first call', () => {
    expect(startAnnouncer()).toEqual({ text: '', changedAtMs: -Infinity });
    const result = announce(startAnnouncer(), A, 1_000);
    expect(result).toEqual({ changed: true, state: { text: A, changedAtMs: 1_000 } });
  });

  it('changes on the first call even when the clock is NaN', () => {
    expect(announce(startAnnouncer(), A, Number.NaN).changed).toBe(true);
  });

  it('never changes for the same text', () => {
    const first = announce(startAnnouncer(), A, 0).state;
    for (const nowMs of [0, 4_999, 5_000, 60_000, Infinity]) {
      const result = announce(first, A, nowMs);
      expect(result.changed).toBe(false);
      expect(result.state).toBe(first);
    }
  });

  it('holds a new text 4999 ms after the last change and lets it through at 5000 ms', () => {
    const first = announce(startAnnouncer(), A, 10_000).state;
    const held = announce(first, B, 14_999);
    expect(held.changed).toBe(false);
    expect(held.state).toBe(first);
    const through = announce(held.state, B, 15_000);
    expect(through).toEqual({ changed: true, state: { text: B, changedAtMs: 15_000 } });
  });

  it('never changes at a NaN clock after the first change', () => {
    const first = announce(startAnnouncer(), A, 0).state;
    expect(announce(first, B, Number.NaN).changed).toBe(false);
  });
});
