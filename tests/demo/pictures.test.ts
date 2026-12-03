import { describe, expect, it } from 'vitest';
import { avatarShapes, hashHandle } from '../../src/demo/avatar';
import { SAMPLE_POSTS, type PhotoKind } from '../../src/demo/feed-data';
import { PHOTO_SIZE, photoShapes } from '../../src/demo/photo';
import type { Shape } from '../../src/demo/shapes';

const HANDLES = SAMPLE_POSTS.map((post) => post.handle);
const PHOTO_KINDS: readonly PhotoKind[] = ['moon-over-roofs', 'loaf', 'kite', 'cat-on-sill'];

/** True when the shape lies inside the unit box (text shapes are not used here). */
function inUnitBox(shape: Shape): boolean {
  const inside = (value: number): boolean => value >= 0 && value <= 1;
  switch (shape.kind) {
    case 'rect':
      return (
        inside(shape.x) &&
        inside(shape.y) &&
        inside(shape.x + shape.w) &&
        inside(shape.y + shape.h)
      );
    case 'ellipse':
      return (
        inside(shape.cx - shape.rx) &&
        inside(shape.cx + shape.rx) &&
        inside(shape.cy - shape.ry) &&
        inside(shape.cy + shape.ry)
      );
    case 'polygon':
      return shape.points.every(([x, y]) => inside(x) && inside(y));
    case 'text':
      return false;
  }
}

describe('hashHandle', () => {
  it('matches the published FNV-1a 32-bit values', () => {
    expect(hashHandle('')).toBe(0x811c9dc5);
    expect(hashHandle('a')).toBe(0xe40c292c);
    expect(hashHandle('foobar')).toBe(0xbf9cf968);
  });
});

describe('avatarShapes', () => {
  it('gives each of the nine handles a non-empty list starting with the background tile', () => {
    for (const handle of HANDLES) {
      const shapes = avatarShapes(handle);
      expect(shapes.length).toBeGreaterThan(1);
      expect(shapes[0]).toMatchObject({ kind: 'rect', x: 0, y: 0, w: 1, h: 1 });
    }
  });

  it('gives two different handles from the table different lists', () => {
    expect(avatarShapes(HANDLES[0] ?? '')).not.toEqual(avatarShapes(HANDLES[1] ?? ''));
  });

  it('gives the nine handles nine different Avatars', () => {
    const drawn = new Set(HANDLES.map((handle) => JSON.stringify(avatarShapes(handle))));
    expect(drawn.size).toBe(HANDLES.length);
  });

  it('keeps every shape of the nine Avatars inside the unit box', () => {
    for (const handle of HANDLES) {
      expect(avatarShapes(handle).every(inUnitBox)).toBe(true);
    }
  });
});

describe('photoShapes', () => {
  it('is 480 × 360', () => {
    expect(PHOTO_SIZE).toEqual({ width: 480, height: 360 });
  });

  it('gives each photo kind a non-empty, layered list starting with a full backdrop', () => {
    for (const kind of PHOTO_KINDS) {
      const shapes = photoShapes(kind);
      expect(shapes.length).toBeGreaterThan(10);
      expect(shapes[0]).toMatchObject({ kind: 'rect', x: 0, y: 0, w: 1, h: 1 });
    }
  });

  it('keeps every shape of every photo inside the unit box with an alpha from 0 to 1', () => {
    for (const kind of PHOTO_KINDS) {
      for (const shape of photoShapes(kind)) {
        expect(inUnitBox(shape), `${kind}: ${JSON.stringify(shape)}`).toBe(true);
        expect(shape.alpha).toBeGreaterThanOrEqual(0);
        expect(shape.alpha).toBeLessThanOrEqual(1);
      }
    }
  });
});
