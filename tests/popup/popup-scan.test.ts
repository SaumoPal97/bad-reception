import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stripComments } from '../source-scan';

// Source scans over every file in src/popup/ (design: Testing Strategy, "Source scans").
// TypeScript is scanned with comments removed and string contents blanked, because the doc
// comments name the very APIs the popup avoids and the popup's own texts are free prose.
// The few rules that only make sense inside a string (`@font-face`, `url(http`, a tabindex
// value, an `on…` attribute name, an audio or video tag) run on the code with comments
// removed and strings kept. popup.html and popup.css are scanned as text with their
// comments removed: the web-API rules and the string rules apply to them, and the HTML
// also gets its own attribute and element rules. The rules about TypeScript syntax
// (`export default`, `any`, `.on… =`, the storage adapter) apply to .ts files only.
//
// The `chrome` boundary across all of src/ is checked by tests/platform/chrome-boundary.test.ts,
// which already walks every .ts file under src/ recursively, so src/popup/ is covered there.
//
// Requirements 2.7, 13.4, 14.3, 15.3, 17.4, 20.3, 20.4, 20.5, 22.5.

const popupDir = new URL('../../src/popup/', import.meta.url);

/** The files the popup spec adds to src/popup/, so the scan cannot silently scan nothing. */
const EXPECTED = [
  'announcer.ts',
  'controller.ts',
  'main.ts',
  'meter.ts',
  'page.ts',
  'palette.ts',
  'popup.css',
  'popup.html',
  'text.ts',
  'try-it.ts',
  'view-model.ts',
] as const;

/** The one file that may reach Chrome, and only through `chromePlatform()` (20.5). */
const ENTRY = 'main.ts';

type Rule = readonly [string, RegExp];

/**
 * Web-API rules, run on every file: TypeScript with comments removed and strings blanked,
 * HTML and CSS with comments removed.
 */
