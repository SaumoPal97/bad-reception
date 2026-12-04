import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BADGE_COLOURS, badgeFor } from '../../src/background/badge';
import { freshState, stageForSignal, type StoredState } from '../../src/engine';
import { displayedSignal } from '../../src/popup/text';
import { PROPERTY_RUNS, signalArb, storedStateArb } from '../engine/arbitraries';

const TITLE_PATTERN =
  /^Bad Reception: signal (\d{1,3}) of 100, (Clear|Weak|Poor|Bad|Failing|Off-air)$/;

/** Valid states, with the signal drawn often near 0, 1 and the stage bounds. */
const stateArb: fc.Arbitrary<StoredState> = fc.oneof(
  storedStateArb,
  fc
    .tuple(
      storedStateArb,
      fc.oneof(
        signalArb,
        fc.constantFrom(0, 5e-324, 1e-9, 0.5, 0.999999, 1, 1.5, 99.5, 99.999999, 100),
      ),
    )
    .map(([state, signal]) => ({ ...state, signal })),
);

describe('Feature: extension-shell, Property 15: The toolbar badge shows the popup number and the stage', () => {
  it('reads OFF exactly at 0 and otherwise the popup number in 1 to 3 characters', () => {
    fc.assert(
      fc.property(stateArb, (state) => {
        const badge = badgeFor(state);
        const shown = displayedSignal(state.signal);
        if (state.signal === 0) {
          expect(badge.text).toBe('OFF');
        } else {
          expect(badge.text).not.toBe('OFF');
          expect(badge.text).toBe(String(shown));
          expect(badge.text).toMatch(/^(100|[1-9]\d?)$/);
          expect(badge.text.length).toBeGreaterThanOrEqual(1);
          expect(badge.text.length).toBeLessThanOrEqual(3);
        }
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('colours the badge by stage only', () => {
    fc.assert(
      fc.property(stateArb, stateArb, (a, b) => {
        const stageA = stageForSignal(a.signal);
        const stageB = stageForSignal(b.signal);
        expect(badgeFor(a).colour).toBe(BADGE_COLOURS[stageA]);
        if (stageA === stageB) expect(badgeFor(a).colour).toBe(badgeFor(b).colour);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('puts the same number in the title as on the badge', () => {
    fc.assert(
      fc.property(stateArb, (state) => {
        const badge = badgeFor(state);
        const match = TITLE_PATTERN.exec(badge.title);
        expect(match).not.toBeNull();
        const titleNumber = match?.[1] ?? '';
        expect(titleNumber).toBe(String(displayedSignal(state.signal)));
        expect(badge.text === 'OFF' ? '0' : badge.text).toBe(titleNumber);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('does not change the state it reads', () => {
    fc.assert(
      fc.property(stateArb, (state) => {
        const before = structuredClone(state);
        badgeFor(state);
        expect(state).toEqual(before);
      }),
      { numRuns: PROPERTY_RUNS },
    );
  });

  it('gives the fresh state the full-signal badge', () => {
    expect(badgeFor(freshState(0)).text).toBe('100');
  });
});
