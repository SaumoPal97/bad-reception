import { describe, expect, it } from 'vitest';
import {
  ANTENNA_CSS,
  ANTENNA_SIZE,
  DRAG_USE_PX,
  ROD_FOLLOW_MAX_DEG,
  SPRING_BACK_MS,
  antennaPlacement,
  rodTiltDeg,
  springBackDeg,
  startDrag,
  stepDrag,
  type DragTrack,
} from '../../../src/content/tv/antenna-control';

/** Moves a gesture through the points and returns the moves that counted a use. */
function usesAlong(points: readonly (readonly [number, number])[]): number[] {
  let track: DragTrack = startDrag(1, 0, 0);
  const uses: number[] = [];
  points.forEach(([x, y], i) => {
    const step = stepDrag(track, x, y);
    track = step.track;
    if (step.use) uses.push(i);
  });
  return uses;
}

describe('drag path', () => {
  it('counts one use on the move where the path reaches 12 px, and only once', () => {
    expect(DRAG_USE_PX).toBe(12);
    expect(
      usesAlong([
        [5, 0],
        [10, 0],
        [15, 0],
        [40, 0],
        [80, 0],
      ]),
    ).toEqual([2]);
  });

  it('measures the path travelled, not the distance from the start', () => {
    // Back and forth by 6 px: the path is 12 px although the pointer ends where it began.
    expect(
      usesAlong([
        [6, 0],
        [0, 0],
      ]),
    ).toEqual([1]);
  });

  it('counts nothing below 12 px and ignores broken coordinates', () => {
    expect(
      usesAlong([
        [3, 4],
        [Number.NaN, 0],
        [3, 4 + 6.9],
      ]),
    ).toEqual([]);
    const track = startDrag(7, 1, 2);
    expect(stepDrag(track, Infinity, 0)).toEqual({ track, use: false });
  });
});

describe('rod lean', () => {
  it('follows the drag and is clamped to ±15°', () => {
    expect(rodTiltDeg(10)).toBeCloseTo(6, 10);
    expect(rodTiltDeg(-10)).toBeCloseTo(-6, 10);
    expect(rodTiltDeg(500)).toBe(ROD_FOLLOW_MAX_DEG);
    expect(rodTiltDeg(-500)).toBe(-ROD_FOLLOW_MAX_DEG);
    expect(rodTiltDeg(Number.NaN)).toBe(0);
  });

  it('springs back past rest and settles at exactly 0 after 600 ms', () => {
    expect(springBackDeg(10, 0)).toBe(10);
    expect(springBackDeg(10, -5)).toBe(10);
    // A third of the way: 10 × (2/3)² × cos(π), a small overshoot the other way.
    expect(springBackDeg(10, SPRING_BACK_MS / 3)).toBeCloseTo(-40 / 9, 10);
    expect(springBackDeg(10, SPRING_BACK_MS)).toBe(0);
    expect(springBackDeg(10, 5000)).toBe(0);
    expect(springBackDeg(40, 0)).toBe(ROD_FOLLOW_MAX_DEG);
    for (let t = 0; t <= SPRING_BACK_MS; t += 10) {
      expect(Math.abs(springBackDeg(10, t))).toBeLessThanOrEqual(10);
    }
  });
});

describe('antennaPlacement', () => {
  const screen = { left: 0, top: 0, width: 640, height: 360 };

  it('sits at the top-right corner of the Screen when nothing is in the way', () => {
    expect(antennaPlacement(screen, [], { left: 0, top: 0 }, 1)).toEqual({
      left: 640 - 8 - ANTENNA_SIZE,
      top: 8,
      width: ANTENNA_SIZE,
      height: ANTENNA_SIZE,
    });
  });

  it('moves the avoid boxes into host coordinates before avoiding them', () => {
    const origin = { left: 100, top: 50 };
    // In viewport coordinates; in host coordinates it covers the top-right corner.
    const topRight = { left: 600, top: 50, width: 140, height: 48 };
    expect(antennaPlacement(screen, [topRight], origin, 1)).toEqual({
      left: 8,
      top: 8,
      width: ANTENNA_SIZE,
      height: ANTENNA_SIZE,
    });
  });

  it('snaps to whole device pixels and gives null for a broken origin', () => {
    const placed = antennaPlacement({ ...screen, left: 0.3 }, [], { left: 0, top: 0 }, 1);
    expect(placed?.left).toBe(592);
    expect(antennaPlacement(screen, [], { left: Number.NaN, top: 0 }, 1)).toBeNull();
  });
});

describe('ANTENNA_CSS', () => {
  it('takes pointer events, blocks touch scrolling and draws the two-tone focus ring', () => {
    expect(ANTENNA_CSS).toContain('pointer-events: auto');
    expect(ANTENNA_CSS).toContain('touch-action: none');
    expect(ANTENNA_CSS).toContain(':focus-visible { outline: 2px solid rgba(242, 245, 220, 1)');
    expect(ANTENNA_CSS).toContain('box-shadow: 0 0 0 4px rgba(16, 18, 16, 1)');
  });
});
