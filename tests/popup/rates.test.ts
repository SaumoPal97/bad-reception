import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { freshState, type RateOverrides, type StoredState } from '../../src/engine';
import { fakePlatform } from '../../src/platform';
import { RATES_INVALID_TEXT, startController, type PageEnv } from '../../src/popup/controller';
import type { BoundPage, PageHandlers, RatesView } from '../../src/popup/page';
import {
  AT_LEAST_ZERO_MESSAGE,
  BONUS_RANGE_MESSAGE,
  NOT_A_NUMBER_MESSAGE,
  PASSIVE_FASTER_MESSAGE,
  RATE_FIELDS,
  UNREADABLE_TEXT,
  planRates,
  rateTextsFor,
  resetRates,
  type RateTexts,
} from '../../src/popup/rates';
import { stripComments } from '../source-scan';

const EMPTY: RateTexts = {
  passiveDrainPerMinute: '',
  intentionalDrainPerMinute: '',
  awayRefillPerMinute: '',
  focusBonus: '',
};

function texts(partial: Partial<RateTexts>): RateTexts {
  return { ...EMPTY, ...partial };
}

function messageOf(plan: ReturnType<typeof planRates>, key: keyof RateTexts): string | null {
  return plan.fields.find((f) => f.key === key)?.message ?? null;
}

describe('RATE_FIELDS', () => {
  it('shows the engine defaults as placeholders, in display order', () => {
    expect(RATE_FIELDS.map((f) => [f.key, f.placeholder])).toEqual([
      ['passiveDrainPerMinute', '4'],
      ['intentionalDrainPerMinute', '1.5'],
      ['awayRefillPerMinute', '1'],
      ['focusBonus', '40'],
    ]);
    expect(RATE_FIELDS.map((f) => f.label)).toEqual([
      'Passive drain per minute',
      'Intentional drain per minute',
      'Refill while away per minute',
      'Focus bonus',
    ]);
  });
});

