import { describe, expect, it } from 'vitest';
import { newVisit } from '../../../src/engine';
import {
  modelFrame,
  modelUse,
  startModel,
  type EffectsModel,
} from '../../../src/content/shared/effects-model';
import { readingForSignal } from '../../../src/content/shared/reading';

const FRAME_MS = 16;

describe('startModel', () => {
  it('holds newVisit() and no displayed signal', () => {
    const model = startModel();
    expect(model.antenna.antenna).toEqual(newVisit());
    expect(model.antenna.burst).toBeNull();
    expect(model.displayed).toBeNull();
  });
});

describe('modelFrame', () => {
  it('starts at the live signal on the first frame', () => {
    const frame = modelFrame(startModel(), readingForSignal(30), 500);
    expect(frame.reading).toEqual(readingForSignal(30));
    expect(frame.model.displayed).toEqual({ signal: 30, atMs: 500 });
    expect(frame.showControl).toBe(true);
    expect(frame.idle).toBe(false);
  });

  it('reaches stage 5 about 2000 ms after the live signal jumps from 100 to 0', () => {
    let model: EffectsModel = modelFrame(startModel(), readingForSignal(100), 0).model;
    const live = readingForSignal(0);
    const stages = new Map<number, number>();
    for (let t = FRAME_MS; t <= 2016; t += FRAME_MS) {
      const frame = modelFrame(model, live, t);
      model = frame.model;
      stages.set(t, frame.reading.stage);
    }
    // 50 points per second: still above 0 one frame before 2000 ms, and 0 by the next frame
    // after it (the summed steps may sit one rounding step above 0 at exactly 2000 ms).
    expect(stages.get(1008)).toBe(2);
    expect(stages.get(1984)).toBe(4);
    expect(stages.get(2016)).toBe(5);
  });

  it('is idle with no control when the live and displayed readings are stage 0', () => {
    const frame = modelFrame(startModel(), readingForSignal(90), 0);
    expect(frame.phase).toBe('idle');
    expect(frame.idle).toBe(true);
    expect(frame.showControl).toBe(false);
  });

  it('counts a backwards frame time as no elapsed time', () => {
    const first = modelFrame(startModel(), readingForSignal(100), 1000);
    const back = modelFrame(first.model, readingForSignal(0), 500);
    expect(back.reading.signal).toBe(100);
  });
});

describe('modelUse', () => {
  it('gives stage 0 within 250 ms of a use at stage 4', () => {
    const live = readingForSignal(10);
    let model: EffectsModel = modelFrame(startModel(), live, 0).model;
    let t = 0;
    for (; t < 1000; t += FRAME_MS) {
      model = modelFrame(model, live, t).model;
    }
    expect(readingForSignal(model.displayed?.signal ?? NaN).stage).toBe(4);

    const useAt = 1000;
    model = modelUse(model, useAt);
    let clearAt: number | null = null;
    for (; t < useAt + 2000; t += FRAME_MS) {
      const frame = modelFrame(model, live, t);
      model = frame.model;
      if (t >= useAt) {
        expect(frame.phase).toBe('burst');
        expect(frame.showControl).toBe(true);
      }
      if (frame.reading.stage === 0 && clearAt === null) {
        clearAt = t;
      }
      if (t >= useAt + 250) {
        expect(frame.reading.signal).toBe(100);
      }
    }
    expect(clearAt).not.toBeNull();
    expect((clearAt ?? Infinity) - useAt).toBeLessThanOrEqual(250);
  });

  it('returns the model unchanged for a use during a Burst', () => {
    const used = modelUse(startModel(), 0);
    expect(modelUse(used, 100)).toBe(used);
  });
});
