import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { rgbFromHex } from '../../src/content/shared/colour';
import { PAGE_COLOURS } from '../../src/demo/palette';
import { HOW_IT_WORKS_FACTS, ruleTexts } from '../../src/demo/rules';
import { DEFAULT_CONFIG } from '../../src/engine';

// The static files of the try-it page: the text that must show without scripts is in
// index.html and must equal what the script builds from the engine defaults (Requirements
// 3.3, 4.1, 4.5, 5.6); the page policy, landmarks and script tag (2.2, 2.5, 16.6); and the
// stylesheet's colour, font, animation, calm and focus rules (2.4, 14.5, 16.2, 18.3), plus
// the containing-block rule for every ancestor of a Mount_Point (design: phone renderer
// mount).

const demoDir = new URL('../../src/demo/', import.meta.url);
const html = readFileSync(new URL('index.html', demoDir), 'utf8');
const css = readFileSync(new URL('styles.css', demoDir), 'utf8');

const HEADLINE = 'Bad Reception';
const SENTENCE =
  'A Chrome extension that makes YouTube fade like an old TV and social feeds fade like an ' +
  'old phone the longer you watch. At zero the site is off the air and blocked until signal ' +
  'returns.';
const INSTALL_STEPS = [
  'Get the source code from the repository (link below).',
  'In the folder, run npm install and then npm run build.',
  'Open chrome://extensions in Chrome, turn on Developer mode, choose Load unpacked and pick the dist folder.',
] as const;
const POLICY_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self'",
  "connect-src 'none'",
  "font-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
] as const;

/** The visible text of an HTML fragment: tags removed, entities for &, < and > decoded,
 * whitespace collapsed. */
function textOf(fragment: string): string {
  return fragment
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:!?)])/g, '$1')
    .trim();
}

/** The body of the first element matching `open` up to its closing tag. */
function elementBody(source: string, tag: string, attrPattern: RegExp): string {
  const pattern = new RegExp(`<${tag}\\b[^>]*>`, 'gi');
  for (const match of source.matchAll(pattern)) {
    if (!attrPattern.test(match[0])) continue;
    const start = (match.index ?? 0) + match[0].length;
    const end = source.indexOf(`</${tag}>`, start);
    return source.slice(start, end === -1 ? source.length : end);
  }
  return '';
}

function count(pattern: RegExp): number {
  return Array.from(html.matchAll(pattern)).length;
}

