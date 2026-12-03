import { describe, expect, it } from 'vitest';
import { reduceEvent } from '../../../src/background/events';
import { validateMessage } from '../../../src/background/messages';
import { buildReading } from '../../../src/content/shared/reading';
import { freshState, repairState, settle } from '../../../src/engine';

// The pure modules run in plain Node with no DOM or Chrome (Requirement 19.5).

const T0 = 1_700_000_000_000;

describe('pure modules in plain Node', () => {
  it('runs without a DOM or Chrome', () => {
    expect('chrome' in globalThis).toBe(false);
    expect('document' in globalThis).toBe(false);
    expect('window' in globalThis).toBe(false);
  });

  it('calls each pure module once with simple inputs', () => {
    const state = repairState(undefined, T0);
    expect(state).toEqual(freshState(T0));

    const settled = settle(state, T0 + 60_000);
    expect(settled.signal).toBe(100);
    expect(settled.settledAtMs).toBe(T0 + 60_000);

    const event = validateMessage(
      { type: 'report', intent: 'passive', visible: true },
      { tab: { id: 7 }, frameId: 0 },
      'extension-id',
    );
    expect(event).toEqual({ kind: 'report', tabId: 7, intent: 'passive', visible: true });
    if (event === null) {
      return;
    }

    const result = reduceEvent(settled, event, T0 + 60_000);
    expect(result.state.tabs['7']).toEqual({ context: 'passive', lastReportMs: T0 + 60_000 });
    expect(result.response).toEqual({ ok: true, state: result.state });

    // 15 s of passive viewing, inside the 25 s stale limit: 4 per minute drains 1.
    const reading = buildReading(result.state, T0 + 75_000);
    expect(reading.signal).toBeCloseTo(99, 9);
    expect(reading.stage).toBe(0);
    expect(reading.stageProgress).toBeCloseTo(0.05, 9);
  });
});
