import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { blockSizePx, phoneLook } from '../../src/content/phone/look';
import { revealCoverPx } from '../../src/content/phone/reveal';
import { antennaPhase, startAntenna } from '../../src/content/shared/antenna-controller';
import { GLYPH_HEIGHT, textBitmap } from '../../src/content/shared/bitmap-font';
import { calmFlag } from '../../src/content/shared/calm';
import { rgbFromHex } from '../../src/content/shared/colour';
import { settleColumn, startColumnSettle } from '../../src/content/shared/column-settle';
import { curveAt } from '../../src/content/shared/curve';
import { slewSignal } from '../../src/content/shared/displayed';
import { modelFrame, startModel } from '../../src/content/shared/effects-model';
import { guardStep, startGuard } from '../../src/content/shared/flash-guard';
import { frameLayout } from '../../src/content/shared/frame-layout';
import { hissGain } from '../../src/content/shared/hiss-gain';
import { intersects } from '../../src/content/shared/layout';
import { MESSAGES, NO_SERVICE } from '../../src/content/shared/messages';
import { noiseFrame } from '../../src/content/shared/noise';
import { isBlocked } from '../../src/content/shared/off-air';
import { ALL_COLOURS } from '../../src/content/shared/palette';
import { readingForSignal } from '../../src/content/shared/reading';
import { noiseTick } from '../../src/content/shared/schedule';
import { tvLook } from '../../src/content/tv/look';
import { ROLL_BAND_COUNT, rollGeometry } from '../../src/content/tv/roll';
import { signOffAt } from '../../src/content/tv/sign-off';
import { testCardLayout } from '../../src/content/tv/test-card';
import { importSpecifiers, stripComments } from '../source-scan';

// The pure effects modules decide the look as plain functions of their inputs, so they must
// load and run in plain Node with no DOM or Chrome (Requirements 1.4, 6.1, 9.12, 23.6, 27.1,
// 27.2, 27.4). The list matches the pure-module block of eslint.config.js. The scans run on
// the code with comments removed and string contents blanked, because the doc comments name
// the very APIs these modules avoid.

const PURE_MODULES = [
  'shared/curve.ts',
  'shared/reading.ts',
  'shared/displayed.ts',
  'shared/antenna-controller.ts',
  'shared/effects-model.ts',
  'shared/schedule.ts',
  'shared/flash-guard.ts',
  'shared/noise.ts',
  'shared/colour.ts',
  'shared/palette.ts',
  'shared/bitmap-font.ts',
  'shared/messages.ts',
  'shared/hiss-gain.ts',
  'shared/layout.ts',
  'shared/calm.ts',
  'shared/frame-layout.ts',
  'shared/column-settle.ts',
  'shared/off-air.ts',
  'tv/look.ts',
  'tv/roll.ts',
  'tv/sign-off.ts',
  'tv/test-card.ts',
  'phone/look.ts',
  'phone/reveal.ts',
] as const;

type PureModule = (typeof PURE_MODULES)[number];

const contentDir = new URL('../../src/content/', import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, contentDir), 'utf8');
}

