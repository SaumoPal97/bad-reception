import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { startModel } from '../../src/content/shared/effects-model';
import { announceStage, startStageAnnouncer } from '../../src/demo/announcer';
import { avatarShapes, hashHandle } from '../../src/demo/avatar';
import { deviceFrame } from '../../src/demo/device-frame';
import { shouldDrawBroadcast } from '../../src/demo/draw-gate';
import { SAMPLE_POSTS } from '../../src/demo/feed-data';
import { isRepoUrl } from '../../src/demo/links';
import { OPENING_SIGNAL, parseOptions } from '../../src/demo/options';
import { pageModel, shownSignal } from '../../src/demo/page-model';
import { PAGE_PALETTE } from '../../src/demo/palette';
import { PHOTO_SIZE } from '../../src/demo/photo';
import { playbackTimes } from '../../src/demo/playback';
import { decimalText } from '../../src/demo/rules';
import { BROADCAST_SIZE, sceneAt } from '../../src/demo/scene';
import * as shapesModule from '../../src/demo/shapes';
import type { Shape } from '../../src/demo/shapes';
import { DEFAULT_CONFIG } from '../../src/engine';
import { importSpecifiers, stripComments } from '../source-scan';

// The Pure_Demo_Modules decide everything the try-it page shows as plain functions of
// their inputs, so they must load and run in plain Node with no DOM or Chrome
// (Requirement 21.1), use no extension API, DOM, `location`, `matchMedia`, `crypto`,
// timer, clock or random source (Requirements 12.5, 18.1, 21.2, 21.6), import nothing
// from the extension's Chrome-side code, the Selector_Module, a renderer or an effects
// module other than the Effects_Model (Requirements 12.5, 21.3), use named exports and no
// `any` (Requirement 21.5), and take stage thresholds only from
// src/content/shared/stages.ts. The scans run on the code with comments removed and
// string contents blanked, because the doc comments and page texts name the very APIs
// these modules avoid, and the Scene_Model and the pictures use numbers such as 60 and 80
// as coordinates (so the threshold scan applies to page-model.ts only).

const PURE_MODULES = [
  'options.ts',
  'playback.ts',
  'page-model.ts',
  'announcer.ts',
  'device-frame.ts',
  'rules.ts',
  'scene.ts',
  'draw-gate.ts',
  'shapes.ts',
  'feed-data.ts',
  'avatar.ts',
  'photo.ts',
  'palette.ts',
  'links.ts',
] as const;

type PureModule = (typeof PURE_MODULES)[number];

/** The modules that must not write a stage threshold themselves. */
const THRESHOLD_FREE: readonly PureModule[] = ['page-model.ts'];

const demoDir = new URL('../../src/demo/', import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, demoDir), 'utf8');
}

/** One call into each pure module (a constant read for the data-only ones). */
const CALLS: { readonly [K in PureModule]: () => void } = {
  'options.ts': () => {
    expect(parseOptions('?signal=45').signal).toBe(OPENING_SIGNAL);
  },
  'playback.ts': () => {
    expect(playbackTimes(DEFAULT_CONFIG).drainMs).toBe(25_000);
  },
  'page-model.ts': () => {
    expect(shownSignal(42.7)).toBe(42);
  },
  'announcer.ts': () => {
    expect(announceStage(startStageAnnouncer(), 'Stage: Poor', 0).changed).toBe(true);
  },
  'device-frame.ts': () => {
    const view = pageModel({
      demoSignal: 100,
      playback: null,
      calmSwitch: false,
      soundSwitch: false,
      reducedMotion: false,
      mode: 'both',
      picture: 'pending',
    });
    const frame = deviceFrame(startModel(), view, 0);
    expect(frame.input.idle).toBe(true);
    expect(frame.input.muteSound).toBe(true);
  },
  'rules.ts': () => {
    expect(decimalText(1e21)).toBe('1000000000000000000000');
  },
  'scene.ts': () => {
    expect(BROADCAST_SIZE.width).toBe(640);
    expect(sceneAt(0)).toHaveLength(9);
  },
  'draw-gate.ts': () => {
    expect(shouldDrawBroadcast(null, 0, false)).toBe(true);
  },
  'shapes.ts': () => {
    // Types only: the module loads and holds no runtime value.
    expect(Object.keys(shapesModule)).toEqual([]);
    const shape: Shape = { kind: 'rect', x: 0, y: 0, w: 1, h: 1, colour: 'page-bg', alpha: 1 };
    expect(shape.kind).toBe('rect');
  },
  'feed-data.ts': () => {
    expect(SAMPLE_POSTS).toHaveLength(9);
  },
  'avatar.ts': () => {
    expect(hashHandle('')).toBe(0x811c9dc5);
    expect(avatarShapes('@pip.gloamwhistle').length).toBeGreaterThan(1);
  },
  'photo.ts': () => {
    expect(PHOTO_SIZE.width).toBe(480);
  },
  'palette.ts': () => {
    expect(PAGE_PALETTE['page-bg']).toEqual({ r: 11, g: 14, b: 26 });
  },
  'links.ts': () => {
    expect(isRepoUrl('')).toBe(true);
  },
};

