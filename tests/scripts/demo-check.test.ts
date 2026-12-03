import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { FORBIDDEN_CODE } from '../../scripts/dist-check.mjs';
import { checkDemo, isValidRepoUrl, readRepoUrl } from '../../scripts/demo-check.mjs';

const REPO = 'https://github.com/Ghost-Owner/bad-reception';
const REPO_OK = { ok: true, value: REPO } as const;

const POLICY =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; media-src 'self' blob: mediastream:; connect-src 'none'; " +
  "font-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

const JS = 'assets/index-AbC123.js';
const CSS = 'assets/index-AbC123.css';
const ICON = 'assets/icon-32-AbC123.png';

const POLICY_META = `<meta http-equiv="Content-Security-Policy" content="${POLICY}" />`;
const ICON_LINK = `<link rel="icon" type="image/png" href="./${ICON}" />`;
const SCRIPT_TAG = `<script type="module" crossorigin src="./${JS}"></script>`;

interface PageParts {
  policy?: string;
  icon?: string;
  script?: string;
  body?: string;
}

/** index.html as Vite writes it with `base: './'`, plus REPO_URL links and near misses. */
function page({
  policy = POLICY_META,
  icon = ICON_LINK,
  script = SCRIPT_TAG,
  body = '',
}: PageParts = {}): string {
  return [
    '<!doctype html>',
    '<html lang="en">',
    '  <head>',
    '    <meta charset="utf-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1" />',
    `    ${policy}`,
    '    <title>Bad Reception · try it</title>',
    `    ${icon}`,
    `    ${script}`,
    `    <link rel="stylesheet" crossorigin href="./${CSS}">`,
    '  </head>',
    '  <body>',
    `    <a href="${REPO}" rel="noopener noreferrer">Source code on GitHub</a>`,
    `    <a href="${REPO}/blob/main/README.md">Read me</a>`,
    '    <a href="#how">How it works</a>',
    '    <img src="data:image/png;base64,AAAA" alt="" />',
    '    <main data-tone="on" aria-label="online"></main>',
    `    ${body}`,
    '  </body>',
    '</html>',
    '',
  ].join('\n');
}

// A minified-looking bundle with the SVG namespace, a REPO_URL-prefixed address and
// names close to the forbidden ones (prefetch, storageKey, tabs) that must not match.
const CLEAN_JS =
  'const n="http://www.w3.org/2000/svg";document.createElementNS(n,"svg");' +
  `const r="${REPO}/issues";function prefetch(){return r}` +
  'const o={storageKey:1,tabs:2};export{prefetch as p,o};\n';
const CLEAN_CSS =
  'body{background:url(./assets/glass-AbC.png)}main{mask:url("data:image/svg+xml;base64,AAAA")}\n';

const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

interface Sample {
  files?: Record<string, string>;
  omit?: string[];
}

function makeDemo({ files = {}, omit = [] }: Sample = {}): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'demo-check-'));
  folders.push(dir);
  const all: Record<string, string> = {
    'index.html': page(),
    [JS]: CLEAN_JS,
    [CSS]: CLEAN_CSS,
    [ICON]: 'png',
    ...files,
  };
  for (const [name, text] of Object.entries(all)) {
    if (omit.includes(name)) continue;
    const full = path.join(dir, name);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
  return dir;
}

