import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { AntennaPhase } from '../../../src/content/shared/antenna-controller';
import {
  FILTERED_EVENTS,
  LAMP_MIN,
  deviceView,
  lampLevel,
  planPause,
  planResume,
  preventsEvent,
  preventsKey,
  swallowsEvent,
  type DeviceInput,
  type MediaFacts,
} from '../../../src/content/shared/off-air';
import { readingForSignal, type SignalReading } from '../../../src/content/shared/reading';
import { PROPERTY_RUNS } from '../arbitraries';

const phaseArb: fc.Arbitrary<AntennaPhase> = fc.constantFrom('idle', 'burst', 'ease');

/** Raw Displayed_Signal values, with the edges around 0 over-represented. */
const rawSignalArb = fc.oneof(
  fc.constantFrom(0, -0, Number.MIN_VALUE, 1e-12, 0.5, 1, 100, Number.NaN),
  fc.constantFrom(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1e-9),
  fc.double({ min: 0, max: 100, noNaN: true }),
);

/** A reading whose signal is exactly the raw value (the stage comes from the clamped one). */
function readingOf(raw: number): SignalReading {
  return { ...readingForSignal(raw), signal: raw };
}

const inputArb: fc.Arbitrary<{ input: DeviceInput; calm: boolean }> = fc.record({
  input: fc.record({
    reading: rawSignalArb.map(readingOf),
    phase: phaseArb,
    showControl: fc.boolean(),
    blockEnabled: fc.boolean(),
  }),
  calm: fc.boolean(),
});

describe('Feature: device-frame, Property 2: Blocked exactly at a displayed zero with no Burst', () => {
  it('blocks exactly when the block is on, no Burst runs and the signal is exactly 0', () => {
    fc.assert(
      fc.property(inputArb, ({ input, calm }) => {
        const view = deviceView(input);
        const expected =
          input.blockEnabled && input.phase !== 'burst' && input.reading.signal === 0;
        expect(view.blocked).toBe(expected);
        // The calm flag is not an input: calm mode and normal mode get the same answer.
        const calmCopy: DeviceInput & { calm: boolean } = { ...input, calm };
        expect(deviceView(calmCopy).blocked).toBe(expected);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

const eventTypeArb = fc.oneof(fc.constantFrom(...FILTERED_EVENTS), fc.string());
const keyArb = fc.oneof(
  fc.constantFrom('Tab', 'Escape', 'Enter', ' ', 'ArrowUp', 'PageDown', 'Home', 'F1', 'F24', 'a'),
  fc.string({ maxLength: 6 }),
);

describe('Feature: device-frame, Property 3: The cover and the Input_Filter follow the block', () => {
  it('covers fully and swallows every non-own event only while blocked', () => {
    fc.assert(
      fc.property(
        inputArb,
        eventTypeArb,
        fc.boolean(),
        keyArb,
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        ({ input }, type, own, key, ctrlKey, altKey, metaKey) => {
          const view = deviceView(input);
          // Defaults are only ever prevented for events the filter listens to.
          if (preventsEvent(type)) expect(FILTERED_EVENTS).toContain(type);
          if (view.blocked) {
            expect(view.coverOpacity).toBe(1);
            expect(swallowsEvent(true, own)).toBe(!own);
          } else {
            expect(view.coverOpacity).toBe(0);
            expect(swallowsEvent(false, own)).toBe(false);
          }
          const prevented = preventsKey({ key, ctrlKey, altKey, metaKey });
          if (ctrlKey || altKey || metaKey || key === 'Tab' || key === 'Escape') {
            expect(prevented).toBe(false);
          }
          if (/^F([1-9]|1[0-9]|2[0-4])$/.test(key)) expect(prevented).toBe(false);
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

interface MediaModel {
  paused: boolean;
  ended: boolean;
  connected: boolean;
}

/** A page step while blocked: the page plays, pauses or ends an element, or removes it. */
const pageStepArb = fc.record({
  index: fc.nat({ max: 7 }),
  action: fc.constantFrom('play', 'pause', 'end', 'remove'),
});

describe('Feature: device-frame, Property 4: Pausing and resuming media is exact', () => {
  it('pauses only playing elements and resumes only those it paused, each once', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ paused: fc.boolean(), ended: fc.boolean() }), { maxLength: 8 }),
        fc.array(pageStepArb, { maxLength: 12 }),
        (start, steps) => {
          const media: MediaModel[] = start.map((s) => ({ ...s, connected: true }));
          const ids = media.map((_, i) => i);
          const pausedByUs = new Set<number>();
          let ledger: readonly number[] = [];

          const sweep = (): void => {
            const entries = ids
              .filter((i) => media[i]?.connected === true)
              .map((i): readonly [number, MediaFacts] => {
                const m = media[i] as MediaModel;
                return [i, { paused: m.paused, ended: m.ended }];
              });
            const plan = planPause(entries, ledger);
            expect(new Set(plan.pause).size).toBe(plan.pause.length);
            for (const i of plan.pause) {
              const m = media[i] as MediaModel;
              expect(m.paused || m.ended).toBe(false);
              m.paused = true;
              pausedByUs.add(i);
            }
            expect(new Set(plan.ledger).size).toBe(plan.ledger.length);
            for (const i of ledger) expect(plan.ledger).toContain(i);
            ledger = plan.ledger;
          };

          sweep();
          for (const step of steps) {
            const m = media[step.index];
            if (m === undefined) continue;
            if (step.action === 'play') {
              m.paused = false;
              m.ended = false;
            } else if (step.action === 'pause') m.paused = true;
            else if (step.action === 'end') m.ended = true;
            else m.connected = false;
            sweep();
          }

          for (const i of ledger) expect(pausedByUs.has(i)).toBe(true);
          const resumed = planResume(ledger, (i) => {
            const m = media[i];
            return m === undefined || !m.connected ? null : { paused: m.paused, ended: m.ended };
          });
          expect(new Set(resumed).size).toBe(resumed.length);
          for (const i of resumed) {
            expect(pausedByUs.has(i)).toBe(true);
            const m = media[i] as MediaModel;
            expect(m.connected && m.paused && !m.ended).toBe(true);
          }
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});

describe('Feature: device-frame, Property 5: The frame is always there and its lamp dims with the signal', () => {
  it('draws the frame at every signal and never brightens the lamp as the signal falls', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0, max: 100, noNaN: true }),
        fc.double({ min: 0, max: 100, noNaN: true }),
        phaseArb,
        fc.boolean(),
        fc.boolean(),
        (x, y, phase, showControl, blockEnabled) => {
          const a = Math.min(x, y);
          const b = Math.max(x, y);
          for (const s of [a, b]) {
            const reading = readingForSignal(s);
            const view = deviceView({ reading, phase, showControl, blockEnabled });
            expect(view.frame).toBe(true);
            expect(view.bars).toBe(5 - reading.stage);
            expect(view.lamp).toBeGreaterThanOrEqual(LAMP_MIN);
            expect(view.lamp).toBeLessThanOrEqual(1);
          }
          expect(lampLevel(a)).toBeLessThanOrEqual(lampLevel(b));
        },
      ),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
