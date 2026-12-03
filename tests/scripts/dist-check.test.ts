import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { FORBIDDEN_CODE, checkDist } from '../../scripts/dist-check.mjs';

const ICONS = {
  '16': 'icons/icon-16.png',
  '32': 'icons/icon-32.png',
  '48': 'icons/icon-48.png',
  '128': 'icons/icon-128.png',
};

function cleanManifest(): Record<string, unknown> {
  return {
    manifest_version: 3,
    name: 'Bad Reception',
    version: '0.1.0',
    permissions: ['storage', 'alarms'],
    background: { service_worker: 'service-worker.js', type: 'module' },
    content_scripts: [
      { matches: ['*://www.youtube.com/*'], js: ['content/tv.js'] },
      { matches: ['*://x.com/*'], js: ['content/phone.js'] },
    ],
    icons: ICONS,
    action: { default_icon: ICONS, default_title: 'Bad Reception', default_popup: 'popup.html' },
  };
}

// Minified-looking bundles that use tokens close to the forbidden ones without being
// module statements or network calls, so the clean case also guards false positives.
const CLEAN_WORKER = 'const s={get:()=>1};function prefetch(){return s}export{prefetch as p};\n';
const CLEAN_CONTENT =
  '(function(){"use strict";const e={import:1,export:2};var t=e.import;' +
  'var exports=t;function retrieval(){return exports}retrieval();})();\n';
// The popup page as the Build writes it, plus near misses: a commented-out inline
// script and attributes that contain "on" without starting with it.
const CLEAN_POPUP_HTML =
  '<!doctype html><html lang="en"><head><meta charset="utf-8" />' +
  '<title>Bad Reception</title><link rel="stylesheet" href="popup.css" />' +
  '<script src="popup.js" defer></script><!-- <script>old()</script> --></head>' +
  '<body><main data-tone="on" aria-label="Signal on"></main></body></html>\n';

const folders: string[] = [];

afterEach(() => {
  for (const folder of folders.splice(0)) {
    rmSync(folder, { recursive: true, force: true });
  }
});

interface Fixture {
  manifest?: Record<string, unknown> | string;
  files?: Record<string, string>;
  omit?: string[];
}

function makeDist({ manifest = cleanManifest(), files = {}, omit = [] }: Fixture = {}): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'dist-check-'));
  folders.push(dir);
  const all: Record<string, string> = {
    'service-worker.js': CLEAN_WORKER,
    'content/tv.js': CLEAN_CONTENT,
    'content/phone.js': CLEAN_CONTENT,
    'popup.html': CLEAN_POPUP_HTML,
    'popup.js': CLEAN_CONTENT,
    'popup.css': 'main{color:var(--text)}\n',
    ...Object.fromEntries(Object.values(ICONS).map((icon): [string, string] => [icon, 'png'])),
    ...files,
  };
  for (const [name, text] of Object.entries(all)) {
    if (omit.includes(name)) continue;
    const full = path.join(dir, name);
    mkdirSync(path.dirname(full), { recursive: true });
    writeFileSync(full, text);
  }
  if (!omit.includes('manifest.json')) {
    const text = typeof manifest === 'string' ? manifest : JSON.stringify(manifest);
    writeFileSync(path.join(dir, 'manifest.json'), text);
  }
  return dir;
}

describe('FORBIDDEN_CODE', () => {
  it('holds the labels for dynamic code and every network API', () => {
    const labels = FORBIDDEN_CODE.map(({ label }) => label);
    for (const label of [
      'eval(',
      'new Function',
      'fetch(',
      'XMLHttpRequest',
      'WebSocket',
      'EventSource',
      'sendBeacon',
    ]) {
      expect(labels).toContain(label);
    }
  });
});

