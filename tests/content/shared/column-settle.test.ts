import { describe, expect, it } from 'vitest';
import {
  COLUMN_SETTLE_MS,
  columnShift,
  settleColumn,
  settleDueMs,
  startColumnSettle,
} from '../../../src/content/shared/column-settle';
import type { Box } from '../../../src/content/shared/layout';

const col = (left: number, width = 470, top = 0): Box => ({ left, top, width, height: 600 });

describe('columnShift', () => {
  it('measures the larger edge difference and ignores the vertical position', () => {
    expect(columnShift(col(330), col(330, 470, 900))).toBe(0);
    expect(columnShift(col(330), col(335))).toBe(5);
    expect(columnShift(col(330, 470), col(330, 480))).toBe(10);
    expect(columnShift(null, null)).toBe(0);
    expect(columnShift(col(330), null)).toBe(Number.POSITIVE_INFINITY);
    expect(columnShift(col(Number.NaN), null)).toBe(0);
    expect(columnShift(col(330, 0), col(330))).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('settleColumn', () => {
  it('places the first measurement at once, a column or none', () => {
    const first = settleColumn(startColumnSettle(), col(330), 0);
    expect(first.placed).toEqual(col(330));
    expect(first.pending).toBeNull();
    expect(settleColumn(startColumnSettle(), null, 0).placed).toBeNull();
    expect(settleColumn(startColumnSettle(), null, 0).started).toBe(true);
  });

  it('ignores shifts of 8 px or less and returns the same state', () => {
    const placed = settleColumn(startColumnSettle(), col(330), 0);
    expect(settleColumn(placed, col(338), 100)).toBe(placed);
    expect(settleColumn(placed, col(322, 478), 5000)).toBe(placed);
  });

  it('moves once a moved column has stayed put for 300 ms', () => {
    let s = settleColumn(startColumnSettle(), null, 0);
    s = settleColumn(s, col(330), 1000);
    expect(s.placed).toBeNull();
    expect(settleDueMs(s)).toBe(1000 + COLUMN_SETTLE_MS);
    s = settleColumn(s, col(333), 1250);
    expect(s.placed).toBeNull();
    s = settleColumn(s, col(331), 1300);
    expect(s.placed).toEqual(col(331));
    expect(s.pending).toBeNull();
    expect(settleDueMs(s)).toBeNull();
  });

  it('restarts the wait when the column keeps moving', () => {
    let s = settleColumn(startColumnSettle(), col(330), 0);
    s = settleColumn(s, col(600), 100);
    s = settleColumn(s, col(700), 350);
    expect(s.pending?.sinceMs).toBe(350);
    s = settleColumn(s, col(700), 500);
    expect(s.placed).toEqual(col(330));
    s = settleColumn(s, col(700), 650);
    expect(s.placed).toEqual(col(700));
  });

  it('never moves for a column that goes away and comes back within 300 ms', () => {
    let s = settleColumn(startColumnSettle(), col(330), 0);
    s = settleColumn(s, null, 100);
    expect(s.pending).not.toBeNull();
    s = settleColumn(s, col(332), 250);
    expect(s.pending).toBeNull();
    s = settleColumn(s, col(332), 900);
    expect(s.placed).toEqual(col(330));
  });

  it('waits on a non-finite clock after the first measurement', () => {
    const s = settleColumn(startColumnSettle(), col(330), 0);
    expect(settleColumn(s, col(900), Number.NaN)).toBe(s);
  });
});
