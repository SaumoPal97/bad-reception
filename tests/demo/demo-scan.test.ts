import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { stripComments } from '../source-scan';

// Source scans over every file in src/demo/ (Requirements 2.3 to 2.5, 3.6, 5.7, 5.8, 6.13,
// 11.8, 15.8, 16.5, 18.4, 18.5, 19.5, 21.4 to 21.6). Code patterns are matched on the
// source with comments removed and strings blanked, because doc comments and page texts
// name the very APIs the page avoids; CSS-in-string patterns keep the strings; the address
// and brand checks read the raw text.

const demoDir = new URL('../../src/demo/', import.meta.url);
const files = readdirSync(demoDir).sort();
const scripts = files.filter((name) => name.endsWith('.ts'));

function read(name: string): string {
  return readFileSync(new URL(name, demoDir), 'utf8');
}

/** Code forbidden in every script, matched with comments removed and strings blanked. */
const FORBIDDEN_CODE: readonly (readonly [string, RegExp])[] = [
  ['innerHTML', /\binnerHTML\b/],
  ['outerHTML', /\bouterHTML\b/],
  ['insertAdjacentHTML', /\binsertAdjacentHTML\b/],
  ['document.write', /\bdocument\s*\.\s*write(ln)?\b/],
  ['eval', /\beval\b/],
  ['new Function', /\bnew\s+Function\b/],
  ['setTimeout', /\bsetTimeout\b/],
  ['setInterval', /\bsetInterval\b/],
  ['.focus(', /\.\s*focus\s*\(/],
  ['history.', /\bhistory\s*\./],
  ['location write', /\blocation\s*(\.\s*\w+\s*)?=(?!=)|\blocation\s*\.\s*(assign|replace|reload)\s*\(/],
  ['scrollTo', /\bscrollTo\b/],
  ['scrollBy', /\bscrollBy\b/],
  ['scrollTop =', /\bscrollTop\s*[-+]?=(?!=)/],
  ['scrollIntoView', /\bscrollIntoView\b/],
  ['localStorage', /\blocalStorage\b/],
  ['sessionStorage', /\bsessionStorage\b/],
  ['indexedDB', /\bindexedDB\b/],
  ['document.cookie', /\bcookie\b/],
  ['serviceWorker', /\bserviceWorker\b/],
  ['AudioContext', /\bAudioContext\b/],
  ['new Audio', /\bnew\s+Audio\b/],
  ['fetch', /\bfetch\b/],
  ['XMLHttpRequest', /\bXMLHttpRequest\b/],
  ['WebSocket', /\bWebSocket\b/],
  ['EventSource', /\bEventSource\b/],
  ['sendBeacon', /\bsendBeacon\b/],
  ['FontFace', /\bFontFace\b/],
  ['export default', /\bexport\s+default\b/],
  [
    'any type',
    /(:\s*any\b|\bas\s+any\b|<\s*any\b|,\s*any\s*>|\bany\s*\[\]|[|&]\s*any\b|\bany\s*[|&])/,
  ],
];

/** Patterns that live inside CSS strings: matched with comments removed, strings kept. */
const FORBIDDEN_IN_STRINGS: readonly (readonly [string, RegExp])[] = [
  ['@font-face', /@font-face/i],
  ['url(http', /url\(\s*['"]?\s*(https?:)?\/\//i],
];

/** Globals only the entry module may read. */
const ENTRY_ONLY: readonly (readonly [string, RegExp])[] = [
  ['location', /\blocation\b/],
  ['matchMedia', /\bmatchMedia\b/],
  ['crypto', /\bcrypto\b/],
];

/** Real broadcaster, channel, network, phone maker, carrier, social network and video site names. */
const BRANDS = [
  'BBC',
  'CBS',
  'NBC',
  'ABC',
  'Fox',
  'CNN',
  'HBO',
  'PBS',
  'ITV',
  'MTV',
  'Netflix',
  'Hulu',
  'Nokia',
  'Motorola',
  'Samsung',
  'Apple',
  'iPhone',
  'Ericsson',
  'Siemens',
  'Sony',
  'BlackBerry',
  'Vodafone',
  'Verizon',
  'AT&T',
  'T-Mobile',
  'Facebook',
  'TikTok',
  'Snapchat',
  'Twitter',
  'Reddit',
  'Pinterest',
  'Vimeo',
  'Twitch',
  'Dailymotion',
] as const;

/** The product words the page may use. */
const ALLOWED_WORDS = ['YouTube', 'Chrome', 'GitHub', 'x.com', 'instagram.com'] as const;

function escapeRegExp(word: string): string {
  return word.replace(/[.*+?^${}()|[\]\\&-]/g, '\\$&');
}

function brandsIn(text: string): string[] {
  let rest = text;
  for (const word of ALLOWED_WORDS) rest = rest.split(word).join(' ');
  return BRANDS.filter((brand) =>
    new RegExp(`(?<![\\w&-])${escapeRegExp(brand)}(?![\\w&-])`, 'i').test(rest),
  );
}

function scan(code: string, patterns: readonly (readonly [string, RegExp])[]): string[] {
  return patterns.filter(([, pattern]) => pattern.test(code)).map(([label]) => label);
}

describe('src/demo source scans', () => {
  it('finds the page files', () => {
    for (const name of ['index.html', 'styles.css', 'main.ts', 'page.ts', 'links.ts']) {
      expect(files).toContain(name);
    }
  });

  it.each(scripts)('src/demo/%s uses no forbidden API, default export or any type', (name) => {
    expect(scan(stripComments(read(name), true), FORBIDDEN_CODE), name).toEqual([]);
  });

  it.each(scripts)('src/demo/%s loads no font and no remote stylesheet asset', (name) => {
    expect(scan(stripComments(read(name)), FORBIDDEN_IN_STRINGS), name).toEqual([]);
  });

  it('styles.css and index.html load no font and no remote asset', () => {
    const css = read('styles.css').replace(/\/\*[\s\S]*?\*\//g, ' ');
    expect(scan(css, FORBIDDEN_IN_STRINGS)).toEqual([]);
    expect(scan(read('index.html'), FORBIDDEN_IN_STRINGS)).toEqual([]);
    expect(read('index.html')).not.toMatch(/\b(src|href)\s*=\s*["']\s*(https?:)?\/\//i);
  });

  it.each(scripts.filter((name) => name !== 'main.ts'))(
    'src/demo/%s reads no location, matchMedia or crypto',
    (name) => {
      expect(scan(stripComments(read(name), true), ENTRY_ONLY), name).toEqual([]);
    },
  );

  it('keeps the repository address in links.ts only (Requirement 5.8)', () => {
    for (const name of files.filter((n) => n !== 'links.ts')) {
      expect(read(name), name).not.toMatch(/github\.com\//i);
    }
  });

  it('links to no chrome: address (Requirement 5.7)', () => {
    for (const name of files) {
      expect(read(name), name).not.toMatch(/href\s*[=:]\s*["'`]?\s*chrome:/i);
    }
  });

  it('holds no image file (Requirements 3.6, 18.5)', () => {
    expect(files.filter((name) => /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp)$/i.test(name))).toEqual([]);
  });

  it('names no real broadcaster, phone maker, network or social site (Requirement 18.4)', () => {
    for (const name of files) {
      expect(brandsIn(read(name)), name).toEqual([]);
    }
  });

  it('adds no runtime dependency (Requirement 19.5)', () => {
    const pkg = JSON.parse(
      readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
    ) as { dependencies?: Record<string, string> };
    expect(Object.keys(pkg.dependencies ?? {})).toEqual([]);
  });

  it('catches what it scans for and lets the allowed words through', () => {
    const planted = [
      "el.innerHTML = '';",
      'setTimeout(run, 10);',
      'button.focus();',
      'location.href = next;',
      'history.replaceState(null, "", "?");',
      'feed.scrollTop = 0;',
      'localStorage.setItem(k, v);',
      'document.cookie;',
      'new AudioContext();',
      'fetch(url);',
      'export default x;',
      'let y: any;',
    ].join('\n');
    expect(scan(stripComments(planted, true), FORBIDDEN_CODE)).toEqual([
      'innerHTML',
      'setTimeout',
      '.focus(',
      'history.',
      'location write',
      'scrollTop =',
      'localStorage',
      'document.cookie',
      'AudioContext',
      'fetch',
      'export default',
      'any type',
    ]);
    const decoys = [
      '// innerHTML, setTimeout and fetch are named in a comment',
      "const t = 'location.href = x';",
      'const evaluate = 1; const prefetched = 2; const locationText = 3; if (location == null) {}',
    ].join('\n');
    expect(scan(stripComments(decoys, true), FORBIDDEN_CODE)).toEqual([]);
    expect(brandsIn('Watch YouTube in Chrome, see GitHub, x.com and instagram.com.')).toEqual([]);
    expect(brandsIn('Made by apple and Nokia, on AT&T.')).toEqual(['Nokia', 'Apple', 'AT&T']);
    expect(brandsIn('A fox-trot: oranges, foxes, appletree')).toEqual([]);
  });
});