describe('index.html text', () => {
  const pageText = textOf(html);

  it('holds the headline and the explanation sentence (Requirements 3.2, 3.3)', () => {
    expect(textOf(elementBody(html, 'h1', /./))).toBe(HEADLINE);
    expect(textOf(elementBody(html, 'p', /class="lede"/))).toBe(SENTENCE);
  });

  it('holds exactly the four Rule_Texts of DEFAULT_CONFIG, in order (Requirement 4.1)', () => {
    ruleTexts(DEFAULT_CONFIG).forEach((rule, index) => {
      expect(textOf(elementBody(html, 'p', new RegExp(`id="rule-${String(index)}"`)))).toBe(rule);
    });
    const positions = ruleTexts(DEFAULT_CONFIG).map((rule) => pageText.indexOf(rule));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('holds the three How_It_Works facts (Requirement 4.5)', () => {
    const facts = elementBody(html, 'ul', /class="facts"/);
    const items = Array.from(facts.matchAll(/<li>([\s\S]*?)<\/li>/g), (m) => textOf(m[1] ?? ''));
    expect(items).toEqual([...HOW_IT_WORKS_FACTS]);
  });

  it('holds the three Install_Steps as a numbered list (Requirement 5.6)', () => {
    const steps = elementBody(html, 'ol', /class="steps"/);
    const items = Array.from(steps.matchAll(/<li>([\s\S]*?)<\/li>/g), (m) => textOf(m[1] ?? ''));
    expect(items).toEqual([...INSTALL_STEPS]);
    expect(steps).toContain('<code>chrome://extensions</code>');
  });

  it('holds the no-script line and the footer line', () => {
    expect(textOf(elementBody(html, 'noscript', /./))).toBe('The demonstration needs JavaScript.');
    expect(textOf(elementBody(html, 'footer', /./))).toBe('All artwork on this page is drawn in code.');
  });
});

describe('index.html structure', () => {
  it('has one header, one main and one footer (Requirement 16.6)', () => {
    expect(count(/<header\b/g)).toBe(1);
    expect(count(/<main\b/g)).toBe(1);
    expect(count(/<footer\b/g)).toBe(1);
  });

  it('has one script, a module loaded by a relative src, and no inline script (Requirement 2.5)', () => {
    const scripts = Array.from(html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g));
    expect(scripts).toHaveLength(1);
    const [attrs = '', body = ''] = [scripts[0]?.[1], scripts[0]?.[2]];
    expect(attrs).toMatch(/\btype="module"/);
    expect(attrs).toMatch(/\bsrc="\.\/main\.ts"/);
    expect(body.trim()).toBe('');
  });

  it('has no on… event attribute', () => {
    expect(html).not.toMatch(/<[^>]*\son[a-z]+\s*=/i);
  });

  it('sets a policy with every required directive (Requirement 2.2)', () => {
    const meta = html.match(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"/);
    expect(meta).not.toBeNull();
    const directives = (meta?.[1] ?? '').split(';').map((d) => d.trim().replace(/\s+/g, ' '));
    for (const wanted of POLICY_DIRECTIVES) expect(directives).toContain(wanted);
  });

  it('declares a relative page icon (Requirement 1.8)', () => {
    const icon = html.match(/<link\s+rel="icon"[^>]*href="([^"]+)"/);
    expect(icon?.[1]).toBe('../../public/icons/icon-32.png');
  });

  it('links to no chrome: address (Requirement 5.7)', () => {
    expect(html).not.toMatch(/href\s*=\s*["']?\s*chrome:/i);
  });

  it('has the empty demonstration area the script fills', () => {
    expect(html).toMatch(/<section id="demo"[^>]*><\/section>/);
  });
});

describe('styles.css', () => {
  /** The stylesheet with comments removed. */
  const code = css.replace(/\/\*[\s\S]*?\*\//g, ' ');

  it('loads no font and runs no keyframe animation (Requirements 2.4, 14.5)', () => {
    expect(code).not.toMatch(/@font-face/i);
    expect(code).not.toMatch(/@keyframes/i);
    expect(code).not.toMatch(/url\(\s*['"]?\s*(https?:)?\/\//i);
  });

  it('defines no colour outside the Page_Palette (Requirement 18.3)', () => {
    const known = new Set(PAGE_COLOURS.map((c) => `${c.r},${c.g},${c.b}`));
    const hexes = Array.from(code.matchAll(/#[0-9a-fA-F]{3,8}\b/g), (m) => m[0]);
    expect(hexes.length).toBeGreaterThan(0);
    for (const hex of hexes) {
      expect(hex.length, hex).toBe(7);
      const c = rgbFromHex(hex);
      expect(known.has(`${c.r},${c.g},${c.b}`), hex).toBe(true);
    }
    expect(code).not.toMatch(/\brgba?\(/i);
    expect(code).not.toMatch(/\bhsla?\(/i);
    expect(code).not.toMatch(
      /:\s*[^;{}]*\b(black|white|red|green|blue|gray|grey|orange|yellow|purple)\b/i,
    );
  });

  it('turns off transitions, animations and smooth scrolling in calm mode (Requirement 14.5)', () => {
    expect(code).toMatch(/html\.calm \*,\s*html\.calm \*::before,\s*html\.calm \*::after\s*\{[^}]*transition: none !important;[^}]*animation: none !important;[^}]*scroll-behavior: auto !important;/);
  });

  it('uses only 120 ms transitions', () => {
    const durations = Array.from(code.matchAll(/transition:\s*([^;]+);/g), (m) => m[1] ?? '');
    for (const value of durations) {
      if (value.trim() === 'none !important') continue;
      for (const ms of value.matchAll(/(\d+)ms/g)) expect(ms[1]).toBe('120');
    }
  });

  it('draws a focus outline of at least 3 px (Requirement 16.2)', () => {
    const rule = code.match(/(?:^|\})\s*:focus-visible\s*\{([^}]*)\}/);
    expect(rule).not.toBeNull();
    const width = rule?.[1]?.match(/outline:\s*(\d+(?:\.\d+)?)px\s+solid/);
    expect(Number(width?.[1])).toBeGreaterThanOrEqual(3);
    expect(rule?.[1]).toMatch(/outline-offset:\s*2px/);
  });

  it('switches the headline under scripting: none (Requirement 16.9)', () => {
    expect(code).toMatch(/@media \(scripting: none\)/);
  });

  it('gives the TV_Screen a 4:3 aspect ratio and the Stage_Name 1.75 rem', () => {
    expect(code).toMatch(/\.tv-screen\s*\{[^}]*aspect-ratio:\s*4 \/ 3;/);
    expect(code).toMatch(/\.stage-name\s*\{[^}]*font-size:\s*1\.75rem;/);
  });

  it('sets no containing-block or backdrop-breaking property on an ancestor of a Mount_Point', () => {
    const ANCESTORS = new Set([
      'html',
      'body',
      'main',
      '#demo',
      '.demo',
      '.devices',
      '.device',
      '.device-tv',
      '.device-phone',
      '.tv',
      '.tv-face',
      '.tv-bezel',
      '.tv-screen',
      '.phone',
      '.phone-face',
      '.phone-glass',
      '.phone-screen',
    ]);
    const FORBIDDEN =
      /(^|[;{\s])(transform|filter|backdrop-filter|perspective|contain|will-change|mask|-webkit-mask|mix-blend-mode)\s*:|(^|[;{\s])opacity\s*:\s*(0?\.\d+|0)\s*(;|$)/;
    const flat = code.replace(/@media[^{]*\{/g, '');
    let checked = 0;
    for (const match of flat.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selectors = (match[1] ?? '').split(',').map((s) => s.trim());
      const body = match[2] ?? '';
      for (const selector of selectors) {
        if (selector.includes('::')) continue;
        const last = selector.split(/[\s>+~]+/).pop() ?? '';
        const tokens = last.replace(/:[a-z-]+(\([^)]*\))?/g, '').match(/(^[a-z]+)|([.#][\w-]+)/g) ?? [];
        if (!tokens.some((token) => ANCESTORS.has(token))) continue;
        checked += 1;
        expect(FORBIDDEN.test(body), `${selector} { ${body.trim()} }`).toBe(false);
      }
    }
    expect(checked).toBeGreaterThan(10);
  });
});
