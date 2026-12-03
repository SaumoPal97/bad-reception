/**
 * The Broadcast: the Scene_Model painted on a 640 × 480 Broadcast_Canvas and handed to
 * the TV_Renderer as a muted Broadcast_Video of `captureStream()`, or as the canvas itself
 * when the capture or playback does not work (Requirements 10.11, 10.12).
 *
 * DOM module. It uses no timer: the 2000 ms wait for the video and the draw cap are
 * measured on the page frame loop's rAF timestamps, so both pause while the tab is
 * hidden. Every geometry and colour decision is made by `sceneAt`; `paintShapes` only
 * renders it. The video is started once with `play()` and only its `muted` property is
 * changed afterwards; nothing pauses or seeks it, and its volume stays 0.5.
 */

import { pictureKindAt, shouldDrawBroadcast } from './draw-gate';
import type { PictureKind } from './page-model';
import { paintShapes } from './painter';
import { BROADCAST_SIZE, CALM_SCENE_MS, sceneAt } from './scene';

/** The Broadcast_Video's fixed volume, so the Hiss stays at most 0.15 (Requirement 15.5). */
export const BROADCAST_VOLUME = 0.5;

/** The frame rate asked of `captureStream`. */
const CAPTURE_FPS = 30;

/** The running Broadcast. */
export interface Broadcast {
  /** The TV_Renderer's Picture_Source once chosen; null while pending. */
  picture(): HTMLVideoElement | HTMLCanvasElement | null;
  /** The Picture_Source kind: `pending` until chosen, then `video` or `canvas` for good. */
  kind(): PictureKind;
  /** Called by the page frame loop: settles the Picture_Source and draws when the gate allows. */
  frame(nowMs: number, calm: boolean): void;
  /** Applies the Page_Model's `videoMuted`; the volume stays 0.5. */
  setMuted(muted: boolean): void;
  /** Resolves once the Picture_Source is chosen. Never rejects. */
  readonly ready: Promise<void>;
}

/**
 * Starts the Broadcast in `slot` (the TV_Screen's picture slot).
 *
 * Invariants:
 * - the Broadcast_Canvas is 640 × 480, painted once at once with the calm still frame,
 *   and kept out of the document unless it becomes the Picture_Source;
 * - `captureStream(30)` is tried inside try/catch; when it works a Broadcast_Video
 *   (`muted`, `defaultMuted`, `playsInline`, `autoplay`, volume 0.5, `aria-hidden`) shows
 *   the stream in `slot` and `play()` is called once with any rejection caught;
 * - the Picture_Source is decided by `pictureKindAt` on every `frame` while pending, with
 *   `waitedMs` counted from the first finite frame time; the first non-pending answer is
 *   kept; on `canvas` the video is removed and its stream released, and the canvas, marked
 *   `aria-hidden`, is put in `slot`; `ready` then resolves;
 * - when capture fails outright the canvas is the Picture_Source at once and `ready` has
 *   resolved before the first frame;
 * - `frame` paints `sceneAt(calm ? CALM_SCENE_MS : floor(nowMs))` when
 *   `shouldDrawBroadcast` allows, and also on the first frame after the Calm_Flag
 *   changes, so the still frame shows at once; so at most one paint per frame and at most
 *   30 a second;
 * - never throws: every DOM call that can fail is guarded.
 */
export function startBroadcast(doc: Document, slot: HTMLElement): Broadcast {
  const canvas = doc.createElement('canvas');
  canvas.width = BROADCAST_SIZE.width;
  canvas.height = BROADCAST_SIZE.height;
  canvas.setAttribute('aria-hidden', 'true');
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    ctx = null;
  }

  const paint = (t: number): void => {
    if (ctx === null) return;
    for (const element of sceneAt(t)) paintShapes(ctx, element.shapes, 1, 1);
  };
  paint(CALM_SCENE_MS);

  let resolveReady: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });

  let stream: MediaStream | null = null;
  try {
    if (typeof canvas.captureStream === 'function') stream = canvas.captureStream(CAPTURE_FPS);
  } catch {
    stream = null;
  }
  const captureOk = stream !== null;

  let video: HTMLVideoElement | null = null;
  let playing = false;
  if (stream !== null) {
    const v = doc.createElement('video');
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.autoplay = true;
    v.volume = BROADCAST_VOLUME;
    v.setAttribute('aria-hidden', 'true');
    v.setAttribute('tabindex', '-1');
    v.addEventListener('playing', () => {
      playing = true;
    });
    try {
      v.srcObject = stream;
      slot.append(v);
      const started = v.play();
      if (started !== undefined) started.catch(() => undefined);
      video = v;
    } catch {
      v.remove();
      video = null;
    }
  }

  let chosen: PictureKind = 'pending';
  let waitStartMs: number | null = null;

  const useCanvas = (): void => {
    chosen = 'canvas';
    if (video !== null) {
      try {
        video.srcObject = null;
      } catch {
        // Nothing to release.
      }
      video.remove();
      video = null;
    }
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    slot.append(canvas);
    resolveReady();
  };

  if (!captureOk || video === null) useCanvas();

  let lastDrawMs: number | null = null;
  let lastCalm: boolean | null = null;

  return {
    picture() {
      if (chosen === 'video') return video;
      if (chosen === 'canvas') return canvas;
      return null;
    },
    kind: () => chosen,
    frame(nowMs, calm) {
      if (chosen === 'pending' && Number.isFinite(nowMs)) {
        if (waitStartMs === null) waitStartMs = nowMs;
        const next = pictureKindAt({
          captureOk,
          playing,
          readyState: video?.readyState ?? 0,
          waitedMs: nowMs - waitStartMs,
        });
        if (next === 'canvas') useCanvas();
        else if (next === 'video') {
          chosen = 'video';
          resolveReady();
        }
      }

      const calmChanged = lastCalm !== calm;
      if ((calmChanged && Number.isFinite(nowMs)) || shouldDrawBroadcast(lastDrawMs, nowMs, calm)) {
        lastCalm = calm;
        lastDrawMs = nowMs;
        paint(calm ? CALM_SCENE_MS : Math.floor(nowMs));
      }
    },
    setMuted(muted) {
      if (video !== null && video.muted !== muted) video.muted = muted;
    },
    ready,
  };
}
