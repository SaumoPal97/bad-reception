import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { importSpecifiers, stripComments } from '../source-scan';

// Source scans over every file the reception-effects spec adds to or changes in src/content/
// (design: Testing Strategy, "Source scans"). The shell files that existed before this spec are
// left out. Most checks run on the code with comments removed and string contents blanked,
// because the doc comments name the very APIs these modules avoid. `@font-face` and `url(http`
// would only ever appear inside a CSS string, so those two run on the code with comments
// removed and strings kept.
//
// Requirements 1.7, 9.9, 10.7, 11.3, 12.2, 12.3, 13.3, 13.4, 23.5, 24.1, 24.2, 24.4, 27.3,
// 27.4, 27.5.

/** Every file this spec adds to src/content/, plus the two shell files it changes. */
const SCANNED = [
  'shared/antenna-controller.ts',
  'shared/bitmap-font.ts',
  'shared/calm.ts',
  'shared/colour.ts',
  'shared/column-settle.ts',
  'shared/curve.ts',
  'shared/device.ts',
  'shared/displayed.ts',
  'shared/dom.ts',
  'shared/effects-model.ts',
  'shared/flash-guard.ts',
  'shared/frame-layout.ts',
  'shared/handset-keys.ts',
  'shared/hiss-gain.ts',
  'shared/layout.ts',
  'shared/messages.ts',
  'shared/mount.ts',
  'shared/noise-layer.ts',
  'shared/noise.ts',
  'shared/off-air.ts',
  'shared/palette.ts',
  'shared/phone-window.ts',
  'shared/reading.ts',
  'shared/renderer-types.ts',
  'shared/schedule.ts',
  'shared/selectors.ts',
  'tv/antenna-control.ts',
  'tv/hiss.ts',
  'tv/look.ts',
  'tv/picture.ts',
  'tv/renderer.ts',
  'tv/roll.ts',
  'tv/sign-off.ts',
  'tv/test-card.ts',
  'phone/filters.ts',
  'phone/indicator.ts',
  'phone/look.ts',
  'phone/panels.ts',
  'phone/renderer.ts',
  'phone/reveal.ts',
] as const;

/** The extension-shell files this spec leaves unchanged. They are not scanned here. */
const SHELL = [
  'shared/page.ts',
  'shared/reading-source.ts',
  'shared/report.ts',
  'shared/stages.ts',
  'shared/start.ts',
  'tv/index.ts',
  'phone/index.ts',
] as const;

/**
 * The renderer side: everything that draws, listens or plays sound. None of it may reach
 * the platform adapters, the intent module or the Selector_Module (11.3, 27.3); the hook
 * in shared/mount.ts finds the elements and passes them in.
 */
const RENDERER_FILES: ReadonlySet<string> = new Set([
  'shared/device.ts',
  'shared/dom.ts',
  'shared/noise-layer.ts',
  'shared/renderer-types.ts',
  'tv/antenna-control.ts',
  'tv/hiss.ts',
  'tv/picture.ts',
  'tv/renderer.ts',
  'phone/filters.ts',
  'phone/indicator.ts',
  'phone/panels.ts',
  'phone/renderer.ts',
]);

/**
 * The two controls, whose own handlers may stop an event at our button (13.4), and the
 * Device, whose Own_Controls do the same and whose Input_Filter stops and cancels input
 * while the site is Blocked (device-frame Requirement 7).
 */
const EVENT_CANCEL_ALLOWED: ReadonlySet<string> = new Set([
  'tv/antenna-control.ts',
  'phone/indicator.ts',
  'shared/device.ts',
]);

/**
 * The one file that may pause and resume the page's media: the Device, only while the
 * site is Blocked and when the block lifts (device-frame Requirement 8). The renderers
 * still never pause or play anything.
 */
const MEDIA_CONTROL_ALLOWED: ReadonlySet<string> = new Set(['shared/device.ts']);
const MEDIA_CONTROL_LABELS: ReadonlySet<string> = new Set(['.pause(', '.play(']);

