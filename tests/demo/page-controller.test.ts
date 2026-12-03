import { describe, expect, it } from 'vitest';
import type { RendererHandle, TvRendererOptions } from '../../src/content/shared/renderer-types';
import { mountTv } from '../../src/demo/devices';
import { parseOptions, type PageOptions } from '../../src/demo/options';
import type { PageView, PictureKind } from '../../src/demo/page-model';
import { createPageController, type BroadcastPort } from '../../src/demo/page-controller';
import { fakeEnv } from './fake-env';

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

function setup(options: PageOptions = parseOptions(''), withBroadcast = true) {
  const fake = fakeEnv();
  const applied: PageView[] = [];
  const announced: string[] = [];
  const draws: { nowMs: number; calm: boolean }[] = [];
  const muted: boolean[] = [];
  let kind: PictureKind = 'video';
  const broadcast: BroadcastPort = {
    frame: (nowMs, calm) => draws.push({ nowMs, calm }),
    setMuted: (m) => muted.push(m),
    kind: () => kind,
  };
  const tv = spyHandle();
  const phone = spyHandle();
  let steps = 0;
  const controller = createPageController({
    options,
    reducedMotion: false,
    env: fake.env,
    writer: {
      apply: (view) => applied.push(view),
      announce: (text) => announced.push(text),
    },
    broadcast: withBroadcast ? broadcast : null,
    handles: () => [tv, phone],
    requestStep: () => {
      steps += 1;
    },
  });
  return {
    fake,
    controller,
    applied,
    announced,
    draws,
    muted,
    tv,
    phone,
    setKind: (next: PictureKind) => {
      kind = next;
    },
    requests: () => steps,
  };
}

