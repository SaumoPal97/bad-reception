/**
 * The Broadcast draw gate and the Picture_Source decision.
 *
 * Pure and total. Uses no DOM, timer, clock or random source: the caller passes in the
 * animation-frame time and the facts it has seen, so both rules run in plain Node tests.
 */

import type { PictureKind } from './page-model';

/**
 * The least time between two Broadcast draws while animating: 1000 / 30 ms.
 *
 * Invariant: positive and finite, so at most 30 draws fit in any half-open 1000 ms window.
 */
export const BROADCAST_MIN_INTERVAL_MS = 1000 / 30;

/**
 * In Calm_Mode the one still frame is repainted (identical pixels) this often, to keep the
 * stream fed.
 *
 * Invariant: positive, finite and at least BROADCAST_MIN_INTERVAL_MS.
 */
export const STILL_REFRESH_MS = 1000;

/**
 * How long the Broadcast_Video may take to start playing before the Broadcast_Canvas is
 * used as the Picture_Source instead (Requirement 10.12).
 *
 * Invariant: 2000 ms.
 */
export const PICTURE_WAIT_MS = 2000;

/**
 * The `readyState` the Broadcast_Video must reach (`HAVE_CURRENT_DATA`). Written as a
 * number because this module may not read the DOM's `HTMLMediaElement`.
 */
const HAVE_CURRENT_DATA = 2;

/**
 * Whether to draw the Broadcast on the frame at nowMs.
 *
 * Invariants: pure and total, never throws; false whenever nowMs is not finite (NaN or
 * ±Infinity); true on the first frame (lastDrawMs null, or not finite) when nowMs is
 * finite; otherwise true exactly when nowMs - lastDrawMs is at least the interval
 * (BROADCAST_MIN_INTERVAL_MS, or STILL_REFRESH_MS when calm is true), so a repeated or
 * backwards nowMs never draws. When the caller records each accepted nowMs as the new
 * lastDrawMs, successive draw times are finite, strictly increasing and at least the
 * interval apart, so no half-open 1000 ms window holds more than 30 draws.
 */
export function shouldDrawBroadcast(
  lastDrawMs: number | null,
  nowMs: number,
  calm: boolean,
): boolean {
  if (!Number.isFinite(nowMs)) return false;
  if (lastDrawMs === null || !Number.isFinite(lastDrawMs)) return true;
  const interval = calm ? STILL_REFRESH_MS : BROADCAST_MIN_INTERVAL_MS;
  return nowMs - lastDrawMs >= interval;
}

/** What the Broadcast knows when it decides its Picture_Source. Plain data. */
export interface PictureFacts {
  /** False when `captureStream` is missing or threw. */
  readonly captureOk: boolean;
  /** True once the Broadcast_Video has fired `playing`. */
  readonly playing: boolean;
  /** The Broadcast_Video's `readyState` (0 when there is no video). */
  readonly readyState: number;
  /** Milliseconds since the Broadcast_Video was asked to play. */
  readonly waitedMs: number;
}

/**
 * The TV's Picture_Source for the given facts (Requirements 10.11, 10.12).
 *
 * Invariants: pure and total, never throws; `canvas` whenever captureOk is false; else
 * `video` when playing is true and readyState is at least 2 (`HAVE_CURRENT_DATA`); else
 * `canvas` when waitedMs is at least PICTURE_WAIT_MS (including +Infinity); else
 * `pending` (including a NaN waitedMs). The caller keeps the first non-`pending` answer,
 * so a video that starts after the wait does not replace the canvas.
 */
export function pictureKindAt(facts: PictureFacts): PictureKind {
  if (!facts.captureOk) return 'canvas';
  if (facts.playing && facts.readyState >= HAVE_CURRENT_DATA) return 'video';
  if (facts.waitedMs >= PICTURE_WAIT_MS) return 'canvas';
  return 'pending';
}
