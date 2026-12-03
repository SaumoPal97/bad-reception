import { describe, expect, it } from 'vitest';
import type { Box } from '../../../src/content/shared/layout';
import { pickLargestVisible, type Candidate } from '../../../src/content/shared/selectors';

const VIEWPORT: Box = { left: 0, top: 0, width: 1000, height: 800 };

interface Named extends Candidate {
  readonly name: string;
}

function at(name: string, box: Box, connected = true): Named {
  return { name, box, connected };
}

describe('pickLargestVisible', () => {
  it('returns null for an empty list', () => {
    expect(pickLargestVisible([], VIEWPORT)).toBeNull();
  });

  it('picks the candidate with the most area inside the viewport, not the largest box', () => {
    const big = at('big', { left: 900, top: 0, width: 2000, height: 2000 }); // 100 × 800 inside
    const mid = at('mid', { left: 0, top: 0, width: 400, height: 300 }); // 120 000 inside
    expect(pickLargestVisible([big, mid], VIEWPORT)?.name).toBe('mid');
  });

  it('skips disconnected and empty candidates', () => {
    const gone = at('gone', { left: 0, top: 0, width: 800, height: 600 }, false);
    const empty = at('empty', { left: 0, top: 0, width: 0, height: 600 });
    const broken = at('broken', { left: NaN, top: 0, width: 800, height: 600 });
    const small = at('small', { left: 10, top: 10, width: 50, height: 50 });
    expect(pickLargestVisible([gone, empty, broken, small], VIEWPORT)?.name).toBe('small');
    expect(pickLargestVisible([gone, empty, broken], VIEWPORT)).toBeNull();
  });

  it('chooses the earliest candidate on a tie', () => {
    const first = at('first', { left: 0, top: 0, width: 100, height: 100 });
    const second = at('second', { left: 200, top: 200, width: 100, height: 100 });
    expect(pickLargestVisible([first, second], VIEWPORT)?.name).toBe('first');
  });

  it('still returns an eligible candidate that lies wholly outside the viewport', () => {
    const offscreen = at('offscreen', { left: 0, top: 2000, width: 400, height: 300 });
    expect(pickLargestVisible([offscreen], VIEWPORT)?.name).toBe('offscreen');
  });

  it('returns the given object itself', () => {
    const only = at('only', { left: 0, top: 0, width: 10, height: 10 });
    expect(pickLargestVisible([only], VIEWPORT)).toBe(only);
  });
});
