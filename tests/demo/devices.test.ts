import { describe, expect, it } from 'vitest';
import type {
  PhoneRendererOptions,
  RendererHandle,
  TvRendererOptions,
} from '../../src/content/shared/renderer-types';
import {
  FALLBACK_SEEDS,
  PHONE_Z_INDEX,
  TV_Z_INDEX,
  mountPhone,
  mountTv,
  pickSeeds,
  type DeviceInputs,
} from '../../src/demo/devices';
import { pageModel, type PageView } from '../../src/demo/page-model';
import { FIRST_BURST_MS } from '../../src/engine';
import { fakeEnv } from './fake-env';

// Plain objects stand in for the page's elements: the spies only pass them through.
const tvScreen = { id: 'tv-screen' } as unknown as HTMLElement;
const pictureSlot = { id: 'picture-slot' } as unknown as HTMLElement;
const video = { id: 'video' } as unknown as HTMLVideoElement;
const phoneScreen = { id: 'phone-screen' } as unknown as HTMLElement;
const feed = { id: 'feed' } as unknown as HTMLElement;
const photos = [{ id: 'photo' }] as unknown as HTMLImageElement[];

function view(demoSignal: number): PageView {
  return pageModel({
    demoSignal,
    playback: null,
    calmSwitch: false,
    soundSwitch: false,
    reducedMotion: false,
    mode: 'both',
    picture: 'video',
  });
}

function spyHandle(): RendererHandle & { wakes: number } {
  const handle = {
    wakes: 0,
    wake() {
      handle.wakes += 1;
    },
    destroy() {
      // Nothing to tear down.
    },
  };
  return handle;
}

function setup(signal = 45) {
  const fake = fakeEnv();
  const tvCalls: TvRendererOptions[] = [];
  const phoneCalls: PhoneRendererOptions[] = [];
  const tvHandle = spyHandle();
  const phoneHandle = spyHandle();
  const avoid = () => [];
  const inputs: DeviceInputs = {
    view: () => view(signal),
    env: fake.env,
    seeds: { tv: 11, phone: 22 },
    avoid,
  };
  let tvFailures = 0;
  let phoneFailures = 0;
  const tv = mountTv(
    (options) => {
      tvCalls.push(options);
      return tvHandle;
    },
    { tvScreen, pictureSlot, picture: video },
    inputs,
    () => {
      tvFailures += 1;
    },
  );
  const phone = mountPhone(
    (options) => {
      phoneCalls.push(options);
      return phoneHandle;
    },
    { phoneScreen, feed, photos },
    inputs,
    () => {
      phoneFailures += 1;
    },
  );
  return {
    fake,
    inputs,
    avoid,
    tv,
    phone,
    tvCalls,
    phoneCalls,
    tvHandle,
    phoneHandle,
    failures: () => ({ tv: tvFailures, phone: phoneFailures }),
  };
}

describe('mountTv and mountPhone', () => {
  it('mount each renderer once with the options the design lists', () => {
    const s = setup();
    expect(s.tvCalls).toHaveLength(1);
    expect(s.phoneCalls).toHaveLength(1);
    const tv = s.tvCalls[0];
    const phone = s.phoneCalls[0];
    expect(tv?.mount).toBe(tvScreen);
    expect(tv?.picture).toBe(video);
    expect(tv?.insertAfter).toBe(pictureSlot);
    expect(tv?.avoid).toBe(s.avoid);
    expect(tv?.seed).toBe(11);
    expect(tv?.env).toBe(s.fake.env);
    expect(tv?.zIndex).toBe(TV_Z_INDEX);
    expect(typeof tv?.onError).toBe('function');
    expect(phone?.mount).toBe(phoneScreen);
    expect(phone?.feed).toBe(feed);
    expect(phone?.images(feed)).toBe(photos);
    expect(phone?.avoid).toBe(s.avoid);
    expect(phone?.seed).toBe(22);
    expect(phone?.env).toBe(s.fake.env);
    expect(phone?.zIndex).toBe(PHONE_Z_INDEX);
    expect(phone?.pixelFilter).toBeUndefined();
    expect(phone?.screen).toBeUndefined();
    expect(s.tv.handle).toBe(s.tvHandle);
    expect(s.phone.handle).toBe(s.phoneHandle);
  });

  it('give both renderers the same Live_Reading, Calm_Flag and mute setting', () => {
    const s = setup(30);
    const a = s.tvCalls[0]?.frame(100);
    const b = s.phoneCalls[0]?.frame(100);
    expect(a?.reading).toEqual(b?.reading);
    expect(a?.reading.signal).toBe(30);
    expect(a?.calm).toBe(b?.calm);
    expect(a?.muteSound).toBe(b?.muteSound);
  });

  it('count a use on the TV against the TV model only, with shrinking Bursts', () => {
    const s = setup();
    const phoneBefore = s.phone.model();
    s.tvCalls[0]?.onUse(1000);
    const first = s.tv.model().antenna.burst;
    expect(first).not.toBeNull();
    expect((first?.endMs ?? 0) - (first?.startMs ?? 0)).toBe(FIRST_BURST_MS);
    expect(s.phone.model()).toBe(phoneBefore);
    expect(s.tvHandle.wakes).toBe(1);
    expect(s.phoneHandle.wakes).toBe(0);

    const after = (first?.endMs ?? 0) + 10;
    s.tvCalls[0]?.onUse(after);
    const second = s.tv.model().antenna.burst;
    expect((second?.endMs ?? 0) - (second?.startMs ?? 0)).toBeLessThan(FIRST_BURST_MS);
    expect((second?.endMs ?? 0) - (second?.startMs ?? 0)).toBeGreaterThan(0);
  });

  it('count a use on the phone against the phone model only', () => {
    const s = setup();
    const tvBefore = s.tv.model();
    s.phoneCalls[0]?.onUse(500);
    expect(s.phone.model().antenna.burst?.startMs).toBe(500);
    expect(s.tv.model()).toBe(tvBefore);
    expect(s.phoneHandle.wakes).toBe(1);
    expect(s.tvHandle.wakes).toBe(0);
  });

  it('keep the model each frame returns', () => {
    const s = setup();
    expect(s.tv.model().displayed).toBeNull();
    s.tvCalls[0]?.frame(16);
    expect(s.tv.model().displayed?.atMs).toBe(16);
  });

  it('report a renderer error only to that Device', () => {
    const s = setup();
    s.tvCalls[0]?.onError?.();
    expect(s.failures()).toEqual({ tv: 1, phone: 0 });
    s.phoneCalls[0]?.onError?.();
    expect(s.failures()).toEqual({ tv: 1, phone: 1 });
  });
});

describe('pickSeeds', () => {
  it('uses the two random values, TV first', () => {
    const seeds = pickSeeds({
      getRandomValues(array: Uint32Array) {
        array[0] = 7;
        array[1] = 9;
        return array;
      },
    });
    expect(seeds).toEqual({ tv: 7, phone: 9 });
  });

  it('falls back to 1 and 2 without a working source', () => {
    expect(pickSeeds(undefined)).toEqual(FALLBACK_SEEDS);
    expect(pickSeeds({})).toEqual({ tv: 1, phone: 2 });
    expect(
      pickSeeds({
        getRandomValues() {
          throw new Error('no entropy');
        },
      }),
    ).toEqual({ tv: 1, phone: 2 });
  });
});
