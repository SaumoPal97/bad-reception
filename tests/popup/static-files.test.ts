import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { paletteCssVariables } from '../../src/popup/palette';

// popup.html and popup.css are static files, so these checks read them as text. The page
// loads its script and stylesheet only by file (Requirements 20.1, 20.2); the stylesheet
// takes every colour from the Popup_Palette (Requirement 14.1), loads no font or remote
// file (Requirement 14.3), sets the 320 px layout width (Requirement 1.2), draws a focus
// outline of at least 2 px (Requirement 15.4) and turns off every transition and
// animation in calm mode (Requirement 17.1).

const popupDir = new URL('../../src/popup/', import.meta.url);

function read(name: string): string {
  return readFileSync(new URL(name, popupDir), 'utf8');
}

const html = read('popup.html').replace(/<!--[\s\S]*?-->/g, '');
const css = stripCssComments(read('popup.css'));

const PALETTE_NAMES: ReadonlySet<string> = new Set(paletteCssVariables().map(([name]) => name));

// ---------------------------------------------------------------------------------------
// HTML helpers
// ---------------------------------------------------------------------------------------

interface Tag {
  readonly name: string;
  readonly attributes: ReadonlyMap<string, string>;
}

/** Every start tag with its attributes (names lowercased; a bare attribute is ''). */
function startTags(source: string): Tag[] {
  return Array.from(source.matchAll(/<([a-zA-Z][\w-]*)([^>]*)>/g), (match) => {
    const attributes = new Map<string, string>();
    const attributePattern = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    for (const attribute of (match[2] ?? '').matchAll(attributePattern)) {
      const name = (attribute[1] ?? '').toLowerCase();
      attributes.set(name, attribute[2] ?? attribute[3] ?? attribute[4] ?? '');
    }
    return { name: (match[1] ?? '').toLowerCase(), attributes };
  });
}

// ---------------------------------------------------------------------------------------
// CSS helpers
// ---------------------------------------------------------------------------------------

function stripCssComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ');
}

interface Rule {
  /** The selector list, or the text before the brace. */
  readonly selector: string;
  readonly declarations: readonly Declaration[];
}

interface Declaration {
  readonly property: string;
  readonly value: string;
}

/** Every innermost `selector { declarations }` block, at any nesting depth. */
function rules(source: string): Rule[] {
  return Array.from(source.matchAll(/([^{}]*)\{([^{}]*)\}/g), (match) => ({
    selector: (match[1] ?? '').trim().replace(/\s+/g, ' '),
    declarations: declarations(match[2] ?? ''),
  }));
}

function declarations(body: string): Declaration[] {
  const out: Declaration[] = [];
  for (const part of body.split(';')) {
    const colon = part.indexOf(':');
    if (colon <= 0) continue;
    out.push({
      property: part.slice(0, colon).trim().toLowerCase(),
      value: part.slice(colon + 1).trim().replace(/\s+/g, ' '),
    });
  }
  return out;
}

function selectors(rule: Rule): string[] {
  return rule.selector.split(',').map((s) => s.trim());
}

function valueOf(rule: Rule, property: string): string | undefined {
  return rule.declarations.find((d) => d.property === property)?.value;
}

/** Every declaration value in the stylesheet. */
function allValues(source: string): string[] {
  return rules(source).flatMap((rule) => rule.declarations.map((d) => d.value));
}

const COLOUR_FUNCTION = /\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
const HEX_COLOUR = /#[0-9a-f]{3,8}\b/i;

/** The CSS named colours and system colours, lowercased. */
const NAMED_COLOURS: ReadonlySet<string> = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue ' +
    'blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk ' +
    'crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki ' +
    'darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue ' +
    'dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite ' +
    'gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki ' +
    'lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen ' +
    'lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen ' +
    'linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple ' +
    'mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred ' +
    'midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab ' +
    'orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip ' +
    'peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue ' +
    'saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue ' +
    'slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet ' +
    'wheat white whitesmoke yellow yellowgreen ' +
    'accentcolor accentcolortext activetext buttonborder buttonface buttontext canvas ' +
    'canvastext field fieldtext graytext highlight highlighttext linktext mark marktext ' +
    'selecteditem selecteditemtext visitedtext'
  ).split(' '),
);

/** A color-mix of two palette variables or `transparent`, each with an optional percentage. */
const MIX_ARGUMENT = String.raw`(?:var\(--br-[a-z-]+\)|transparent)(?:\s+\d+(?:\.\d+)?%)?`;
const ALLOWED_MIX = new RegExp(
  String.raw`color-mix\(\s*in\s+srgb\s*,\s*${MIX_ARGUMENT}\s*,\s*${MIX_ARGUMENT}\s*\)`,
  'g',
);