describe('planRates', () => {
  it('sends empty overrides when every field is empty', () => {
    expect(planRates({}, EMPTY).send).toEqual({});
  });

  it('sends typed values and keeps stored fields it does not edit', () => {
    const plan = planRates(
      { demoMultiplier: 30, passiveDrainPerMinute: 9 },
      texts({ passiveDrainPerMinute: ' 6 ', focusBonus: '25' }),
    );
    expect(plan.send).toEqual({ demoMultiplier: 30, passiveDrainPerMinute: 6, focusBonus: 25 });
    expect(plan.fields.every((f) => !f.invalid)).toBe(true);
  });

  it('marks each kind of bad field with a plain message and sends nothing', () => {
    const refill = (text: string): string | null =>
      messageOf(planRates({}, texts({ awayRefillPerMinute: text })), 'awayRefillPerMinute');
    expect(refill('abc')).toBe(NOT_A_NUMBER_MESSAGE);
    expect(refill(UNREADABLE_TEXT)).toBe(NOT_A_NUMBER_MESSAGE);
    expect(refill('-1')).toBe(AT_LEAST_ZERO_MESSAGE);
    const bonus = planRates({}, texts({ focusBonus: '101' }));
    expect(messageOf(bonus, 'focusBonus')).toBe(BONUS_RANGE_MESSAGE);
    expect(bonus.send).toBeNull();
  });

  it('requires passive to drain faster than intentional, defaults included', () => {
    const equal = planRates(
      {},
      texts({ passiveDrainPerMinute: '2', intentionalDrainPerMinute: '2' }),
    );
    expect(messageOf(equal, 'passiveDrainPerMinute')).toBe(PASSIVE_FASTER_MESSAGE);
    expect(equal.send).toBeNull();
    // Empty passive means the default 4, which 5 is not below.
    const overDefault = planRates({}, texts({ intentionalDrainPerMinute: '5' }));
    expect(messageOf(overDefault, 'passiveDrainPerMinute')).toBe(PASSIVE_FASTER_MESSAGE);
    expect(overDefault.send).toBeNull();
    expect(planRates({}, texts({ intentionalDrainPerMinute: '3.9' })).send).toEqual({
      intentionalDrainPerMinute: 3.9,
    });
  });

  it('fills the fields from the stored overrides', () => {
    expect(rateTextsFor({ passiveDrainPerMinute: 6, demoMultiplier: 2 })).toEqual(
      texts({ passiveDrainPerMinute: '6' }),
    );
    expect(resetRates()).toEqual({});
  });

  it('is a pure module', () => {
    const source = stripComments(readFileSync('src/popup/rates.ts', 'utf8'));
    for (const word of ['chrome.', 'window', 'document', 'Date.now', 'Math.random', 'setTimeout']) {
      expect(source.includes(word), word).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------------------
// The controller with the Fakes
// ---------------------------------------------------------------------------------------

const T0 = 1_700_000_000_000;

function stateWith(rateOverrides: RateOverrides): StoredState {
  const fresh = freshState(T0);
  return { ...fresh, settings: { ...fresh.settings, rateOverrides } };
}

interface Harness {
  readonly platform: ReturnType<typeof fakePlatform>;
  readonly views: RatesView[];
  readonly statuses: (string | null)[];
  handlers(): PageHandlers;
  updates(): unknown[];
}

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function start(
  stored: StoredState | undefined,
  beforeStart: (platform: ReturnType<typeof fakePlatform>) => void = () => undefined,
): Promise<Harness> {
  const platform = fakePlatform({ nowMs: T0 });
  if (stored !== undefined) await platform.storage.set('state', stored);
  beforeStart(platform);
  platform.runtime.respondWith((message) => ({ ok: true, state: stored, echo: message }));
  const views: RatesView[] = [];
  const statuses: (string | null)[] = [];
  let registered: PageHandlers | null = null;
  const page: BoundPage = {
    apply: () => undefined,
    announce: () => undefined,
    status: (text) => statuses.push(text),
    on: (h) => {
      registered = h;
    },
    setCalm: () => undefined,
    applyRates: (view) => views.push(view),
  };
  const env: PageEnv = {
    setInterval: () => 1,
    clearInterval: () => undefined,
    prefersReducedMotion: () => false,
    onReducedMotionChange: () => () => undefined,
    page,
  };
  startController(platform, env);
  await settle();
  return {
    platform,
    views,
    statuses,
    handlers: () => {
      if (registered === null) throw new Error('no handlers');
      return registered;
    },
    updates: () =>
      platform.runtime.sent.filter(
        (m) =>
          typeof m === 'object' &&
          m !== null &&
          (m as { type?: unknown }).type === 'update-settings',
      ),
  };
}

describe('Popup_Controller rates', () => {
  it('fills the fields from storage once loaded, with the controls enabled', async () => {
    const h = await start(stateWith({ passiveDrainPerMinute: 6 }));
    const last = h.views.at(-1);
    expect(last?.disabled).toBe(false);
    expect(last?.fill).toBe(true);
    expect(last?.fields.map((f) => f.text)).toEqual(['6', '', '', '']);
  });

  it('saves valid rates as one update-settings with only rateOverrides', async () => {
    const h = await start(stateWith({ demoMultiplier: 30 }));
    h.handlers().onRatesSave?.(texts({ passiveDrainPerMinute: '5', focusBonus: '30' }));
    await settle();
    expect(h.updates()).toEqual([
      {
        type: 'update-settings',
        settings: {
          rateOverrides: { demoMultiplier: 30, passiveDrainPerMinute: 5, focusBonus: 30 },
        },
      },
    ]);
  });

  it('sends nothing for invalid rates and says so on the Status_Line', async () => {
    const h = await start(stateWith({}));
    h.handlers().onRatesSave?.(
      texts({ passiveDrainPerMinute: '1', intentionalDrainPerMinute: '2' }),
    );
    await settle();
    expect(h.updates()).toEqual([]);
    expect(h.statuses.at(-1)).toBe(RATES_INVALID_TEXT);
    const last = h.views.at(-1);
    expect(last?.fill).toBe(false);
    expect(last?.fields[0]?.invalid).toBe(true);
    expect(last?.fields[0]?.message).toBe(PASSIVE_FASTER_MESSAGE);
  });

  it('keeps typed text while editing and resets to empty overrides', async () => {
    const h = await start(stateWith({ passiveDrainPerMinute: 6 }));
    h.handlers().onRatesInput?.(texts({ passiveDrainPerMinute: '7' }));
    expect(h.views.at(-1)?.fill).toBe(false);
    expect(h.views.at(-1)?.fields[0]?.text).toBe('7');
    h.handlers().onRatesReset?.();
    await settle();
    expect(h.updates()).toEqual([{ type: 'update-settings', settings: { rateOverrides: {} } }]);
  });

  it('sends nothing before the first read', async () => {
    const h = await start(stateWith({}), (platform) => platform.storage.failNextRead());
    expect(h.views.at(-1)?.disabled).toBe(true);
    h.handlers().onRatesSave?.(texts({ passiveDrainPerMinute: '5' }));
    h.handlers().onRatesReset?.();
    await settle();
    expect(h.updates()).toEqual([]);
  });
});
