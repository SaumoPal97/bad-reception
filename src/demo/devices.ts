/**
 * The two renderers on the try-it page: the TV_Renderer on the TV_Screen and the
 * Phone_Renderer on the Phone_Screen, each fed by its own Effects_Model exactly as the
 * content scripts feed theirs (`deviceFrame` per frame, `modelUse` per use).
 *
 * The page mounts the renderers directly, so it shows no window frame and no off-air
 * block. If it ever mounts through the Effects_Hook instead, it must use
 * `createEffectsHook({ windowFrame: false, offAirBlock: false })` (device-frame
 * Requirement 10.2).
 *
 * The renderer mount functions are parameters (`main.ts` passes `mountTvRenderer` and
 * `mountPhoneRenderer`), so tests can pass spies and run this module in Node. Nothing here
 * reads `location`, `matchMedia` or `crypto`; `pickSeeds` is handed the `crypto` object.
 */

import { modelUse, startModel, type EffectsModel } from '../content/shared/effects-model';
import type { Box } from '../content/shared/layout';
import type {
  PhoneRendererOptions,
  RendererHandle,
  RenderEnv,
  TvRendererOptions,
} from '../content/shared/renderer-types';
import { deviceFrame } from './device-frame';
import type { PageView } from './page-model';

/** The TV host's z-index inside the TV_Screen: above the picture and the Screen_Label. */
export const TV_Z_INDEX = 1;

/** The phone host's z-index: above the page, below the fixed Signal_Panel (30). */
export const PHONE_Z_INDEX = 10;

/** The Seeds used when no random source works (Requirement 20.5). */
export const FALLBACK_SEEDS: { readonly tv: 1; readonly phone: 2 } = Object.freeze({ tv: 1, phone: 2 });

/** What both Devices share. */
export interface DeviceInputs {
  /** The page's view at a frame time; the per-timestamp cached `viewFor`. */
  readonly view: (nowMs: number) => PageView;
  readonly env: RenderEnv;
  readonly seeds: { readonly tv: number; readonly phone: number };
  /** The fixed Signal_Panel's box while it is fixed, else no box. */
  readonly avoid: () => readonly Box[];
}

/** A function with the shape of `mountTvRenderer`. */
export type MountTvRenderer = (options: TvRendererOptions) => RendererHandle;

/** A function with the shape of `mountPhoneRenderer`. */
export type MountPhoneRenderer = (options: PhoneRendererOptions) => RendererHandle;

/** One mounted Device. */
export interface MountedDevice {
  readonly handle: RendererHandle;
  /** This Device's Effects_Model now. */
  model(): EffectsModel;
}

/** What the TV needs from the page. */
export interface TvTarget {
  readonly tvScreen: HTMLElement;
  readonly pictureSlot: HTMLElement | null;
  readonly picture: HTMLVideoElement | HTMLCanvasElement | null;
}

/** What the phone needs from the page. */
export interface PhoneTarget {
  readonly phoneScreen: HTMLElement;
  readonly feed: HTMLElement;
  readonly photos: readonly HTMLImageElement[];
}

/** A `crypto`-like random source. */
export interface RandomSource {
  readonly getRandomValues?: (array: Uint32Array) => unknown;
}

/**
 * One Seed per Device from a random source.
 *
 * Invariants: total, never throws; with a working `getRandomValues`, the two values it
 * writes into a new `Uint32Array(2)` (TV first); FALLBACK_SEEDS (1 and 2) when the source
 * is undefined, has no such method, or the call throws.
 */
export function pickSeeds(source: RandomSource | undefined): { readonly tv: number; readonly phone: number } {
  try {
    const fill = source?.getRandomValues;
    if (typeof fill !== 'function') return FALLBACK_SEEDS;
    const values = new Uint32Array(2);
    fill.call(source, values);
    return { tv: values[0] ?? FALLBACK_SEEDS.tv, phone: values[1] ?? FALLBACK_SEEDS.phone };
  } catch {
    return FALLBACK_SEEDS;
  }
}

/** The per-Device model, frame and use wiring shared by both mounts. */
function deviceDriver(inputs: DeviceInputs): {
  readonly frame: (nowMs: number) => ReturnType<typeof deviceFrame>['input'];
  readonly onUse: (nowMs: number) => void;
  readonly model: () => EffectsModel;
  setHandle(handle: RendererHandle): void;
} {
  let model = startModel();
  let handle: RendererHandle | null = null;
  return {
    frame(nowMs) {
      const out = deviceFrame(model, inputs.view(nowMs), nowMs);
      model = out.model;
      return out.input;
    },
    onUse(nowMs) {
      model = modelUse(model, nowMs);
      handle?.wake();
    },
    model: () => model,
    setHandle(next) {
      handle = next;
    },
  };
}

/**
 * Mounts the TV_Renderer on the TV_Screen.
 *
 * Invariants: starts one Effects_Model with `startModel()`; calls `mount` once with
 * `{ mount: tvScreen, picture, insertAfter: pictureSlot, avoid, frame, onUse, seed:
 * seeds.tv, env, zIndex: TV_Z_INDEX, onError }` and no `pixelFilter`; `frame(t)` is
 * `deviceFrame(model, inputs.view(t), t)`, keeping the returned model; `onUse(t)`
 * replaces only this Device's model with `modelUse(model, t)` and wakes this handle, so
 * it touches neither the Demo_Signal, the Playback nor the phone; `onError` calls
 * `onFailure` and nothing else.
 */
export function mountTv(
  mount: MountTvRenderer,
  target: TvTarget,
  inputs: DeviceInputs,
  onFailure: () => void,
): MountedDevice {
  const driver = deviceDriver(inputs);
  const handle = mount({
    mount: target.tvScreen,
    picture: target.picture,
    insertAfter: target.pictureSlot,
    avoid: inputs.avoid,
    frame: driver.frame,
    onUse: driver.onUse,
    seed: inputs.seeds.tv,
    env: inputs.env,
    zIndex: TV_Z_INDEX,
    onError: onFailure,
  });
  driver.setHandle(handle);
  return { handle, model: driver.model };
}

/**
 * Mounts the Phone_Renderer on the Phone_Screen, with the Sample_Feed as its Feed_Region.
 *
 * Invariants: as `mountTv`, with `{ mount: phoneScreen, feed, images: () => photos,
 * avoid, frame, onUse, seed: seeds.phone, env, zIndex: PHONE_Z_INDEX, onError }`, no
 * `screen` and no `pixelFilter`, so production rules choose the Pixel_Filter_Check.
 */
export function mountPhone(
  mount: MountPhoneRenderer,
  target: PhoneTarget,
  inputs: DeviceInputs,
  onFailure: () => void,
): MountedDevice {
  const driver = deviceDriver(inputs);
  const photos = target.photos;
  const handle = mount({
    mount: target.phoneScreen,
    feed: target.feed,
    images: () => photos,
    avoid: inputs.avoid,
    frame: driver.frame,
    onUse: driver.onUse,
    seed: inputs.seeds.phone,
    env: inputs.env,
    zIndex: PHONE_Z_INDEX,
    onError: onFailure,
  });
  driver.setHandle(handle);
  return { handle, model: driver.model };
}
