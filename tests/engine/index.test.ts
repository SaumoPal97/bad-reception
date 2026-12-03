import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  advanceSignal,
  completeFocusSession,
  newVisit,
  stageForSignal,
  startFocusSession,
  useAntenna,
} from '../../src/engine/index';

describe('engine public entry point', () => {
  it('runs a passive step, a stage lookup, a focus completion and an antenna use', () => {
    const signal = advanceSignal(
      { signal: 100, context: 'passive', elapsedMs: 60_000, demoMode: false },
      DEFAULT_CONFIG,
    );
    expect(signal).toBeCloseTo(96, 9);
    expect(stageForSignal(signal)).toBe(0);

    const session = startFocusSession(0, DEFAULT_CONFIG);
    expect(completeFocusSession(session, 30, 25 * 60_000, DEFAULT_CONFIG).signal).toBe(70);

    expect(useAntenna(newVisit()).burstMs).toBe(20000);
  });
});

describe('engine portability', () => {
  const dir = new URL('../../src/engine/', import.meta.url);
  const files = readdirSync(dir).filter((name) => name.endsWith('.ts'));

  const forbidden: readonly [string, RegExp][] = [
    ['chrome.', /\bchrome\./],
    ['document', /\bdocument\b/],
    ['window', /\bwindow\b/],
    ['localStorage', /\blocalStorage\b/],
    ['setTimeout', /\bsetTimeout\b/],
    ['setInterval', /\bsetInterval\b/],
    ['Date.now', /\bDate\.now\b/],
    ['performance.now', /\bperformance\.now\b/],
    ['any type', /(:\s*any\b|\bas\s+any\b|<any>|\bany\[\])/],
  ];

  it('finds the engine source files', () => {
    expect(files).toEqual(
      expect.arrayContaining([
        'antenna.ts',
        'config.ts',
        'focus.ts',
        'index.ts',
        'sanitise.ts',
        'signal.ts',
      ]),
    );
  });

  it.each(files)('%s has no forbidden API or any type', (name) => {
    const text = readFileSync(new URL(name, dir), 'utf8');
    for (const [label, pattern] of forbidden) {
      expect(pattern.test(text), `${name} contains ${label}`).toBe(false);
    }
  });
});