/** Every colour literal and unlisted colour source in a stylesheet, for the test message. */
function colourProblems(source: string): string[] {
  const problems: string[] = [];
  for (const value of allValues(source)) {
    if (HEX_COLOUR.test(value)) problems.push(`hex colour in "${value}"`);
    if (COLOUR_FUNCTION.test(value)) problems.push(`colour function in "${value}"`);
    const mixes = value.match(/color-mix\(/g)?.length ?? 0;
    const allowed = value.match(ALLOWED_MIX)?.length ?? 0;
    if (mixes !== allowed) problems.push(`color-mix not of palette variables in "${value}"`);
    const words = value.replace(/var\(\s*--[\w-]+\s*\)/g, ' ').match(/[a-zA-Z][\w-]*/g) ?? [];
    for (const word of words) {
      if (NAMED_COLOURS.has(word.toLowerCase())) {
        problems.push(`named colour "${word}" in "${value}"`);
      }
    }
  }
  return problems;
}

/** Every `var(…)` reference that is not a bare Popup_Palette variable. */
function variableProblems(source: string): string[] {
  const problems: string[] = [];
  const references = source.match(/var\(/g)?.length ?? 0;
  const bare = Array.from(source.matchAll(/var\(\s*(--[\w-]+)\s*\)/g), (m) => m[1] ?? '');
  if (bare.length !== references) problems.push('a var() with a fallback or no name');
  for (const name of bare) {
    if (!PALETTE_NAMES.has(name)) problems.push(`unknown variable ${name}`);
  }
  for (const d of rules(source).flatMap((rule) => rule.declarations)) {
    if (d.property.startsWith('--')) problems.push(`custom property ${d.property} defined`);
  }
  return problems;
}

function pxValue(text: string | undefined): number {
  const match = /(\d+(?:\.\d+)?)px/.exec(text ?? '');
  return match ? Number(match[1]) : Number.NaN;
}

// ---------------------------------------------------------------------------------------
// popup.html
// ---------------------------------------------------------------------------------------

describe('popup.html', () => {
  const tags = startTags(html);

  it('is an English HTML5 page with a charset and the title "Bad Reception"', () => {
    expect(html.trimStart().toLowerCase().startsWith('<!doctype html>')).toBe(true);
    expect(tags.find((t) => t.name === 'html')?.attributes.get('lang')).toBe('en');
    expect(tags.some((t) => t.name === 'meta' && t.attributes.has('charset'))).toBe(true);
    expect(/<title>\s*Bad Reception\s*<\/title>/.test(html)).toBe(true);
  });

  it('loads exactly one script, popup.js by src with defer, and no inline script', () => {
    const scripts = tags.filter((t) => t.name === 'script');
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.attributes.get('src')).toBe('popup.js');
    expect(scripts[0]?.attributes.has('defer')).toBe(true);
    expect(/<script\b[^>]*>\s*<\/script>/.test(html)).toBe(true);
  });

  it('has no inline event handler attribute, no style element and no style attribute', () => {
    const handlers = tags.flatMap((t) =>
      Array.from(t.attributes.keys()).filter((name) => name.startsWith('on')),
    );
    expect(handlers).toEqual([]);
    expect(tags.filter((t) => t.name === 'style')).toEqual([]);
    expect(tags.filter((t) => t.attributes.has('style'))).toEqual([]);
  });

  it('loads one stylesheet, popup.css, by link', () => {
    const links = tags.filter((t) => t.name === 'link');
    const sheets = links.filter((t) => t.attributes.get('rel') === 'stylesheet');
    expect(sheets).toHaveLength(1);
    expect(sheets[0]?.attributes.get('href')).toBe('popup.css');
    expect(links).toHaveLength(1);
  });

  it('has one empty main root for the page builder', () => {
    expect(tags.filter((t) => t.name === 'main')).toHaveLength(1);
    expect(/<main\b[^>]*>\s*<\/main>/.test(html)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------
// popup.css
// ---------------------------------------------------------------------------------------

describe('popup.css', () => {
  const all = rules(css);

  it('has no colour literal: every colour is a palette variable, transparent or currentColor', () => {
    expect(colourProblems(css)).toEqual([]);
  });

  it('uses only var() names that paletteCssVariables() returns, and defines none itself', () => {
    expect(css.includes('var(--br-')).toBe(true);
    expect(variableProblems(css)).toEqual([]);
  });

  it('loads no font file and no other file, and has no keyframes or blinking', () => {
    expect(css).not.toMatch(/@font-face/i);
    expect(css).not.toMatch(/url\(/i);
    expect(css).not.toMatch(/@import/i);
    expect(css).not.toMatch(/@keyframes/i);
    expect(css).not.toMatch(/\bblink\b/i);
    const animations = all.flatMap((rule) =>
      rule.declarations.filter((d) => d.property === 'animation' || d.property.startsWith('animation-')),
    );
    for (const d of animations) expect(d.value).toMatch(/^none(\s*!important)?$/);
  });

  it('sets the body to 320 px wide with no margin', () => {
    const body = all.filter((rule) => selectors(rule).includes('body'));
    expect(body.some((rule) => valueOf(rule, 'width') === '320px')).toBe(true);
    expect(body.some((rule) => valueOf(rule, 'margin') === '0')).toBe(true);
  });

  it('draws text in the system font stack and never names another font', () => {
    const root = all.filter((rule) => selectors(rule).includes('.br-popup'));
    expect(root.some((rule) => valueOf(rule, 'font-family') === 'system-ui, sans-serif')).toBe(
      true,
    );
    for (const rule of all) {
      const family = valueOf(rule, 'font-family');
      if (family !== undefined) expect(family).toBe('system-ui, sans-serif');
      const font = valueOf(rule, 'font');
      if (font !== undefined) expect(font).toBe('inherit');
    }
  });

  it('draws a :focus-visible outline of at least 2 px in the focus ring with an outer ring', () => {
    // A `:not(:focus-visible)` rule only removes the mouse-focus outline, so it is skipped.
    const focus = all.filter((rule) =>
      rule.selector.replace(/:not\(:focus-visible\)/g, '').includes(':focus-visible'),
    );
    expect(focus.length).toBeGreaterThan(0);
    for (const rule of focus) {
      const outline = valueOf(rule, 'outline') ?? '';
      expect(pxValue(outline), rule.selector).toBeGreaterThanOrEqual(2);
      expect(outline, rule.selector).toContain('var(--br-focus-ring)');
      expect(valueOf(rule, 'box-shadow') ?? '', rule.selector).toContain(
        'var(--br-focus-ring-outer)',
      );
    }
    expect(focus.some((rule) => selectors(rule).includes('.br-popup :focus-visible'))).toBe(true);
  });

  it('turns off every transition and animation under .calm and under reduced motion', () => {
    const offEverything = (rule: Rule): boolean =>
      /^none(\s*!important)?$/.test(valueOf(rule, 'transition') ?? '') &&
      /^none(\s*!important)?$/.test(valueOf(rule, 'animation') ?? '');
    const calm = all.filter((rule) => selectors(rule).includes('.calm *'));
    expect(calm.length).toBeGreaterThan(0);
    expect(calm.every(offEverything)).toBe(true);
    expect(calm.some((rule) => selectors(rule).includes('.calm'))).toBe(true);

    const media = /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{([^{}]*\{[^{}]*\})/.exec(
      css,
    );
    expect(media).not.toBeNull();
    const reduced = rules(media?.[1] ?? '');
    expect(reduced.length).toBe(1);
    expect(reduced.every(offEverything)).toBe(true);
  });

  it('shows both canvases with image-rendering: pixelated', () => {
    for (const canvas of ['.br-title__art', '.br-meter']) {
      const pixelated = all.some(
        (rule) =>
          selectors(rule).includes(canvas) && valueOf(rule, 'image-rendering') === 'pixelated',
      );
      expect(pixelated, canvas).toBe(true);
    }
  });

  it('has a .visually-hidden class and keeps [hidden] as display: none', () => {
    expect(all.some((rule) => selectors(rule).includes('.visually-hidden'))).toBe(true);
    const hidden = all.filter((rule) => selectors(rule).includes('[hidden]'));
    expect(hidden.some((rule) => /^none(\s*!important)?$/.test(valueOf(rule, 'display') ?? ''))).toBe(
      true,
    );
  });

  it('collapses an empty Status_Line without display: none, and draws it in amber', () => {
    const empty = all.filter((rule) => selectors(rule).includes('.br-status.is-empty'));
    expect(empty.length).toBeGreaterThan(0);
    for (const rule of empty) {
      expect(valueOf(rule, 'display')).toBeUndefined();
      expect(valueOf(rule, 'padding')).toBe('0');
      expect(valueOf(rule, 'border')).toBe('0');
      expect(valueOf(rule, 'margin')).toBe('0');
    }
    for (const part of ['.br-status', '.br-demo-label']) {
      const amber = all.some(
        (rule) => selectors(rule).includes(part) && valueOf(rule, 'color') === 'var(--br-amber)',
      );
      expect(amber, part).toBe(true);
    }
  });
});

// ---------------------------------------------------------------------------------------
// The checkers themselves
// ---------------------------------------------------------------------------------------

describe('the stylesheet checkers', () => {
  it('catch colour literals, foreign variables and loose color-mix arguments', () => {
    const bad = [
      '.a { color: #fff; }',
      '.b { background: rgb(0 0 0); }',
      '.c { border-color: red; }',
      '.d { color: color-mix(in srgb, var(--br-green) 30%, white); }',
      '.e { color: Canvas; }',
    ];
    for (const sample of bad) expect(colourProblems(sample), sample).not.toEqual([]);
    expect(colourProblems('#br-id { color: var(--br-green); }')).toEqual([]);
    expect(
      colourProblems('.f { color: color-mix(in srgb, var(--br-green) 30%, transparent); }'),
    ).toEqual([]);
    expect(variableProblems('.g { color: var(--br-red); --br-x: 1px; }')).toHaveLength(2);
    expect(variableProblems('.h { color: var(--br-green, black); }')).not.toEqual([]);
    expect(variableProblems('.i { color: var(--br-dim-green); }')).toEqual([]);
  });
});
