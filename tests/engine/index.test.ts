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

/**
 * Removes block and line comments. It only removes text, so it can hide a match
 * (for example after a `//` inside a string) but never create one.
 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ');
}

/** Matches `name` only as a whole identifier: not inside a longer name such as `phoneWindow`. */
function wholeIdentifier(name: string): RegExp {
  return new RegExp(`(?<![\\w$])${name}(?![\\w$])`);
}

const forbidden: readonly [string, RegExp][] = [
  ['chrome.', /(?<![\w$])chrome\./],
  ['document', wholeIdentifier('document')],
  ['window', wholeIdentifier('window')],
  ['localStorage', wholeIdentifier('localStorage')],
  ['setTimeout', wholeIdentifier('setTimeout')],
  ['setInterval', wholeIdentifier('setInterval')],
  ['Date.now', wholeIdentifier('Date\\.now')],
  ['performance.now', wholeIdentifier('performance\\.now')],
  ['any type', /(:\s*any(?![\w$])|(?<![\w$])as\s+any(?![\w$])|<any>|(?<![\w$])any\[\])/],
];

/** The labels of every forbidden API or `any` type used in the code of `source`. */
function forbiddenIn(source: string): string[] {
  const code = stripComments(source);
  return forbidden.filter(([, pattern]) => pattern.test(code)).map(([label]) => label);
}

describe('engine portability scan', () => {
  it('does not flag a longer name that contains a forbidden word', () => {
    const source = [
      'export interface Settings { readonly phoneWindow: boolean }',
      'const phoneWindow = true;',
      'const next = settings.phoneWindow;',
      'const windowed = 1, $window = 2, window_ = 3, mydocument = 4;',
      'const setTimeoutMs = 5, companyDate = 6, anyone = 7;',
    ].join('\n');
    expect(forbiddenIn(source)).toEqual([]);
  });

  it('flags the global used as a whole identifier', () => {
    expect(forbiddenIn('const w = window.innerWidth;')).toEqual(['window']);
    expect(forbiddenIn('if (typeof window !== "undefined") {}')).toEqual(['window']);
    expect(forbiddenIn('const d = document;')).toEqual(['document']);
    expect(forbiddenIn('const t = Date.now();')).toEqual(['Date.now']);
    expect(forbiddenIn('chrome.storage.local.get();')).toEqual(['chrome.']);
    expect(forbiddenIn('const x: any = 1;')).toEqual(['any type']);
  });

  it('flags the global beside a name that contains it', () => {
    expect(forbiddenIn('const phoneWindow = window;')).toEqual(['window']);
  });

  it('ignores words in comments but not code after them', () => {
    const commentsOnly = '/** Open a phone-sized window. */\n// the document\nconst a = 1;';
    expect(forbiddenIn(commentsOnly)).toEqual([]);
    expect(forbiddenIn('// phone window\nconst a = window;')).toEqual(['window']);
  });
});

describe('engine portability', () => {
  const dir = new URL('../../src/engine/', import.meta.url);
  const files = readdirSync(dir).filter((name) => name.endsWith('.ts'));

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
    expect(forbiddenIn(text), `${name} contains a forbidden name`).toEqual([]);
  });
});
