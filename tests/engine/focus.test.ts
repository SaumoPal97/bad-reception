import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../../src/engine/config';
import {
  abandonFocusSession,
  completeFocusSession,
  startFocusSession,
} from '../../src/engine/focus';

const MINUTE = 60_000;

describe('focus sessions', () => {
  it('starts a running session with the configured length', () => {
    expect(startFocusSession(1000, DEFAULT_CONFIG)).toEqual({
      status: 'running',
      startedAtMs: 1000,
      lengthMs: 25 * MINUTE,
    });
  });

  it('gives the bonus when completed exactly at 25 minutes', () => {
    const session = startFocusSession(0, DEFAULT_CONFIG);
    const result = completeFocusSession(session, 30, 25 * MINUTE, DEFAULT_CONFIG);
    expect(result.signal).toBe(70);
    expect(result.session.status).toBe('completed');
  });

  it('changes nothing when completed at 24:59', () => {
    const session = startFocusSession(0, DEFAULT_CONFIG);
    const result = completeFocusSession(session, 30, 25 * MINUTE - 1000, DEFAULT_CONFIG);
    expect(result.signal).toBe(30);
    expect(result.session).toBe(session);
  });

  it('clamps the bonus at 100', () => {
    const session = startFocusSession(0, DEFAULT_CONFIG);
    expect(completeFocusSession(session, 80, 30 * MINUTE, DEFAULT_CONFIG).signal).toBe(100);
  });

  it('gives the bonus only once', () => {
    const session = startFocusSession(0, DEFAULT_CONFIG);
    const first = completeFocusSession(session, 30, 25 * MINUTE, DEFAULT_CONFIG);
    const second = completeFocusSession(first.session, first.signal, 26 * MINUTE, DEFAULT_CONFIG);
    expect(second.signal).toBe(70);
    expect(second.session).toBe(first.session);
  });

  it('abandon changes nothing and later completion gives no bonus', () => {
    const session = startFocusSession(0, DEFAULT_CONFIG);
    const abandoned = abandonFocusSession(session, 30);
    expect(abandoned.signal).toBe(30);
    expect(abandoned.session.status).toBe('abandoned');
    const after = completeFocusSession(abandoned.session, 30, 60 * MINUTE, DEFAULT_CONFIG);
    expect(after.signal).toBe(30);
    expect(after.session.status).toBe('abandoned');
  });

  it('leaves a completed session unchanged when abandoned', () => {
    const session = startFocusSession(0, DEFAULT_CONFIG);
    const done = completeFocusSession(session, 30, 25 * MINUTE, DEFAULT_CONFIG);
    const result = abandonFocusSession(done.session, done.signal);
    expect(result.session).toBe(done.session);
    expect(result.signal).toBe(70);
  });

  it('does not change a running session when settings change later', () => {
    const session = startFocusSession(0, DEFAULT_CONFIG);
    const shorter = { ...DEFAULT_CONFIG, focusSessionMinutes: 1 };
    const result = completeFocusSession(session, 30, 2 * MINUTE, shorter);
    expect(result.signal).toBe(30);
  });
});
