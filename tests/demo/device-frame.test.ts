import { describe, expect, it } from 'vitest';
import { modelFrame, modelUse, startModel } from '../../src/content/shared/effects-model';
import { deviceFrame } from '../../src/demo/device-frame';
import { pageModel, type PageState } from '../../src/demo/page-model';

const BASE: PageState = {
  demoSignal: 45,
  playback: null,
  calmSwitch: false,
  soundSwitch: false,
  reducedMotion: false,
  mode: 'both',
  picture: 'video',
};

describe('deviceFrame', () => {
  it('gives two fresh models the same stage, Calm_Flag and mute setting from one view', () => {
    for (const changes of [
      {},
      { demoSignal: 0, calmSwitch: true },
      { demoSignal: 100, soundSwitch: true },
      { demoSignal: 12.5, reducedMotion: true, picture: 'canvas' as const },
    ]) {
      const view = pageModel({ ...BASE, ...changes });
      const tv = deviceFrame(startModel(), view, 1000);
      const phone = deviceFrame(startModel(), view, 1000);
      expect(tv.input.reading.stage).toBe(view.liveReading.stage);
      expect(phone.input.reading.stage).toBe(tv.input.reading.stage);
      expect(tv.input.calm).toBe(view.calm);
      expect(phone.input.calm).toBe(tv.input.calm);
      expect(tv.input.muteSound).toBe(view.muteSound);
      expect(phone.input.muteSound).toBe(tv.input.muteSound);
    }
  });

  it('returns the model and the reading, showControl and idle that modelFrame returns', () => {
    const view = pageModel({ ...BASE, demoSignal: 30, calmSwitch: true });
    const first = deviceFrame(startModel(), view, 500);
    const used = modelUse(first.model, 600);
    for (const model of [startModel(), first.model, used]) {
      const out = modelFrame(model, view.liveReading, 700);
      const result = deviceFrame(model, view, 700);
      expect(result.model).toEqual(out.model);
      expect(result.model.antenna).toBe(model.antenna);
      expect(result.input).toEqual({
        reading: out.reading,
        showControl: out.showControl,
        idle: out.idle,
        calm: view.calm,
        muteSound: view.muteSound,
      });
    }
  });

  it('gives an idle input at stage 0 on a fresh model', () => {
    const view = pageModel({ ...BASE, demoSignal: 100 });
    const result = deviceFrame(startModel(), view, 0);
    expect(result.input.reading.stage).toBe(0);
    expect(result.input.idle).toBe(true);
    expect(result.input.showControl).toBe(false);
  });

  it('never mutates its inputs', () => {
    const view = Object.freeze(pageModel(BASE));
    const model = Object.freeze(deviceFrame(startModel(), view, 100).model);
    const before = JSON.stringify(model);
    expect(() => deviceFrame(model, view, 200)).not.toThrow();
    expect(JSON.stringify(model)).toBe(before);
  });
});