/**
 * Approximation of "no `classList`, `setAttribute`, `style`, `remove()` or `replaceWith`
 * applied to a value from selectors.ts" (12.2). Host elements come from the Selector_Module
 * and reach the renderers only through the hook, so the scan requires that neither the
 * Selector_Module itself nor the hook contains any of those tokens. The renderers do use
 * them, but on their own nodes inside the Shadow_Host; that part is left to review and the
 * browser check.
 */
const SELECTOR_VALUE_FILES: ReadonlySet<string> = new Set([
  'shared/selectors.ts',
  'shared/mount.ts',
]);

/** The only file that may assign `textContent`: its `createEl` and `setText` helpers. */
const TEXT_WRITER = 'shared/dom.ts';

const contentDir = new URL('../../src/content/', import.meta.url);

function read(path: string): string {
  return readFileSync(new URL(path, contentDir), 'utf8');
}

type Rule = readonly [string, RegExp];

/** Run on the code with comments removed and strings blanked, in every scanned file. */
const CODE_RULES: readonly Rule[] = [
  ['innerHTML', /\binnerHTML\b/],
  ['outerHTML', /\bouterHTML\b/],
  ['insertAdjacentHTML', /\binsertAdjacentHTML\b/],
  ['document.write', /\.\s*write(?:ln)?\s*\(/],
  ['eval', /\beval\b/],
  ['new Function', /\bnew\s+Function\b/],
  ['.focus(', /\.\s*focus\s*\(/],
  ['.pause(', /\.\s*pause\s*\(/],
  ['.play(', /\.\s*play\s*\(/],
  ['.currentTime =', /\.\s*currentTime\s*(?:[-+*]|\/)?=(?!=)/],
  ['.volume =', /\.\s*volume\s*(?:[-+*]|\/)?=(?!=)/],
  ['.muted =', /\.\s*muted\s*=(?!=)/],
  ['.playbackRate =', /\.\s*playbackRate\s*(?:[-+*]|\/)?=(?!=)/],
  ['fetch', /\bfetch\b/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['EventSource', /\bEventSource\b/],
  ['sendBeacon', /\bsendBeacon\b/],
  ['FontFace', /\bFontFace\b/],
  ['localStorage', /\blocalStorage\b/],
  ['chrome.storage', /\bchrome\s*(?:\?\.|\.)\s*storage\b/],
  ['export default', /\bexport\s+default\b/],
  [
    'any type',
    /(:\s*any\b|\bas\s+any\b|<\s*any\b|,\s*any\s*>|\bany\s*\[\]|[|&]\s*any\b|\bany\s*[|&])/,
  ],
];

/** Run on the code with comments removed and strings kept, in every scanned file. */
const STRING_RULES: readonly Rule[] = [
  ['@font-face', /@font-face\b/i],
  ['url(http', /url\(\s*['"]?\s*(?:https?:)?\/\//i],
];

const EVENT_CANCEL: Rule = [
  'preventDefault or stopPropagation',
  /\b(?:preventDefault|stopPropagation|stopImmediatePropagation)\b/,
];

const SELECTOR_VALUE_RULES: readonly Rule[] = [
  ['classList', /\bclassList\b/],
  ['setAttribute', /\bsetAttribute\b/],
  ['.style', /\.\s*style\b/],
  ['.remove(', /\.\s*remove\s*\(/],
  ['replaceWith', /\breplaceWith\b/],
];

const TEXT_ASSIGNMENT: Rule = ['textContent =', /\.\s*textContent\s*=(?!=)/];
const OTHER_TEXT: Rule = [
  'other text write',
  /\b(?:innerText|outerText|nodeValue|createTextNode)\b/,
];

const FORBIDDEN_RENDERER_IMPORT = [/(^|\/)(platform|intent)(\/|$)/, /(^|\/)selectors(\.ts)?$/];

/**
 * The top-level arguments of every call to `name` in `code` (comments and strings already
 * blanked, so a comma or bracket inside a string cannot confuse it).
 */
function callArgs(code: string, name: string): string[][] {
  const calls: string[][] = [];
  for (const match of code.matchAll(new RegExp(`\\b${name}\\s*\\(`, 'g'))) {
    const args: string[] = [];
    let depth = 0;
    let current = '';
    for (let i = (match.index ?? 0) + match[0].length; i < code.length; i += 1) {
      const ch = code.charAt(i);
      if (ch === '(' || ch === '[' || ch === '{') {
        depth += 1;
      } else if (ch === ')' || ch === ']' || ch === '}') {
        if (depth === 0) break;
        depth -= 1;
      } else if (ch === ',' && depth === 0) {
        args.push(current.trim());
        current = '';
        continue;
      }
      current += ch;
    }
    args.push(current.trim());
    calls.push(args);
  }
  return calls;
}

/** The local names bound by `import { ... } from '.../messages'`. */
function messageNames(code: string): Set<string> {
  const names = new Set<string>();
  const pattern = /\bimport\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g;
  for (const match of code.matchAll(pattern)) {
    if (!/(^|\/)messages(\.ts)?$/.test(match[2] ?? '')) continue;
    for (const part of (match[1] ?? '').split(',')) {
      const local = part.replace(/^\s*type\s+/, '').split(/\s+as\s+/).pop()?.trim() ?? '';
      if (local !== '') names.add(local);
    }
  }
  return names;
}

/**
 * Text set through the `dom.ts` helpers must be a Messages constant (24.1, 24.2): the second
 * argument of every `setText` call and the `text` field of every `createEl` spec must be a
 * plain identifier imported from messages.ts.
 */
function textProblems(path: string, code: string, imports: string): string[] {
  const allowed = messageNames(imports);
  const problems: string[] = [];
  if (path !== TEXT_WRITER) {
    for (const args of callArgs(code, 'setText')) {
      if (!allowed.has(args[1] ?? '')) problems.push('setText text not from messages.ts');
    }
  }
  for (const args of callArgs(code, 'createEl')) {
    const text = /\btext\s*:\s*([^,}]+)/.exec(args[2] ?? '');
    if (text !== null && !allowed.has((text[1] ?? '').trim())) {
      problems.push('createEl text not from messages.ts');
    }
  }
  return problems;
}

function matching(rules: readonly Rule[], code: string): string[] {
  return rules.filter(([, pattern]) => pattern.test(code)).map(([label]) => label);
}

/** Every rule this scan breaks in `source`, treated as src/content/`path`. */
function scanFile(path: string, source: string): string[] {
  const code = stripComments(source, true);
  const withStrings = stripComments(source);
  const codeRules = MEDIA_CONTROL_ALLOWED.has(path)
    ? CODE_RULES.filter(([label]) => !MEDIA_CONTROL_LABELS.has(label))
    : CODE_RULES;
  const found = [...matching(codeRules, code), ...matching(STRING_RULES, withStrings)];
  if (!EVENT_CANCEL_ALLOWED.has(path)) found.push(...matching([EVENT_CANCEL], code));
  if (SELECTOR_VALUE_FILES.has(path)) found.push(...matching(SELECTOR_VALUE_RULES, code));
  if (path !== TEXT_WRITER) found.push(...matching([TEXT_ASSIGNMENT], code));
  found.push(...matching([OTHER_TEXT], code));
  found.push(...textProblems(path, code, withStrings));
  if (RENDERER_FILES.has(path)) {
    for (const specifier of importSpecifiers(source)) {
      if (FORBIDDEN_RENDERER_IMPORT.some((pattern) => pattern.test(specifier))) {
        found.push(`import ${specifier}`);
      }
    }
  }
  if (path === 'tv/picture.ts' && /\bgetImageData\b/.test(code)) found.push('getImageData');
  return found;
}

describe('reception effects source scans', () => {
  it('scans every src/content file that is not an unchanged shell file', () => {
    const listed = new Set<string>([...SCANNED, ...SHELL]);
    const missing: string[] = [];
    for (const dir of ['shared', 'tv', 'phone']) {
      for (const name of readdirSync(new URL(`${dir}/`, contentDir))) {
        if (name.endsWith('.ts') && !listed.has(`${dir}/${name}`)) missing.push(`${dir}/${name}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it.each(SCANNED)('src/content/%s breaks none of the effects source rules', (path) => {
    expect(scanFile(path, read(path)), `src/content/${path}`).toEqual([]);
  });

  it('the shipped extension has no runtime dependencies', () => {
    const pkg: unknown = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    );
    const deps: unknown =
      typeof pkg === 'object' && pkg !== null ? Reflect.get(pkg, 'dependencies') : undefined;
    const empty =
      deps === undefined ||
      (typeof deps === 'object' && deps !== null && Object.keys(deps).length === 0);
    expect(empty, 'package.json dependencies').toBe(true);
  });

  it('finds planted violations that comments and strings would otherwise hide', () => {
    const source = [
      '/** No innerHTML, eval, fetch, chrome.storage, .play(), preventDefault or any here. */',
      "const note = 'el.innerHTML = x; video.pause(); fetch(u); new Function()';",
      'const evaluate = 1; const prefetched = 2; const playlist = 3; const v = video.volume;',
      'const isMuted = video.muted === true; const fontFaceName = 4;',
      "el.innerHTML = h; el.outerHTML = h; el.insertAdjacentHTML('beforeend', h);",
      'document.write(h); eval(code); const f = new Function(code);',
      'button.focus(); video.pause(); video.play(); video.currentTime = 0; video.volume = 1;',
      'video.muted = true; video.playbackRate = 2;',
      'fetch(u); new XMLHttpRequest(); new WebSocket(u); new EventSource(u);',
      "navigator.sendBeacon(u); new FontFace('f', s); localStorage.getItem(k);",
      'chrome.storage.local.get(k);',
      'export default f; let a: any;',
      "const css = '@font-face { src: url(https://x.test/f.woff) }';",
      'event.preventDefault();',
      'node.textContent = label; node.innerText = label;',
      "setText(node, 'Hello'); setText(node, NO_SERVICE);",
      "createEl(doc, 'p', { className: 'x', text: label });",
      "createEl(doc, 'p', { text: SEARCHING });",
      'ctx.getImageData(0, 0, 1, 1);',
      "import { x } from '../../platform/storage';",
      "import { y } from '../shared/selectors';",
      "import { NO_SERVICE, SEARCHING } from '../shared/messages';",
    ].join('\n');
    expect(scanFile('tv/picture.ts', source)).toEqual([
      ...CODE_RULES.map(([label]) => label),
      '@font-face',
      'url(http',
      'preventDefault or stopPropagation',
      'textContent =',
      'other text write',
      'setText text not from messages.ts',
      'createEl text not from messages.ts',
      'import ../../platform/storage',
      'import ../shared/selectors',
      'getImageData',
    ]);

    const mutation = [
      "// found.classList.add('x'); found.remove();",
      "const removeListener = () => list.removeEventListener('change', f);",
      "found.classList.add('br'); found.setAttribute('a', 'b'); found.style.display = 'none';",
      'found.remove(); found.replaceWith(other);',
    ].join('\n');
    expect(scanFile('shared/mount.ts', mutation)).toEqual([
      'classList',
      'setAttribute',
      '.style',
      '.remove(',
      'replaceWith',
    ]);
    expect(scanFile('tv/renderer.ts', mutation)).toEqual([]);

    const control = 'const stop = (event: Event): void => { event.stopPropagation(); };';
    expect(scanFile('tv/antenna-control.ts', control)).toEqual([]);
    expect(scanFile('tv/renderer.ts', control)).toEqual(['preventDefault or stopPropagation']);
  });
});
