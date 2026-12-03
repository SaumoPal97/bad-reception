import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  PHONE_WINDOW_MAX_HEIGHT,
  PHONE_WINDOW_MIN_HEIGHT,
  PHONE_WINDOW_WIDTH,
} from '../../src/background/phone-window';
import { STATE_KEY, startWorker } from '../../src/background/worker';
import { fakePlatform, type PopupWindowInfo, type Sender } from '../../src/platform';
import { PROPERTY_RUNS } from '../engine/arbitraries';

const TAB_IDS = [1, 2, 3] as const;
const START_WINDOW = 1;
const MISSING_WINDOW = 99_999;
const WINDOW_TYPES = ['normal', 'popup', 'app', 'panel', 'devtools'] as const;

/** What the tab's window is when its request is handled. */
type WindowSetup =
  | { readonly kind: 'as-is' }
  | { readonly kind: 'type'; readonly type: (typeof WINDOW_TYPES)[number] }
  | { readonly kind: 'missing' }
  | { readonly kind: 'get-fails' }
  | { readonly kind: 'create-fails' };

interface Step {
  readonly tabId: number;
  readonly setup: WindowSetup;
  readonly wellFormed: boolean;
  readonly availHeight: number;
}

const setupArb: fc.Arbitrary<WindowSetup> = fc.oneof(
  { arbitrary: fc.constant<WindowSetup>({ kind: 'as-is' }), weight: 4 },
  {
    arbitrary: fc
      .constantFrom(...WINDOW_TYPES)
      .map((type): WindowSetup => ({ kind: 'type', type })),
    weight: 4,
  },
  { arbitrary: fc.constant<WindowSetup>({ kind: 'missing' }), weight: 1 },
  { arbitrary: fc.constant<WindowSetup>({ kind: 'get-fails' }), weight: 1 },
  { arbitrary: fc.constant<WindowSetup>({ kind: 'create-fails' }), weight: 1 },
);

const stepArb: fc.Arbitrary<Step> = fc.record({
  tabId: fc.constantFrom(...TAB_IDS),
  setup: setupArb,
  wellFormed: fc.oneof({ arbitrary: fc.constant(true), weight: 4 }, fc.constant(false)),
  availHeight: fc.oneof(
    fc.constantFrom(0, 599, 600, 758, 900, 901, 1440),
    fc.double({ min: -1e4, max: 1e4, noNaN: true }),
  ),
});

const URLS = ['https://www.instagram.com/', 'https://x.com/home', 'https://twitter.com/x'];

interface Handled {
  readonly step: Step;
  /** The window type the worker saw, or null when it could not read one. */
  readonly seen: string | null;
  /** True when the move was set up to fail. */
  readonly createFails: boolean;
  readonly created: readonly PopupWindowInfo[];
  readonly response: unknown;
}

describe('Feature: device-frame, Property 10: The worker moves only out of a normal window, once per request', () => {
  it('moves only tabs whose window is normal, once per request, and writes nothing', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(stepArb, { maxLength: 25 }), async (steps) => {
        const platform = fakePlatform({ nowMs: 1_700_000_000_000 });
        const windows = platform.windows;
        windows.setWindow(START_WINDOW, 'normal');
        for (const tabId of TAB_IDS) windows.setTab(tabId, START_WINDOW);
        const writes: unknown[] = [];
        platform.storage.onChanged((area, changes) => writes.push({ area, changes }));
        startWorker(platform);

        const handled: Handled[] = [];
        for (const [index, step] of steps.entries()) {
          let windowId = windows.windowOfTab(step.tabId) ?? START_WINDOW;
          if (step.setup.kind === 'type') windows.setWindow(windowId, step.setup.type);
          if (step.setup.kind === 'missing') windowId = MISSING_WINDOW;
          const type = windows.typeOf(windowId) ?? null;
          // Failures are armed only where the worker will make that call, so none leaks on.
          const getFails = step.setup.kind === 'get-fails' && step.wellFormed;
          const createFails =
            step.setup.kind === 'create-fails' && step.wellFormed && type === 'normal';
          if (getFails) windows.failNextGet();
          if (createFails) windows.failNextCreate();
          const seen = getFails ? null : type;

          const sender: Sender = {
            id: platform.runtime.id,
            tab: { id: step.tabId, windowId },
            frameId: 0,
            url: URLS[index % URLS.length] ?? 'https://x.com/',
          };
          const message = step.wellFormed
            ? { type: 'phone-window', availHeight: step.availHeight }
            : { type: 'phone-window', availHeight: String(step.availHeight) };
          const before = windows.created.length;
          const response = await platform.runtime.deliver(message, sender);
          handled.push({
            step,
            seen,
            createFails,
            created: windows.created.slice(before),
            response,
          });
        }

        const lastNormalRequest = new Map<number, number>();
        const lastMove = new Map<number, number>();
        handled.forEach(({ step, seen, createFails, created, response }, index) => {
          if (step.wellFormed && seen === 'normal') {
            lastNormalRequest.set(step.tabId, index);
            expect(created).toHaveLength(1);
          }
          // At most one move per request, and only for a well-formed one out of a normal window.
          expect(created.length).toBeLessThanOrEqual(1);
          if (created.length === 1) {
            expect(step.wellFormed).toBe(true);
            expect(seen).toBe('normal');
            const info = created[0];
            expect(info?.tabId).toBe(step.tabId);
            expect(info?.type).toBe('popup');
            expect(info?.width).toBe(PHONE_WINDOW_WIDTH);
            expect(info?.focused).toBe(true);
            expect(info?.height).toBeGreaterThanOrEqual(PHONE_WINDOW_MIN_HEIGHT);
            expect(info?.height).toBeLessThanOrEqual(PHONE_WINDOW_MAX_HEIGHT);
            expect(Number.isInteger(info?.height)).toBe(true);
            // Never twice in a row for one tab without a new request from a normal window.
            const previous = lastMove.get(step.tabId);
            if (previous !== undefined) {
              expect(lastNormalRequest.get(step.tabId)).toBeGreaterThan(previous);
            }
            lastMove.set(step.tabId, index);
          }
          if (step.wellFormed) {
            const moved = created.length === 1 && !createFails;
            expect(response).toEqual({ ok: true, moved });
          } else {
            expect(response).toEqual({ ok: false });
            expect(created).toEqual([]);
          }
        });

        expect(writes).toEqual([]);
        expect(await platform.storage.get(STATE_KEY)).toBeUndefined();
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });
});