describe('checkDemo', () => {
  it('passes a clean folder with relative assets, REPO_URL links and the SVG namespace', () => {
    expect(checkDemo(makeDemo(), REPO_OK)).toEqual([]);
  });

  const forbiddenSamples: Record<string, string> = {
    'eval(': 'eval("1")',
    'new Function': 'new Function("return 1")',
    'fetch(': 'fetch("./x.json")',
    XMLHttpRequest: 'new XMLHttpRequest()',
    WebSocket: 'new WebSocket("wss://socket.example")',
    EventSource: 'new EventSource("/s")',
    sendBeacon: 'navigator.sendBeacon("/b")',
  };

  it.each(FORBIDDEN_CODE.map(({ label }) => label))(
    'reports the forbidden-code pattern %s',
    (label) => {
      const code = forbiddenSamples[label];
      expect(code).toBeDefined();
      const dir = makeDemo({ files: { [JS]: `${CLEAN_JS}${code};` } });
      expect(checkDemo(dir, REPO_OK)).toEqual([`script ${JS} contains ${label}`]);
    },
  );

  it.each([
    ['chrome.runtime', 'chrome.runtime.id'],
    ['chrome.storage', 'chrome . storage.local.get()'],
    ['chrome.alarms', 'chrome?.alarms.create("t")'],
    ['chrome.tabs', 'globalThis.chrome.tabs.query({})'],
    ['localStorage', 'localStorage.getItem("k")'],
    ['sessionStorage', 'sessionStorage.clear()'],
    ['indexedDB', 'indexedDB.open("d")'],
  ])('reports %s in a built script', (label, code) => {
    const dir = makeDemo({ files: { 'assets/chunk-X.js': `${code};` } });
    expect(checkDemo(dir, REPO_OK)).toEqual([`script assets/chunk-X.js contains ${label}`]);
  });

  it('reports a font file in the folder', () => {
    const dir = makeDemo({ files: { 'assets/pixel.woff2': 'font' } });
    expect(checkDemo(dir, REPO_OK)).toEqual(['the folder holds a font file: assets/pixel.woff2']);
  });

  it('reports a font file name in a stylesheet', () => {
    const dir = makeDemo({
      files: { [CSS]: `${CLEAN_CSS}@font-face{font-family:p;src:url(./pixel.ttf)}` },
    });
    expect(checkDemo(dir, REPO_OK)).toEqual([`${CSS} names a font file`]);
  });

  it('reports an inline script', () => {
    const dir = makeDemo({ files: { 'index.html': page({ body: '<script>alert(1)</script>' }) } });
    expect(checkDemo(dir, REPO_OK)).toEqual([
      'index.html has an inline script (a script element without a src)',
    ]);
  });

  it('reports an onclick attribute', () => {
    const dir = makeDemo({
      files: { 'index.html': page({ body: '<button onclick="go()">Go</button>' }) },
    });
    expect(checkDemo(dir, REPO_OK)).toEqual(['index.html has an inline handler attribute: onclick']);
  });

  it('reports a missing policy', () => {
    const dir = makeDemo({ files: { 'index.html': page({ policy: '' }) } });
    expect(checkDemo(dir, REPO_OK)).toEqual(['index.html has no Content-Security-Policy meta tag']);
  });

  it('reports a weakened policy', () => {
    const weak = POLICY.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
      .replace("connect-src 'none'", 'connect-src *')
      .replace("font-src 'none'; ", '');
    const policy = `<meta http-equiv="content-security-policy" content="${weak}" />`;
    const dir = makeDemo({ files: { 'index.html': page({ policy }) } });
    expect(checkDemo(dir, REPO_OK)).toEqual([
      "the Content-Security-Policy script-src allows more than 'self': 'self' 'unsafe-inline'",
      'the Content-Security-Policy weakens connect-src: *',
      "the Content-Security-Policy lacks font-src 'none'",
    ]);
  });

  it('reports an absolute asset path in index.html and in a stylesheet', () => {
    const script = `<script type="module" crossorigin src="/${JS}"></script>`;
    const dir = makeDemo({
      files: { 'index.html': page({ script }), [CSS]: `${CLEAN_CSS}a{background:url(/bg.png)}` },
    });
    expect(checkDemo(dir, REPO_OK)).toEqual([
      `index.html has an absolute src: /${JS}`,
      `stylesheet ${CSS} has an absolute url(): /bg.png`,
    ]);
  });

  it('reports a missing icon file and a missing icon link', () => {
    const message = 'index.html has no relative link rel="icon" naming a file in the folder';
    expect(checkDemo(makeDemo({ omit: [ICON] }), REPO_OK)).toEqual([message]);
    const dir = makeDemo({ files: { 'index.html': page({ icon: '' }) } });
    expect(checkDemo(dir, REPO_OK)).toEqual([message]);
  });

  it('reports a foreign https: URL', () => {
    const dir = makeDemo({ files: { [JS]: `${CLEAN_JS}const u="https://example.com/x";` } });
    expect(checkDemo(dir, REPO_OK)).toEqual([
      `${JS} contains a URL other than REPO_URL: https://example.com/x`,
    ]);
  });

  it('reports an over-budget bundle', () => {
    const dir = makeDemo({ files: { 'assets/big.js': `/*${'x'.repeat(400 * 1024)}*/` } });
    const problems = checkDemo(dir, REPO_OK);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^built scripts and stylesheets are \d+ bytes, over the budget/);
  });

  it('reports an empty, unreadable or malformed REPO_URL', () => {
    const dir = makeDemo();
    expect(checkDemo(dir, { ok: true, value: '' })).toContain(
      'REPO_URL is empty, so the page would have no Source_Link',
    );
    expect(checkDemo(dir, { ok: false })[0]).toMatch(/^REPO_URL could not be read/);
    expect(checkDemo(dir, { ok: true, value: `${REPO}/` })).toContain(
      `REPO_URL is not a valid repository address: ${REPO}/`,
    );
  });

  it('reports a missing folder and a missing index.html', () => {
    const missing = path.join(makeDemo(), 'nothing-here');
    expect(checkDemo(missing, REPO_OK)).toEqual([`the folder ${missing} is missing or unreadable`]);
    expect(checkDemo(makeDemo({ omit: ['index.html'] }), REPO_OK)).toEqual([
      'index.html is missing or unreadable',
    ]);
  });
});

