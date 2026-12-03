import { describe, expect, it } from 'vitest';
import {
  emptyRevealTracker,
  MAX_ACTIVE_REVEALS,
  noteVisible,
  pruneDone,
  REVEAL_ROW_PX,
  revealCoverPx,
} from '../../../src/content/phone/reveal';

describe('revealCoverPx', () => {
  it('uncovers a 400 px image in 10 px rows and is gone at 3000 ms', () => {
    expect(revealCoverPx(400, 0, 3000)).toBe(400);
    // 40 rows over 3000 ms: one row every 75 ms.
    expect(revealCoverPx(400, 74, 3000)).toBe(400);
    expect(revealCoverPx(400, 75, 3000)).toBe(390);
    expect(revealCoverPx(400, 1500, 3000)).toBe(200);
    expect(revealCoverPx(400, 2999, 3000)).toBe(10);
    expect(revealCoverPx(400, 3000, 3000)).toBe(0);
    expect(revealCoverPx(400, 10_000, 3000)).toBe(0);
  });

  it('uses rows of at least 4 px on small images', () => {
    expect(REVEAL_ROW_PX).toBe(4);
    expect(revealCoverPx(64, 0, 1600)).toBe(64);
    // 16 rows of 4 px over 1600 ms: one row every 100 ms.
    expect(revealCoverPx(64, 100, 1600)).toBe(60);
  });

  it('shows the image uncovered for non-finite or empty inputs', () => {
    expect(revealCoverPx(Number.NaN, 10, 3000)).toBe(0);
    expect(revealCoverPx(Number.POSITIVE_INFINITY, 10, 3000)).toBe(0);
    expect(revealCoverPx(400, Number.NaN, 3000)).toBe(0);
    expect(revealCoverPx(400, 10, Number.NaN)).toBe(0);
    expect(revealCoverPx(400, 10, 0)).toBe(0);
    expect(revealCoverPx(400, Number.NEGATIVE_INFINITY, 3000)).toBe(400);
  });
});

describe('RevealTracker', () => {
  it('starts a key noted twice only once', () => {
    let t = emptyRevealTracker();
    t = noteVisible(t, 1, 100, 3000, true);
    expect(t.active.get(1)).toBe(100);
    const again = noteVisible(t, 1, 500, 3000, true);
    expect(again).toBe(t);
    expect(again.active.get(1)).toBe(100);
  });

  it('never reveals a key first seen while revealMs is 0 or the image is small', () => {
    let t = emptyRevealTracker();
    t = noteVisible(t, 1, 0, 0, true);
    t = noteVisible(t, 2, 0, 3000, false);
    t = noteVisible(t, 1, 10, 3000, true);
    t = noteVisible(t, 2, 10, 3000, true);
    expect(t.seen.size).toBe(2);
    expect(t.active.size).toBe(0);
  });

  it('keeps at most 24 reveals active', () => {
    let t = emptyRevealTracker();
    for (let key = 0; key < 30; key += 1) t = noteVisible(t, key, 0, 3000, true);
    expect(t.active.size).toBe(MAX_ACTIVE_REVEALS);
    expect(t.seen.size).toBe(30);
  });

  it('prunes finished reveals and never restarts them', () => {
    let t = emptyRevealTracker();
    t = noteVisible(t, 1, 0, 3000, true);
    t = noteVisible(t, 2, 2000, 3000, true);
    t = pruneDone(t, 3000, 3000);
    expect([...t.active.keys()]).toEqual([2]);
    t = noteVisible(t, 1, 3100, 3000, true);
    expect(t.active.has(1)).toBe(false);
  });

  it('removes every reveal when revealMs drops to 0', () => {
    let t = emptyRevealTracker();
    t = noteVisible(t, 1, 0, 3000, true);
    t = pruneDone(t, 10, 0);
    expect(t.active.size).toBe(0);
  });
});
