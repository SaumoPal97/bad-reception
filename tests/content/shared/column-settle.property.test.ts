import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  COLUMN_MOVE_PX,
  COLUMN_SETTLE_MS,
  columnShift,
  settleColumn,
  startColumnSettle,
  type ColumnSettle,
} from '../../../src/content/shared/column-settle';
import type { Box } from '../../../src/content/shared/layout';
import { PROPERTY_RUNS } from '../arbitraries';

const columnArb: fc.Arbitrary<Box> = fc.record({
  left: fc.oneof(
    fc.integer({ min: -500, max: 3000 }),
    fc.double({ min: -500, max: 3000, noNaN: true }),
  ),
  top: fc.integer({ min: -3000, max: 3000 }),
  width: fc.oneof(
    fc.integer({ min: 1, max: 1200 }),
    fc.double({ min: 0.5, max: 1200, noNaN: true }),
  ),
  height: fc.integer({ min: 0, max: 3000 }),
});

const maybeColumnArb: fc.Arbitrary<Box | null> = fc.oneof(
  { weight: 4, arbitrary: columnArb },
  { weight: 1, arbitrary: fc.constant(null) },
);

/** A column whose left and right edges are each within 8 px of `base`'s. */
function nearArb(base: Box): fc.Arbitrary<Box> {
  return fc
    .record({
      dl: fc.double({ min: -COLUMN_MOVE_PX, max: COLUMN_MOVE_PX, noNaN: true }),
      dr: fc.double({ min: -COLUMN_MOVE_PX, max: COLUMN_MOVE_PX, noNaN: true }),
      top: fc.integer({ min: -3000, max: 3000 }),
    })
    .map(({ dl, dr, top }) => {
      const left = base.left + dl;
      const right = base.left + base.width + dr;
      return { left, top, width: right - left, height: base.height };
    })
    .filter((c) => c.width > 0 && columnShift(c, base) <= COLUMN_MOVE_PX);
}

interface Step {
  readonly column: Box | null;
  readonly gap: number;
}

const historyArb: fc.Arbitrary<Step[]> = fc.array(
  fc.record({ column: maybeColumnArb, gap: fc.integer({ min: 0, max: 1000 }) }),
  { maxLength: 12 },
);

/** Runs the measurements from the start state; times are the running sum of the gaps. */
function replay(history: readonly Step[]): { readonly state: ColumnSettle; readonly nowMs: number } {
  let state = startColumnSettle();
  let nowMs = 0;
  for (const step of history) {
    nowMs += step.gap;
    state = settleColumn(state, step.column, nowMs);
  }
  return { state, nowMs };
}

describe('Feature: device-frame, Property 8: The Handset settles without jitter and always catches up', () => {
  it('never moves for columns within 8 px of the first one, at any times', () => {
    fc.assert(
      fc.property(
        columnArb.chain((first) =>
          fc.tuple(
            fc.constant(first),
            fc.array(
              fc.record({ column: nearArb(first), gap: fc.integer({ min: 0, max: 2000 }) }),
              { maxLength: 20 },
            ),
          ),
        ),
        ([first, later]) => {
          let state = settleColumn(startColumnSettle(), first, 0);
          const placed = state.placed;
          let nowMs = 0;
          for (const step of later) {
            nowMs += step.gap;
            state = settleColumn(state, step.column, nowMs);
            expect(state.placed).toBe(placed);
          }
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('never changes placed for a measurement within 8 px of it, from any state', () => {
    fc.assert(
      fc.property(
        historyArb.chain((history) => {
          const { state } = replay([{ column: null, gap: 0 }, ...history]);
          const probe: fc.Arbitrary<Box | null> =
            state.placed === null ? fc.constant(null) : nearArb(state.placed);
          return fc.tuple(fc.constant(history), probe, fc.integer({ min: 0, max: 5000 }));
        }),
        ([history, probe, gap]) => {
          const { state, nowMs } = replay([{ column: null, gap: 0 }, ...history]);
          expect(settleColumn(state, probe, nowMs + gap).placed).toBe(state.placed);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('catches up with a column that has stayed put for 300 ms', () => {
    fc.assert(
      fc.property(
        historyArb,
        maybeColumnArb,
        fc.integer({ min: 0, max: 2000 }),
        fc.array(fc.integer({ min: 0, max: 200 }), { maxLength: 8 }),
        fc.integer({ min: 0, max: 600 }),
        (history, target, wait, gaps, extra) => {
          const { state: before, nowMs } = replay(history);
          const t0 = nowMs + wait;
          // Measured at t0, at non-decreasing times after it, and last at least 300 ms later.
          const times = [t0];
          for (const gap of gaps) times.push((times[times.length - 1] ?? t0) + gap);
          const last = Math.max(times[times.length - 1] ?? t0, t0 + COLUMN_SETTLE_MS) + extra;
          times.push(last);
          let state = before;
          for (const t of times) state = settleColumn(state, target, t);
          expect(columnShift(state.placed, target)).toBeLessThanOrEqual(COLUMN_MOVE_PX);
          expect(state.pending).toBeNull();
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