/** One call into each pure module (a constant read for the data-only ones). */
const CALLS: { readonly [K in PureModule]: () => void } = {
  'shared/curve.ts': () => {
    const curve = [
      { signal: 80, fraction: 0 },
      { signal: 0, fraction: 1 },
    ];
    expect(curveAt(curve, 40)).toBe(0.5);
  },
  'shared/reading.ts': () => {
    expect(readingForSignal(50).stage).toBe(2);
  },
  'shared/displayed.ts': () => {
    expect(slewSignal(0, 100, 1000, 50)).toBe(50);
  },
  'shared/antenna-controller.ts': () => {
    expect(antennaPhase(startAntenna(), 0)).toBe('idle');
  },
  'shared/effects-model.ts': () => {
    expect(modelFrame(startModel(), readingForSignal(100), 0).idle).toBe(true);
  },
  'shared/schedule.ts': () => {
    expect(noiseTick(168)).toBe(2);
  },
  'shared/flash-guard.ts': () => {
    expect(guardStep(startGuard(), true, 0).shown).toBe(true);
  },
  'shared/noise.ts': () => {
    expect(noiseFrame(1, 0, 4, 2, null).data.length).toBe(4 * 2 * 4);
  },
  'shared/colour.ts': () => {
    expect(rgbFromHex('#102030')).toEqual({ r: 16, g: 32, b: 48 });
  },
  'shared/palette.ts': () => {
    expect(ALL_COLOURS.length).toBeGreaterThan(0);
  },
  'shared/bitmap-font.ts': () => {
    expect(textBitmap('A').height).toBe(GLYPH_HEIGHT);
  },
  'shared/messages.ts': () => {
    expect(MESSAGES).toContain(NO_SERVICE);
  },
  'shared/hiss-gain.ts': () => {
    const input = {
      hissLevel: 1,
      volume: 1,
      muted: true,
      paused: false,
      muteSetting: false,
      visible: true,
    };
    expect(hissGain(input)).toBe(0);
  },
  'shared/layout.ts': () => {
    const box = { left: 0, top: 0, width: 10, height: 10 };
    expect(intersects(box, box)).toBe(true);
  },
  'shared/calm.ts': () => {
    expect(calmFlag(false, true)).toBe(true);
  },
  'shared/frame-layout.ts': () => {
    const box = { left: 0, top: 0, width: 1280, height: 800 };
    expect(frameLayout('tv', box).screen.width).toBe(1248);
  },
  'shared/column-settle.ts': () => {
    expect(settleColumn(startColumnSettle(), null, 0).started).toBe(true);
  },
  'shared/off-air.ts': () => {
    expect(isBlocked(0, 'idle', true)).toBe(true);
  },
  'tv/look.ts': () => {
    expect(tvLook(readingForSignal(100), false).snow).toBe(0);
  },
  'tv/roll.ts': () => {
    expect(rollGeometry(0, 100).bandOffsets).toHaveLength(ROLL_BAND_COUNT);
  },
  'tv/sign-off.ts': () => {
    expect(signOffAt(0)).toBe('static');
  },
  'tv/test-card.ts': () => {
    expect(testCardLayout(10, 10).shapes).toHaveLength(1);
  },
  'phone/look.ts': () => {
    expect(phoneLook(readingForSignal(100), false).bars).toBe(5);
    expect(blockSizePx(0)).toBe(0);
  },
  'phone/reveal.ts': () => {
    expect(revealCoverPx(100, 0, 1000)).toBe(100);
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

/** The DOM-using content modules, by their last path segment. */
const DOM_MODULE =
  /(^|\/)(mount|selectors|dom|noise-layer|reading-source|report|page|start|renderer|picture|antenna-control|hiss|filters|indicator|panels)(\.ts)?$/;

function scan(code: string): string[] {
  return FORBIDDEN.filter(([, pattern]) => pattern.test(code)).map(([label]) => label);
}

describe('pure effects modules', () => {
  it('run in a Node environment with no DOM or Chrome', () => {
    expect('window' in globalThis).toBe(false);
    expect('document' in globalThis).toBe(false);
    expect('chrome' in globalThis).toBe(false);
  });

  it.each(PURE_MODULES)('src/content/%s loads and runs in plain Node', (path) => {
    CALLS[path]();
  });

  it.each(PURE_MODULES)(
    'src/content/%s uses no Chrome, DOM, timer, clock, random source, default export or any type',
    (path) => {
      expect(scan(stripComments(read(path), true)), `src/content/${path}`).toEqual([]);
    },
  );

  it.each(PURE_MODULES)('src/content/%s imports no DOM-using content module', (path) => {
    const bad = importSpecifiers(read(path)).filter((specifier) => DOM_MODULE.test(specifier));
    expect(bad, `src/content/${path}`).toEqual([]);
  });

  it('finds forbidden code that comments and strings would otherwise hide', () => {
    const source = [
      '/** Uses no chrome.storage, document, window or Math.random. */',
      "const a = 'performance.now and Date.now';",
      'const windowMs = 1; const documentation = 2; const performanceBudget = 3;',
      'const b = Date.now(); const c = Math.random();',
      'let d: any; requestAnimationFrame(f); crypto.getRandomValues(x);',
      "import { mount } from './mount';",
      "import { hissGain } from './hiss-gain';",
      "import { draw } from '../tv/renderer';",
    ].join('\n');
    expect(scan(stripComments(source, true))).toEqual([
      'requestAnimationFrame',
      'crypto',
      'Date.now',
      'Math.random',
      'any type',
    ]);
    const bad = importSpecifiers(source).filter((specifier) => DOM_MODULE.test(specifier));
    expect(bad).toEqual(['./mount', '../tv/renderer']);
  });
});
