import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { announce, startAnnouncer } from '../../src/popup/announcer';
import { contrastRatio, POPUP_PALETTE } from '../../src/popup/palette';
import { displayedSignal } from '../../src/popup/text';
import { buildView } from '../../src/popup/view-model';
import { importSpecifiers, stripComments } from '../source-scan';

// The View_Builder, the Announcer, the text helpers and the Popup_Palette decide what the
// popup shows as plain functions of their inputs, so they must load and run in plain Node
// with no DOM or Chrome (Requirements 22.1, 22.2), use named exports and no `any`
// (Requirement 22.5), and take stage thresholds only from src/content/shared/stages.ts
// (Requirements 4.2, 16.6, 22.4). The scans run on the code with comments removed and
// string contents blanked, because the doc comments and texts name the very APIs and
// numbers these modules avoid.

const PURE_MODULES = ['view-model.ts', 'text.ts', 'announcer.ts', 'palette.ts'] as const;

type PureModule = (typeof PURE_MODULES)[number];

/** The modules that must not write a stage threshold themselves. */
const THRESHOLD_FREE: readonly PureModule[] = ['view-model.ts', 'text.ts'];

const popupDir = new URL('../../src/popup/', import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, popupDir), 'utf8');
}

/** One call into each pure module. */
const CALLS: { readonly [K in PureModule]: () => void } = {
  'view-model.ts': () => {
    const view = buildView(undefined, 0);
    expect(view.loaded).toBe(false);
    expect(view.controlsDisabled).toBe(true);
  },
  'text.ts': () => {
    expect(displayedSignal(42.7)).toBe(42);
  },
  'announcer.ts': () => {
    expect(announce(startAnnouncer(), 'Signal 42 of 100, Poor', 0).changed).toBe(true);
  },
  'palette.ts': () => {
    expect(contrastRatio(POPUP_PALETTE.glass, POPUP_PALETTE.glass)).toBe(1);
  },
};

const FORBIDDEN: readonly (readonly [string, RegExp])[] = [
  ['chrome.', /\bchrome\s*(\?\.|\.|\[)/],
  ['window', /\bwindow\b/],
  ['document', /\bdocument\b/],
  ['requestAnimationFrame', /\brequestAnimationFrame\b/],
  ['setTimeout', /\bsetTimeout\b/],
  ['setInterval', /\bsetInterval\b/],
  ['performance', /\bperformance\b/],
  ['crypto', /\bcrypto\b/],
  ['Date.now', /\bDate\s*\.\s*now\b/],
  ['Math.random', /\bMath\s*\.\s*random\b/],
  ['export default', /\bexport\s+default\b/],
  [
    'any type',
    /(:\s*any\b|\bas\s+any\b|<\s*any\b|,\s*any\s*>|\bany\s*\[\]|[|&]\s*any\b|\bany\s*[|&])/,
  ],
];

/**
 * A stage threshold (20, 40, 60 or 80, optionally as 20.0 and so on) written as a number
 * literal. Digits that are part of a longer number or name (60_000, 0.80, 120, x20) do not
 * count.
 */
const THRESHOLD_LITERAL = /(?<![\w.])(?:20|40|60|80)(?:\.0+)?(?![\w.])/g;

/** An import from src/platform/ (the Chrome adapters), by any relative path. */
const PLATFORM_IMPORT = /(^|\/)platform(\/|$)/;

function scan(code: string): string[] {
  return FORBIDDEN.filter(([, pattern]) => pattern.test(code)).map(([label]) => label);
}

function thresholdLiterals(code: string): string[] {
  return Array.from(code.matchAll(THRESHOLD_LITERAL), (match) => match[0]);
}

describe('pure popup modules', () => {
  it('run in a Node environment with no DOM or Chrome', () => {
    expect('window' in globalThis).toBe(false);
    expect('document' in globalThis).toBe(false);
    expect('chrome' in globalThis).toBe(false);
  });

  it.each(PURE_MODULES)('src/popup/%s loads and runs in plain Node', (path) => {
    CALLS[path]();
  });

  it.each(PURE_MODULES)(
    'src/popup/%s uses no Chrome, DOM, timer, clock, random source, default export or any type',
    (path) => {
      expect(scan(stripComments(read(path), true)), `src/popup/${path}`).toEqual([]);
    },
  );

  it.each(PURE_MODULES)('src/popup/%s imports nothing from src/platform/', (path) => {
    const bad = importSpecifiers(read(path)).filter((specifier) => PLATFORM_IMPORT.test(specifier));
    expect(bad, `src/popup/${path}`).toEqual([]);
  });

  it.each(THRESHOLD_FREE)('src/popup/%s writes no stage threshold literal', (path) => {
    expect(thresholdLiterals(stripComments(read(path), true)), `src/popup/${path}`).toEqual([]);
  });

  it('finds forbidden code that comments and strings would otherwise hide', () => {
    const source = [
      '/** Uses no chrome.storage, document, window, 40 or Math.random. */',
      "const a = 'performance.now, Date.now, any, 60 and 80';",
      'const windowMs = 1; const documentation = 2; const company = 3;',
      'const b = Date.now(); const c = Math.random(); export default b;',
      'let d: any; requestAnimationFrame(f); setTimeout(g, 5);',
      'const e = 60_000; const f = 0.80; const g = 120; const x20 = 1; const h = 40;',
      'const k = 20.0; const m = 20.5;',
      "import { chromePlatform } from '../platform';",
      "import type { Clock } from '../platform/clock';",
      "import { settle } from '../engine';",
    ].join('\n');
    const code = stripComments(source, true);
    expect(scan(code)).toEqual([
      'requestAnimationFrame',
      'setTimeout',
      'Date.now',
      'Math.random',
      'export default',
      'any type',
    ]);
    expect(thresholdLiterals(code)).toEqual(['40', '20.0']);
    const bad = importSpecifiers(source).filter((specifier) => PLATFORM_IMPORT.test(specifier));
    expect(bad).toEqual(['../platform', '../platform/clock']);
  });
});
