import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  abandonFocusSession,
  completeFocusSession,
  startFocusSession,
} from '../../src/engine/focus';
import { sanitiseSignal } from '../../src/engine/sanitise';
import { PROPERTY_RUNS, anySignalArb, validConfigArb } from './arbitraries';

const runs = { numRuns: PROPERTY_RUNS };
const startArb = fc.double({ min: 0, max: 1e13, noNaN: true });
const extraArb = fc.double({ min: 0, max: 1e10, noNaN: true });

describe('focus session properties', () => {
  // Feature: signal-engine, Property 13: Abandoned focus session changes nothing
  // Validates: Requirements 6.4, 6.5, 6.6
  it('Property 13: an abandoned focus session changes nothing', () => {
    fc.assert(
      fc.property(anySignalArb, startArb, extraArb, validConfigArb, (signal, start, extra, config) => {
        const session = startFocusSession(start, config);
        const abandoned = abandonFocusSession(session, signal);
        expect(abandoned.session.status).toBe('abandoned');
        expect(abandoned.signal).toBe(sanitiseSignal(signal));

        const later = start + session.lengthMs + extra;
        const completed = completeFocusSession(abandoned.session, abandoned.signal, later, config);
        expect(completed.session.status).toBe('abandoned');
        expect(completed.signal).toBe(sanitiseSignal(signal));

        const again = abandonFocusSession(abandoned.session, abandoned.signal);
        expect(again.session).toBe(abandoned.session);
        expect(again.signal).toBe(abandoned.signal);
      }),
      runs,
    );
  });

  // Feature: signal-engine, Property 14: Focus bonus applies once, only on completion
  // Validates: Requirements 6.1, 6.2, 6.3, 6.5, 6.7
  it('Property 14: the focus bonus applies once, only on completion', () => {
    fc.assert(
      fc.property(
        anySignalArb,
        startArb,
        extraArb,
        fc.double({ min: 0, max: 0.99, noNaN: true }),
        validConfigArb,
        (signal, start, extra, fraction, config) => {
          const session = startFocusSession(start, config);
          expect(session.status).toBe('running');
          expect(session.startedAtMs).toBe(start);
          expect(session.lengthMs).toBe(config.focusSessionMinutes * 60_000);

          const current = sanitiseSignal(signal);

          const early = start + session.lengthMs * fraction;
          fc.pre(early < start + session.lengthMs);
          const tooSoon = completeFocusSession(session, signal, early, config);
          expect(tooSoon.session).toBe(session);
          expect(tooSoon.signal).toBe(current);

          const done = completeFocusSession(
            session,
            signal,
            start + session.lengthMs + extra,
            config,
          );
          expect(done.session.status).toBe('completed');
          expect(done.signal).toBe(Math.min(100, current + config.focusBonus));

          const again = completeFocusSession(
            done.session,
            done.signal,
            start + session.lengthMs + extra + 1,
            config,
          );
          expect(again.session).toBe(done.session);
          expect(again.signal).toBe(done.signal);
        },
      ),
      runs,
    );
  });
});