describe('checkDist', () => {
  it('passes a clean folder', () => {
    expect(checkDist(makeDist())).toEqual([]);
  });

  it.each([
    ['eval(', 'eval("1")'],
    ['new Function', 'new Function("return 1")'],
    ['fetch(', 'fetch("https://example.com")'],
    ['XMLHttpRequest', 'new XMLHttpRequest()'],
    ['WebSocket', 'new WebSocket("wss://example.com")'],
    ['EventSource', 'new EventSource("/s")'],
    ['sendBeacon', 'navigator.sendBeacon("/b")'],
  ])('reports %s in the worker, a content bundle and any other script', (label, code) => {
    const dir = makeDist({
      files: {
        'service-worker.js': `${CLEAN_WORKER}${code};`,
        'content/tv.js': `(function(){${code}})();`,
        'chunks/extra.js': `${code};`,
      },
    });
    expect(checkDist(dir)).toEqual([
      `bundle service-worker.js contains ${label}`,
      `bundle content/tv.js contains ${label}`,
      `bundle chunks/extra.js contains ${label}`,
    ]);
  });

  it.each([
    ['export{a};', 'an import or export statement'],
    ['(function(){})();export default 1;', 'an import or export statement'],
    ['import{a}from"./a.js";a();', 'an import or export statement'],
    ['(function(){})();\nimport x from "./x.js";', 'an import or export statement'],
    ['(function(){import("./late.js")})();', 'import('],
  ])('reports a module construct in a content bundle: %s', (code, finding) => {
    const dir = makeDist({ files: { 'content/phone.js': code } });
    expect(checkDist(dir)).toEqual([`content bundle content/phone.js contains ${finding}`]);
  });

  it('reports a missing icon', () => {
    const dir = makeDist({ omit: ['icons/icon-48.png'] });
    expect(checkDist(dir)).toEqual(['manifest names a missing file: icons/icon-48.png']);
  });

  it('reports a missing worker or content bundle', () => {
    const dir = makeDist({ omit: ['service-worker.js', 'content/tv.js'] });
    expect(checkDist(dir)).toEqual([
      'manifest names a missing file: service-worker.js',
      'manifest names a missing file: content/tv.js',
    ]);
  });

  it('reports an extra permission', () => {
    const manifest = { ...cleanManifest(), permissions: ['storage', 'alarms', 'tabs'] };
    const problems = checkDist(makeDist({ manifest }));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('manifest permissions must be exactly storage and alarms');
  });

  it('reports host and optional permissions', () => {
    const manifest = {
      ...cleanManifest(),
      host_permissions: ['*://x.com/*'],
      optional_permissions: [],
      optional_host_permissions: [],
    };
    expect(checkDist(makeDist({ manifest }))).toEqual([
      'manifest must not declare host_permissions',
      'manifest must not declare optional_permissions',
      'manifest must not declare optional_host_permissions',
    ]);
  });

  it('reports a missing or unparseable manifest without throwing', () => {
    const missing = checkDist(makeDist({ omit: ['manifest.json'] }));
    const broken = checkDist(makeDist({ manifest: '{ not json' }));
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatch(/^manifest\.json is missing/);
    expect(broken).toHaveLength(1);
    expect(broken[0]).toMatch(/^manifest\.json cannot be parsed/);
  });

  describe('popup', () => {
    const page = (head: string, body = '<main></main>'): string =>
      `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;

    it('skips the popup checks when the manifest declares no popup', () => {
      const manifest = {
        ...cleanManifest(),
        action: { default_icon: ICONS, default_title: 'Bad Reception' },
      };
      const dir = makeDist({ manifest, omit: ['popup.html', 'popup.js', 'popup.css'] });
      expect(checkDist(dir)).toEqual([]);
    });

    it('reports a missing popup.html', () => {
      const dir = makeDist({ omit: ['popup.html'] });
      expect(checkDist(dir)).toEqual(['manifest names a missing file: popup.html']);
    });

    it('reports an inline script', () => {
      const html = page('<script src="popup.js"></script><script>start()</script>');
      const dir = makeDist({ files: { 'popup.html': html } });
      expect(checkDist(dir)).toEqual(['popup.html contains a script element without a src']);
    });

    it('reports an onclick attribute', () => {
      const html = page('<script src="popup.js"></script>', '<main onclick="go()"></main>');
      const dir = makeDist({ files: { 'popup.html': html } });
      expect(checkDist(dir)).toEqual(['popup.html has an inline handler attribute: onclick']);
    });

    it('reports a missing popup.js', () => {
      const dir = makeDist({ omit: ['popup.js'] });
      expect(checkDist(dir)).toEqual(['popup.html loads a missing script: popup.js']);
    });

    it('reports fetch( and eval( in popup.js', () => {
      const dir = makeDist({ files: { 'popup.js': '(function(){eval("1");fetch("/x")})();' } });
      expect(checkDist(dir)).toEqual([
        'bundle popup.js contains eval(',
        'bundle popup.js contains fetch(',
      ]);
    });

    it.each([
      ['import{a}from"./a.js";a();', 'an import or export statement'],
      ['(function(){import("./late.js")})();', 'import('],
    ])('reports a module construct in popup.js: %s', (code, finding) => {
      const dir = makeDist({ files: { 'popup.js': code } });
      expect(checkDist(dir)).toEqual([`popup script popup.js contains ${finding}`]);
    });
  });
});