describe('createPageController', () => {
  it('opens at the Opening_Signal with no Playback when the URL gives no signal', () => {
    const s = setup();
    const view = s.controller.viewFor(0);
    expect(view.shownSignal).toBe(45);
    expect(view.stageName).toBe('Poor');
    expect(s.controller.state().playback).toBeNull();
    expect(s.controller.state().soundSwitch).toBe(false);
  });

  it('opens at the URL signal with no Playback (Requirement 6.12)', () => {
    const s = setup(parseOptions('?signal=30&calm=1'));
    const view = s.controller.viewFor(0);
    expect(view.liveReading.signal).toBe(30);
    expect(view.calm).toBe(true);
    expect(s.controller.state().playback).toBeNull();
  });

  it('computes one view per timestamp and steps the clock once', () => {
    const s = setup();
    s.controller.onDecay();
    s.controller.viewFor(0);
    const a = s.controller.viewFor(100);
    const b = s.controller.viewFor(100);
    expect(b).toBe(a);
    expect(s.controller.clockMs()).toBe(100);
  });

  it('starts the Playback at 100 and stops it keeping the value', () => {
    const s = setup();
    s.controller.onDecay();
    expect(s.controller.viewFor(0).shownSignal).toBe(100);
    expect(s.controller.viewFor(0).decayLabel).toBe('Stop');
    for (let t = 16; t <= 5000; t += 16) s.controller.viewFor(t);
    const during = s.controller.state().demoSignal;
    expect(during).toBeLessThan(100);
    s.controller.onDecay();
    expect(s.controller.state().playback).toBeNull();
    expect(s.controller.state().demoSignal).toBe(during);
    expect(s.controller.viewFor(5100).decayLabel).toBe('Watch it decay');
    expect(s.requests()).toBeGreaterThanOrEqual(2);
  });

  it('ends the Playback on slider input and keeps the slider value', () => {
    const s = setup();
    s.controller.onDecay();
    for (let t = 0; t <= 1000; t += 16) s.controller.viewFor(t);
    s.controller.onSlider(62);
    expect(s.controller.state().playback).toBeNull();
    expect(s.controller.viewFor(1100).shownSignal).toBe(62);
  });

  it('runs the whole Playback in 133 000 ms of visible frames and ends at 100', () => {
    const s = setup();
    s.controller.onDecay();
    const phases = new Set<string>();
    for (let t = 0; t <= 134_000; t += 250) {
      s.controller.step(t);
      const phase = s.controller.state().playback;
      if (phase !== null) phases.add(phase);
    }
    expect([...phases]).toEqual(['drain', 'hold', 'refill']);
    const last = s.applied[s.applied.length - 1];
    expect(s.controller.state().playback).toBeNull();
    expect(last?.shownSignal).toBe(100);
    expect(last?.decayLabel).toBe('Watch it decay');
    expect(last?.playbackStatus).toBe('Drag the signal, or watch it decay.');
  });

  it('does not advance the Playback while hidden', () => {
    const s = setup();
    s.controller.onDecay();
    s.controller.viewFor(0);
    s.controller.viewFor(200);
    const before = s.controller.clockMs();
    s.fake.setVisible(false);
    s.controller.onHidden();
    for (let t = 216; t < 10_000; t += 16) s.controller.viewFor(t);
    expect(s.controller.clockMs()).toBe(before);
    s.fake.setVisible(true);
    s.controller.viewFor(10_000);
    expect(s.controller.clockMs()).toBe(before);
    s.controller.viewFor(10_016);
    expect(s.controller.clockMs()).toBe(before + 16);
  });

  it('leaves the Playback alone on the switches and on a renderer use', () => {
    const s = setup();
    s.controller.onDecay();
    for (let t = 0; t <= 2000; t += 16) s.controller.viewFor(t);
    const before = s.controller.state();
    s.controller.onCalm(true);
    s.controller.onSound(true);
    s.controller.onReducedMotion(true);
    expect(s.controller.state().playback).toBe(before.playback);
    expect(s.controller.state().demoSignal).toBe(before.demoSignal);
    expect(s.controller.clockMs()).toBe(2000);

    const calls: TvRendererOptions[] = [];
    mountTv(
      (options) => {
        calls.push(options);
        return spyHandle();
      },
      { tvScreen: {} as HTMLElement, pictureSlot: null, picture: null },
      {
        view: (t) => s.controller.viewFor(t),
        env: s.fake.env,
        seeds: { tv: 1, phone: 2 },
        avoid: () => [],
      },
      () => undefined,
    );
    calls[0]?.onUse(2000);
    expect(s.controller.state().playback).toBe(before.playback);
    expect(s.controller.state().demoSignal).toBe(before.demoSignal);
  });

  it('wakes both renderers when the Live_Reading, Calm_Flag or sound changes', () => {
    const s = setup(parseOptions('?signal=50'));
    s.controller.step(0);
    const wakes = (): [number, number] => [s.tv.wakes, s.phone.wakes];
    const start = wakes();
    s.controller.step(16);
    expect(wakes()).toEqual(start);

    s.controller.onSlider(20);
    s.controller.step(32);
    expect(wakes()).toEqual([start[0] + 1, start[1] + 1]);

    s.controller.onCalm(true);
    s.controller.step(48);
    expect(wakes()).toEqual([start[0] + 2, start[1] + 2]);

    s.controller.onSound(true);
    s.controller.step(64);
    expect(wakes()).toEqual([start[0] + 3, start[1] + 3]);
    expect(s.muted[s.muted.length - 1]).toBe(false);
  });

  it('announces the opening stage on the first step', () => {
    const s = setup();
    s.controller.step(0);
    expect(s.announced).toEqual(['Stage: Poor']);
  });

  it('draws the Broadcast with the Calm_Flag and keeps running while it exists', () => {
    const s = setup(parseOptions('?calm=1'));
    expect(s.controller.step(0)).toBe(true);
    expect(s.draws[0]).toEqual({ nowMs: 0, calm: true });
    expect(s.muted[0]).toBe(true);
  });

  it('goes idle without a Broadcast once the announcer has caught up', () => {
    const s = setup(parseOptions('?mode=phone'), false);
    expect(s.controller.step(0)).toBe(false);
  });

  it('disables sound with the canvas note once the canvas is the picture', () => {
    const s = setup();
    s.setKind('canvas');
    const view = s.controller.viewFor(0);
    expect(view.soundDisabled).toBe(true);
    expect(view.soundNote).toBe('Sound needs a browser that can stream a canvas.');
  });
});
