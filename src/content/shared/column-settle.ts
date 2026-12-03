/**
 * The Column_Settle (device-frame Requirement 12.3, 12.4): when the Handset follows a moved
 * Main_Column. Pure: no DOM, clock, storage or Chrome API. The Device measures the column,
 * passes each measurement here with its time, and lays the Handset out from `placed` only,
 * so small shifts and brief moves never make it jitter.
 */

import type { Box } from './layout';

/** A column within this many CSS px of the placed one (left and right edges) is not a move. */
export const COLUMN_MOVE_PX = 8;

/** A moved column is placed once it has stayed put (within COLUMN_MOVE_PX) this long. */
export const COLUMN_SETTLE_MS = 300;

/** The Device measures at most this often while the page changes. */
export const COLUMN_MEASURE_MS = 250;

/** A moved column waiting to be placed, and when its run began. */
export interface PendingColumn {
  readonly column: Box | null;
  readonly sinceMs: number;
}

/** The settle state. */
export interface ColumnSettle {
  /** False until the first measurement. */
  readonly started: boolean;
  /** The column the Handset is laid out from; null for none. */
  readonly placed: Box | null;
  readonly pending: PendingColumn | null;
}

/**
 * The state before any measurement.
 *
 * Invariants: pure; `started` false, nothing placed, nothing pending.
 */
export function startColumnSettle(): ColumnSettle {
  return { started: false, placed: null, pending: null };
}

/** The box when its edges are finite and its width is above 0, else null. */
function usable(column: Box | null): Box | null {
  if (column === null) return null;
  const { left, width } = column;
  if (typeof left !== 'number' || typeof width !== 'number') return null;
  if (!Number.isFinite(left) || !Number.isFinite(width) || !(width > 0)) return null;
  return Number.isFinite(left + width) ? column : null;
}

/**
 * How far apart two columns are, in CSS px.
 *
 * Invariants: pure and total; a box with a non-finite left or width, or a width not above
 * 0, counts as null; 0 for two nulls, Infinity for one null; otherwise the larger of the
 * differences between the left edges and between the right edges, so it is symmetric, 0
 * for equal boxes, and ignores the vertical position and height.
 */
export function columnShift(a: Box | null, b: Box | null): number {
  const x = usable(a);
  const y = usable(b);
  if (x === null && y === null) return 0;
  if (x === null || y === null) return Number.POSITIVE_INFINITY;
  return Math.max(
    Math.abs(x.left - y.left),
    Math.abs(x.left + x.width - (y.left + y.width)),
  );
}

/**
 * The settle state after one measurement at `nowMs`.
 *
 * Invariants:
 * - pure and total; a broken box counts as null (as in `columnShift`);
 * - the first measurement is placed at once;
 * - a measurement within COLUMN_MOVE_PX of `placed` never changes `placed` and clears any
 *   pending run;
 * - otherwise, with a finite `nowMs`: within COLUMN_MOVE_PX of the pending run's column it
 *   is placed once `nowMs − sinceMs ≥ COLUMN_SETTLE_MS` (clearing the run), and waits
 *   before that; any other measurement starts a new pending run at `nowMs`;
 * - with a non-finite `nowMs` nothing changes after the first measurement;
 * - `placed` only ever becomes a column that was measured, and the same state object is
 *   returned whenever nothing changes, so a caller can compare `placed` by identity.
 */
export function settleColumn(
  state: ColumnSettle,
  measured: Box | null,
  nowMs: number,
): ColumnSettle {
  const column = usable(measured);
  if (!state.started) return { started: true, placed: column, pending: null };
  if (columnShift(column, state.placed) <= COLUMN_MOVE_PX) {
    return state.pending === null ? state : { ...state, pending: null };
  }
  if (typeof nowMs !== 'number' || !Number.isFinite(nowMs)) return state;
  const pending = state.pending;
  if (pending !== null && columnShift(column, pending.column) <= COLUMN_MOVE_PX) {
    if (nowMs - pending.sinceMs >= COLUMN_SETTLE_MS) {
      return { started: true, placed: column, pending: null };
    }
    return state;
  }
  return { ...state, pending: { column, sinceMs: nowMs } };
}

/**
 * When the next measurement is due for a pending run to be placed.
 *
 * Invariants: pure; null with nothing pending, else `sinceMs + COLUMN_SETTLE_MS`.
 */
export function settleDueMs(state: ColumnSettle): number | null {
  return state.pending === null ? null : state.pending.sinceMs + COLUMN_SETTLE_MS;
}
