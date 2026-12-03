import { describe, expect, it } from 'vitest';
import type { Box } from '../../../src/content/shared/layout';
import { pickMainColumn, type Candidate } from '../../../src/content/shared/selectors';

// The operator's window and measurements on the real sites (device-frame task 30).
const VIEWPORT: Box = { left: 0, top: 0, width: 1512, height: 758 };

const shown = (box: Box): Candidate => ({ box, connected: true });

describe('pickMainColumn', () => {
  it('takes the first Instagram post in view', () => {
    const above = shown({ left: 330, top: -900, width: 470, height: 800 });
    const first = shown({ left: 330, top: -100, width: 470, height: 820 });
    const next = shown({ left: 330, top: 740, width: 470, height: 820 });
    expect(pickMainColumn([above, first, next], [], VIEWPORT)).toBe(first.box);
  });

  it('skips posts that are disconnected or empty', () => {
    const gone: Candidate = { box: { left: 330, top: 0, width: 470, height: 600 }, connected: false };
    const empty = shown({ left: 330, top: 0, width: 0, height: 600 });
    const post = shown({ left: 330, top: 200, width: 470, height: 600 });
    expect(pickMainColumn([gone, empty, post], [], VIEWPORT)).toBe(post.box);
  });

  it('falls back to the largest visible video on Reels', () => {
    const reel = shown({ left: 553, top: 16, width: 406, height: 726 });
    const preview = shown({ left: 1200, top: 600, width: 120, height: 200 });
    expect(pickMainColumn([], [preview, reel], VIEWPORT)).toBe(reel.box);
  });

  it('prefers a post in view over a video', () => {
    const post = shown({ left: 330, top: 0, width: 470, height: 600 });
    const video = shown({ left: 553, top: 16, width: 406, height: 726 });
    expect(pickMainColumn([post], [video], VIEWPORT)).toBe(post.box);
  });

  it('gives null with nothing in view', () => {
    const below = shown({ left: 330, top: 900, width: 470, height: 600 });
    const offVideo = shown({ left: 553, top: -800, width: 406, height: 726 });
    expect(pickMainColumn([below], [offVideo], VIEWPORT)).toBeNull();
    expect(pickMainColumn([], [], VIEWPORT)).toBeNull();
  });

  it('takes the X primary column', () => {
    const column = shown({ left: 399, top: 0, width: 600, height: 5000 });
    expect(pickMainColumn([column], [], VIEWPORT)).toBe(column.box);
  });

  it('never throws on broken boxes', () => {
    const broken = shown({ left: Number.NaN, top: 0, width: 470, height: 600 });
    expect(pickMainColumn([broken], [broken], VIEWPORT)).toBeNull();
    expect(
      pickMainColumn([shown({ left: 0, top: 0, width: 10, height: 10 })], [], {
        left: 0,
        top: 0,
        width: Number.NaN,
        height: 758,
      }),
    ).toBeNull();
  });
});