const FORBIDDEN: readonly (readonly [string, RegExp])[] = [
  ['chrome.', /\bchrome\s*(\?\.|\.|\[)/],
  ['window', /\bwindow\b/],
  ['document', /\bdocument\b/],
  ['location', /\blocation\b/],
  ['matchMedia', /\bmatchMedia\b/],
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

/**
 * Imports no Pure_Demo_Module may make, by any relative path: the Chrome-side code, the
 * Selector_Module, `dom.ts`, a renderer (but not `renderer-types.ts`), a Look_Function,
 * the Schedule, the slew function (`displayed.ts`) and the antenna modules. The
 * Effects_Model (`effects-model.ts`) is the one way in to those rules.
 */
const FORBIDDEN_IMPORTS: readonly RegExp[] = [
  /(^|\/)platform(\/|$)/,
  /(^|\/)background(\/|$)/,
  /(^|\/)intent(\/|$)/,
  /(^|\/)popup(\/|$)/,
  /(^|\/)shared\/selectors(\.ts)?$/,
  /(^|\/)shared\/dom(\.ts)?$/,
  /(^|\/)renderer(\.ts)?$/,
  /(^|\/)look(\.ts)?$/,
  /(^|\/)schedule(\.ts)?$/,
  /(^|\/)displayed(\.ts)?$/,
  /(^|\/)slew[\w-]*(\.ts)?$/,
  /(^|\/)antenna[\w-]*(\.ts)?$/,
];

/**
 * Everything a Pure_Demo_Module may import, as written from src/demo/: another
 * Pure_Demo_Module, the engine, and the pure shared modules the design lists
 * (`renderer-types.ts` for types only).
 */
const ALLOWED_IMPORTS: readonly RegExp[] = [
  /^\.\/(options|playback|page-model|announcer|device-frame|rules|scene|draw-gate|shapes|feed-data|avatar|photo|palette|links)$/,
  /^\.\.\/engine(\/[a-z-]+)?$/,
  /^\.\.\/content\/shared\/(stages|reading|effects-model|calm|hiss-gain|bitmap-font|colour|layout|renderer-types)$/,
];

/** The modules that may only be imported with `import type`. */
const TYPE_ONLY_IMPORT = /(^|\/)renderer-types(\.ts)?$/;

/** A whole `import type ... from '...'` statement. */
const TYPE_IMPORT_STATEMENT = /\bimport\s+type\s[^'";]*?\bfrom\s*['"][^'"]+['"]/g;

function scan(code: string): string[] {
  return FORBIDDEN.filter(([, pattern]) => pattern.test(code)).map(([label]) => label);
}

function thresholdLiterals(code: string): string[] {
  return Array.from(code.matchAll(THRESHOLD_LITERAL), (match) => match[0]);
}

function forbiddenImports(source: string): string[] {
  return importSpecifiers(source).filter((specifier) =>
    FORBIDDEN_IMPORTS.some((pattern) => pattern.test(specifier)),
  );
}

function unlistedImports(source: string): string[] {
  return importSpecifiers(source).filter(
    (specifier) => !ALLOWED_IMPORTS.some((pattern) => pattern.test(specifier)),
  );
}

/** Type-only modules imported by anything other than an `import type` statement. */
function valueImportsOfTypes(source: string): string[] {
  const rest = stripComments(source).replace(TYPE_IMPORT_STATEMENT, '');
  return importSpecifiers(rest).filter((specifier) => TYPE_ONLY_IMPORT.test(specifier));
}

describe('Pure_Demo_Modules', () => {
  it('run in a Node environment with no DOM or Chrome', () => {
    expect('window' in globalThis).toBe(false);
    expect('document' in globalThis).toBe(false);
    expect('chrome' in globalThis).toBe(false);
  });

  it.each(PURE_MODULES)('src/demo/%s loads and runs in plain Node', (path) => {
    CALLS[path]();
  });

  it.each(PURE_MODULES)(
    'src/demo/%s uses no Chrome, DOM, location, matchMedia, crypto, timer, clock, random source, default export or any type',
    (path) => {
      expect(scan(stripComments(read(path), true)), `src/demo/${path}`).toEqual([]);
    },
  );

  it.each(PURE_MODULES)(
    'src/demo/%s imports no Chrome-side, selector, DOM, renderer or effects-rule module',
    (path) => {
      expect(forbiddenImports(read(path)), `src/demo/${path}`).toEqual([]);
    },
  );

  it.each(PURE_MODULES)('src/demo/%s imports only the modules the design allows', (path) => {
    const source = read(path);
    expect(unlistedImports(source), `src/demo/${path}`).toEqual([]);
    expect(valueImportsOfTypes(source), `src/demo/${path}`).toEqual([]);
  });

  it.each(THRESHOLD_FREE)('src/demo/%s writes no stage threshold literal', (path) => {
    expect(thresholdLiterals(stripComments(read(path), true)), `src/demo/${path}`).toEqual([]);
  });

  it('finds forbidden code that comments and strings would otherwise hide', () => {
    const source = [
      '/** Reads no location, matchMedia, crypto, window or 40. */',
      "const a = 'document.title, location.search, any and 60';",
      'const windowMs = 1; const allocation = 2; const locationSearch = 3; const cryptoKey = 4;',
      'const q = location.search; const m = matchMedia(x);',
      'const n = performance.now(); export default q;',
      'const t = 60; const u = 600; const v = 0.40; const w = 80.00;',
    ].join('\n');
    const code = stripComments(source, true);
    expect(scan(code)).toEqual(['location', 'matchMedia', 'performance', 'export default']);
    expect(thresholdLiterals(code)).toEqual(['60', '80.00']);
  });

  it('finds forbidden, unlisted and value imports', () => {
    const source = [
      "// import { mount } from '../content/shared/mount';",
      "import { tvLook } from '../content/tv/look';",
      "import { noiseTick } from '../content/shared/schedule';",
      "import { slewSignal } from '../content/shared/displayed';",
      "import { startAntenna } from '../content/shared/antenna-controller';",
      "import { mountPhone } from '../content/phone/renderer';",
      "import { createEl } from '../content/shared/dom';",
      "import { findVideo } from '../content/shared/selectors';",
      "import type { FrameInput } from '../content/shared/renderer-types';",
      "import { modelFrame } from '../content/shared/effects-model';",
      "import { chromePlatform } from '../platform';",
      "import { TRY_IT_URL } from '../popup/try-it';",
      "import { classify } from '../intent/classify';",
      "import { onAlarm } from '../background/events';",
      "import { settle } from '../engine';",
      "import { mountDevices } from './devices';",
    ].join('\n');
    const forbidden = [
      '../content/tv/look',
      '../content/shared/schedule',
      '../content/shared/displayed',
      '../content/shared/antenna-controller',
      '../content/phone/renderer',
      '../content/shared/dom',
      '../content/shared/selectors',
      '../platform',
      '../popup/try-it',
      '../intent/classify',
      '../background/events',
    ];
    expect(forbiddenImports(source)).toEqual(forbidden);
    expect(unlistedImports(source)).toEqual([...forbidden, './devices']);
    expect(valueImportsOfTypes(source)).toEqual([]);
    const valueImport = "import { FrameInput } from '../content/shared/renderer-types';";
    expect(valueImportsOfTypes(valueImport)).toEqual(['../content/shared/renderer-types']);
  });
});