describe('readRepoUrl', () => {
  it('reads the real src/demo/links.ts', () => {
    const file = fileURLToPath(new URL('../../src/demo/links.ts', import.meta.url));
    const read = readRepoUrl(readFileSync(file));
    expect(read.ok).toBe(true);
    // "" until task 19 names the repository, then the repository's address.
    expect(read.ok && ['', 'https://github.com/SaumoPal97/bad-reception'].includes(read.value)).toBe(
      true,
    );
    expect(readRepoUrl(readFileSync(file, 'utf8'))).toEqual(read);
  });

  it('reads one strict line in single or double quotes', () => {
    expect(readRepoUrl(`/** doc */\nexport const REPO_URL = '${REPO}';\n`)).toEqual(REPO_OK);
    expect(readRepoUrl(`export const REPO_URL = "${REPO}";`)).toEqual(REPO_OK);
    expect(readRepoUrl(`export const REPO_URL: string = '${REPO}';`)).toEqual(REPO_OK);
    expect(readRepoUrl(" * `export const REPO_URL = '…';` line.\nexport const REPO_URL = '';")).toEqual(
      { ok: true, value: '' },
    );
  });

  it('rejects two REPO_URL lines, none, or a malformed one', () => {
    expect(readRepoUrl("export const REPO_URL = '';\nexport const REPO_URL = 'x';")).toEqual({
      ok: false,
    });
    expect(readRepoUrl('export const OTHER = 1;\n')).toEqual({ ok: false });
    expect(readRepoUrl("export const REPO_URL = 'a\\'b';")).toEqual({ ok: false });
    expect(readRepoUrl('export const REPO_URL = `x`;')).toEqual({ ok: false });
    expect(readRepoUrl("export let REPO_URL = '';")).toEqual({ ok: false });
    expect(readRepoUrl("export const REPO_URL: number = '';")).toEqual({ ok: false });
  });
});

describe('isValidRepoUrl', () => {
  it('follows the isRepoUrl rule on examples', () => {
    expect(isValidRepoUrl('')).toBe(true);
    expect(isValidRepoUrl(REPO)).toBe(true);
    expect(isValidRepoUrl('https://github.com/a/a.github.io')).toBe(false);
    expect(isValidRepoUrl('https://github.com/A/a.GitHub.io')).toBe(false);
    expect(isValidRepoUrl(`${REPO}/`)).toBe(false);
    expect(isValidRepoUrl('https://github.com/-a/b')).toBe(false);
    expect(isValidRepoUrl('https://github.com/a/..')).toBe(false);
  });
});