const WEB_RULES: readonly Rule[] = [
  ['innerHTML', /\binnerHTML\b/],
  ['outerHTML', /\bouterHTML\b/],
  ['insertAdjacentHTML', /\binsertAdjacentHTML\b/],
  ['document.write', /\.\s*write(?:ln)?\s*\(/],
  ['eval', /\beval\b/],
  ['new Function', /\bnew\s+Function\b/],
  ['chrome.', /\bchrome\s*(?:\?\.|\.|\[)/],
  ['FontFace', /\bFontFace\b/],
  ['fetch', /\bfetch\b/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['EventSource', /\bEventSource\b/],
  ['sendBeacon', /\bsendBeacon\b/],
  ['AudioContext', /(?:\b|webkit)AudioContext\b/],
  ['Audio(', /\bAudio\s*\(/],
  ['.play(', /\.\s*play\s*\(/],
  ['web storage', /\b(?:localStorage|sessionStorage|indexedDB)\b/],
];

/**
 * Rules that look inside strings, run on TypeScript with comments removed and strings
 * kept, and on HTML and CSS with comments removed.
 */
const STRING_RULES: readonly Rule[] = [
  ['@font-face', /@font-face\b/i],
  ['url(http', /url\(\s*['"]?\s*(?:https?:)?\/\//i],
  // `tabindex: '2'`, `'tabindex', '2'`, `.tabIndex = 2` or `tabindex="2"`; 0 and -1 pass (15.3).
  ['positive tabindex', /(?:['"`]tabindex['"`]|\btabindex)\s*[:,=]\s*['"`]?\s*\+?0*[1-9]/i],
];

/** TypeScript-only rules, run with comments removed and strings blanked. */
const TS_RULES: readonly Rule[] = [
  // main.ts uses `chromePlatform()` only; the single-API adapters are never reached (20.5).
  ['chrome adapter', /\bchrome(?:StorageLocal|Runtime|Alarms)\b/],
  // Text is set only through `textContent` (20.3).
  ['other text write', /\b(?:innerText|outerText|nodeValue|createTextNode|insertAdjacentText)\b/],
  ['.text =', /\.\s*text\s*\+?=(?!=)/],
  // Listeners only through `addEventListener` (20.3).
  ['.on… =', /\.\s*on[a-zA-Z]+\s*=(?!=)/],
  // The storage adapter is only read and watched, never written or aliased (2.7).
  ['storage adapter use', /\bstorage\b(?!\s*(?:\?\.|\.)\s*(?:get|onChanged)\b)/],
  ['export default', /\bexport\s+default\b/],
  [
    'any type',
    /(:\s*any\b|\bas\s+any\b|<\s*any\b|,\s*any\s*>|\bany\s*\[\]|[|&]\s*any\b|\bany\s*[|&])/,
  ],
];

/** TypeScript-only rules, run with comments removed and strings kept. */
const TS_STRING_RULES: readonly Rule[] = [
  ['on… attribute', /\bsetAttribute\s*\(\s*['"`]on/i],
  ['audio or video element', /['"`](?:audio|video)['"`]/i],
];

/** HTML-only rules, run with comments removed. */
const HTML_RULES: readonly Rule[] = [
  ['on… attribute', /<[a-zA-Z][^>]*\son[a-z]+\s*=/i],
  ['audio or video element', /<\s*(?:audio|video)\b/i],
];

const CHROME_PLATFORM: Rule = ['chromePlatform outside main.ts', /\bchromePlatform\b/];

function matching(rules: readonly Rule[], text: string): string[] {
  return rules.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

/** Every rule this scan breaks in `source`, treated as src/popup/`name`. */
function scanFile(name: string, source: string): string[] {
  if (name.endsWith('.ts')) {
    const code = stripComments(source, true);
    const withStrings = stripComments(source);
    const found = [
      ...matching(WEB_RULES, code),
      ...matching(STRING_RULES, withStrings),
      ...matching(TS_RULES, code),
      ...matching(TS_STRING_RULES, withStrings),
    ];
    if (name !== ENTRY) found.push(...matching([CHROME_PLATFORM], code));
    return found;
  }
  if (name.endsWith('.html')) {
    const text = source.replace(/<!--[\s\S]*?-->/g, ' ');
    return [
      ...matching(WEB_RULES, text),
      ...matching(STRING_RULES, text),
      ...matching(HTML_RULES, text),
    ];
  }
  if (name.endsWith('.css')) {
    const text = source.replace(/\/\*[\s\S]*?\*\//g, ' ');
    return [...matching(WEB_RULES, text), ...matching(STRING_RULES, text)];
  }
  return [`unscanned file type: ${name}`];
}

const entries = readdirSync(popupDir, { withFileTypes: true });
const files = entries
  .filter((entry) => entry.isFile())
  .map((entry) => entry.name)
  .sort();

describe('popup source scans', () => {
  it('scans every file in src/popup/, all of a known type, with no subfolder', () => {
    expect(files).toEqual(expect.arrayContaining([...EXPECTED]));
    expect(entries.filter((entry) => !entry.isFile()).map((entry) => entry.name)).toEqual([]);
    expect(files.filter((name) => !/\.(?:ts|html|css)$/.test(name))).toEqual([]);
  });

  it.each(files)('src/popup/%s breaks none of the popup source rules', (name) => {
    const source = readFileSync(new URL(name, popupDir), 'utf8');
    expect(scanFile(name, source), `src/popup/${name}`).toEqual([]);
  });

  it('only main.ts reaches chromePlatform', () => {
    const main = stripComments(readFileSync(new URL(ENTRY, popupDir), 'utf8'), true);
    expect(CHROME_PLATFORM[1].test(main)).toBe(true);
  });
});

describe('the popup scan rules', () => {
  const planted: [string, string, string][] = [
    ['innerHTML', 'page.ts', 'el.innerHTML = h;'],
    ['outerHTML', 'page.ts', 'el.outerHTML = h;'],
    ['insertAdjacentHTML', 'page.ts', "el.insertAdjacentHTML('beforeend', h);"],
    ['document.write', 'page.ts', 'document.write(h);'],
    ['eval', 'page.ts', 'eval(code);'],
    ['new Function', 'page.ts', 'const f = new Function(code);'],
    ['chrome.', 'controller.ts', 'chrome.storage.local.get(k);'],
    ['chrome.', 'main.ts', 'chrome.runtime.sendMessage(m);'],
    ['FontFace', 'meter.ts', "new FontFace('f', s);"],
    ['fetch', 'controller.ts', 'void fetch(u);'],
    ['XMLHttpRequest', 'controller.ts', 'new XMLHttpRequest();'],
    ['WebSocket', 'controller.ts', 'new WebSocket(u);'],
    ['EventSource', 'controller.ts', 'new EventSource(u);'],
    ['sendBeacon', 'controller.ts', 'navigator.sendBeacon(u);'],
    ['AudioContext', 'page.ts', 'new AudioContext();'],
    ['AudioContext', 'page.ts', 'new webkitAudioContext();'],
    ['Audio(', 'page.ts', 'const a = new Audio(src);'],
    ['.play(', 'page.ts', 'void sound.play();'],
    ['web storage', 'controller.ts', 'localStorage.setItem(k, v);'],
    ['@font-face', 'page.ts', "const css = '@font-face { font-family: x }';"],
    ['url(http', 'page.ts', "const css = 'background: url(https://x.test/a.png)';"],
    ['positive tabindex', 'page.ts', "el(doc, 'p', 'x', { tabindex: '2' });"],
    ['positive tabindex', 'page.ts', "node.setAttribute('tabindex', '3');"],
    ['positive tabindex', 'page.ts', 'node.tabIndex = 1;'],
    ['chrome adapter', 'main.ts', 'const s = chromeStorageLocal();'],
    ['chromePlatform outside main.ts', 'controller.ts', 'const p = chromePlatform();'],
    ['other text write', 'page.ts', 'node.innerText = t;'],
    ['other text write', 'page.ts', 'node.append(doc.createTextNode(t));'],
    ['.text =', 'page.ts', 'option.text = t;'],
    ['.on… =', 'page.ts', 'button.onclick = f;'],
    ['.on… =', 'main.ts', 'motion.onchange = listener;'],
    ['on… attribute', 'page.ts', "button.setAttribute('onclick', 'go()');"],
    ['storage adapter use', 'controller.ts', 'void platform.storage.set({ state });'],
    ['storage adapter use', 'controller.ts', 'const { storage } = platform;'],
    ['storage adapter use', 'controller.ts', "void platform.storage['set'](k);"],
    ['storage adapter use', 'controller.ts', 'const store = platform.storage;'],
    ['export default', 'text.ts', 'export default signalText;'],
    ['any type', 'text.ts', 'let a: any;'],
    ['audio or video element', 'page.ts', "doc.createElement('audio');"],
    ['on… attribute', 'popup.html', '<button onclick="go()">Go</button>'],
    ['positive tabindex', 'popup.html', '<div tabindex="1"></div>'],
    ['audio or video element', 'popup.html', '<audio src="hiss.ogg"></audio>'],
    ['fetch', 'popup.html', '<script>fetch(u)</script>'],
    ['@font-face', 'popup.css', '@font-face { font-family: x; }'],
    ['url(http', 'popup.css', '.a { background: url(https://x.test/a.png); }'],
  ];

  it.each(planted)('finds %s in %s', (label, name, source) => {
    expect(scanFile(name, source)).toContain(label);
  });

  it('passes legitimate popup code, and mentions in comments and strings', () => {
    const ts = [
      '/** No innerHTML, eval, fetch, chrome.storage.local.set, .play(), tabindex="1" or any. */',
      "const note = 'el.innerHTML = x; fetch(u); chrome.runtime; storage.set(k); el.onclick = f;';",
      'const evaluate = 1; const prefetched = 2; const playlist = 3; const company = 4;',
      'node.textContent = label; node.hidden = true; input.checked = on; slider.value = v;',
      "input.addEventListener('change', () => h.onToggle(key, input.checked));",
      "const onChange = (): void => listener(); motion.addEventListener('change', onChange);",
      'cancelMotion = env.onReducedMotionChange(() => refresh());',
      'held.set(key, entry); void platform.storage.get(STATE_KEY); platform.storage.onChanged(f);',
      'if (h.onSliderFocus === undefined) return; const ok = record.ok === true;',
      "el(doc, 'p', 'x', { id: 'br-x', 'aria-live': 'polite' }, 'Focus');",
      'node.tabIndex = -1; node.tabIndex = 0;',
      "const text = update.text; const t = { text: '', hidden: true };",
      "const url = 'https://saumopal97.github.io/bad-reception/';",
    ].join('\n');
    expect(scanFile('page.ts', ts)).toEqual([]);
    expect(scanFile(ENTRY, 'startController(chromePlatform(), env);')).toEqual([]);

    const html = [
      '<!-- onclick="x" tabindex="1" fetch(u) <audio> -->',
      '<meta name="color-scheme" content="dark" />',
      '<div tabindex="-1"></div><script src="popup.js" defer></script>',
    ].join('\n');
    expect(scanFile('popup.html', html)).toEqual([]);

    const css = "/* @font-face url(https://x.test/f.woff2) */ .a { content: ''; }";
    expect(scanFile('popup.css', css)).toEqual([]);
  });
});
