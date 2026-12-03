import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as intentModule from '../../src/intent/index';
import {
  UNTRACKED,
  classify,
  initialTabState,
  pageKey,
  reduceTab,
  toViewingContext,
  type Classification,
  type Site,
  type Surface,
  type TabState,
} from '../../src/intent/index';

describe('intent public entry point', () => {
  it('classifies one page on each Site', () => {
    const cases: readonly [string, Classification][] = [
      [
        'https://www.youtube.com/shorts/abc123',
        { intent: 'passive', mode: 'tv', site: 'youtube', surface: 'shorts' },
      ],
      [
        'https://x.com/messages',
        { intent: 'intentional', mode: 'phone', site: 'x', surface: 'messages' },
      ],
      [
        'https://www.instagram.com/reels/',
        { intent: 'passive', mode: 'phone', site: 'instagram', surface: 'reels' },
      ],
    ];
    const sites = new Set<Site | null>();
    for (const [url, expected] of cases) {
      const result = classify(url);
      expect(result).toEqual(expected);
      sites.add(result.site);
    }
    expect([...sites].sort()).toEqual(['instagram', 'x', 'youtube']);
    expect(classify('https://example.com/')).toBe(UNTRACKED);
  });

  it('runs one reducer step from a new Visit', () => {
    const url = 'https://www.youtube.com/watch?v=abc123';
    const next: TabState = reduceTab(initialTabState, url);
    const surface: Surface | null = next.classification.surface;
    expect(surface).toBe('watch');
    expect(next.classification.intent).toBe('intentional');
    expect(next.currentUrl).toBe(url);
    expect(next.currentKey).toBe(pageKey(url));
    expect(initialTabState.classification).toBe(UNTRACKED);
  });

  it('maps an Intent to the engine viewing context', () => {
    expect(toViewingContext('passive')).toBe('passive');
    expect(toViewingContext('intentional')).toBe('intentional');
    expect(toViewingContext(UNTRACKED.intent)).toBe('away');
  });

  it('exports only the public runtime values', () => {
    expect(Object.keys(intentModule).sort()).toEqual([
      'UNTRACKED',
      'classify',
      'initialTabState',
      'pageKey',
      'reduceTab',
      'toViewingContext',
    ]);
  });
});

/** Source text with comments blanked, and a copy with string contents blanked too. */
interface StrippedSource {
  readonly code: string;
  readonly bare: string;
}

/**
 * Blanks line and block comments, and (in `bare`) the contents of string and
 * template literals, keeping `${...}` expressions as code. Newlines are kept.
 * Regex literals are left as code; the intent sources have none containing a
 * quote, a backtick or a comment marker.
 */
function stripSource(source: string): StrippedSource {
  let code = '';
  let bare = '';
  let i = 0;
  const depths: number[] = [];
  const keep = (text: string): void => {
    code += text;
    bare += text;
  };
  const blankLiteral = (text: string): void => {
    code += text;
    bare += text.replace(/[^\n]/g, ' ');
  };
  const erase = (text: string): void => {
    const blanked = text.replace(/[^\n]/g, ' ');
    code += blanked;
    bare += blanked;
  };
  const templateText = (): void => {
    while (i < source.length) {
      const ch = source[i] ?? '';
      if (ch === '\\') {
        blankLiteral(source.slice(i, i + 2));
        i += 2;
      } else if (ch === '`') {
        keep(ch);
        i += 1;
        return;
      } else if (ch === '$' && source[i + 1] === '{') {
        keep('${');
        i += 2;
        depths.push(0);
        return;
      } else {
        blankLiteral(ch);
        i += 1;
      }
    }
  };

  while (i < source.length) {
    const ch = source[i] ?? '';
    const next = source[i + 1];
    if (ch === '/' && next === '/') {
      const end = source.indexOf('\n', i);
      const stop = end === -1 ? source.length : end;
      erase(source.slice(i, stop));
      i = stop;
    } else if (ch === '/' && next === '*') {
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      erase(source.slice(i, stop));
      i = stop;
    } else if (ch === "'" || ch === '"') {
      let j = i + 1;
      while (j < source.length && source[j] !== ch && source[j] !== '\n') {
        j += source[j] === '\\' ? 2 : 1;
      }
      keep(ch);
      blankLiteral(source.slice(i + 1, j));
      keep(source.slice(j, j + 1));
      i = j + 1;
    } else if (ch === '`') {
      keep(ch);
      i += 1;
      templateText();
    } else {
      const top = depths.length - 1;
      const depth = depths[top];
      if (depth !== undefined && ch === '}' && depth === 0) {
        depths.pop();
        keep(ch);
        i += 1;
        templateText();
        continue;
      }
      if (depth !== undefined && ch === '{') depths[top] = depth + 1;
      if (depth !== undefined && ch === '}') depths[top] = depth - 1;
      keep(ch);
      i += 1;
    }
  }
  return { code, bare };
}

const FORBIDDEN: readonly [string, RegExp][] = [
  ['chrome', /\bchrome\b/],
  ['document', /\bdocument\b/],
  ['window', /\bwindow\b/],
  ['location', /\blocation\b/],
  ['localStorage', /\blocalStorage\b/],
  ['sessionStorage', /\bsessionStorage\b/],
  ['setTimeout', /\bsetTimeout\b/],
  ['setInterval', /\bsetInterval\b/],
  ['Date.now', /\bDate\s*\.\s*now\b/],
  ['performance.now', /\bperformance\s*\.\s*now\b/],
  ['export default', /\bexport\s+default\b/],
  ['any type', /:\s*any\b|<\s*any\b|\bas\s+any\b|\|\s*any\b|\bany\s*\[\]/],
  ['dynamic import or require', /\bimport\s*\(|\brequire\s*\(/],
];

/** Static import and export-from statements: groups are kind, `type `, quote, specifier. */
const IMPORT_STATEMENT =
  /\b(import|export)\s+(type\s+)?(?:\{[^}]*\}|\*(?:\s+as\s+\w+)?|\w+(?:\s*,\s*\{[^}]*\})?)\s*from\s*(['"])([^'"\n]*)\3/g;

const SIDE_EFFECT_IMPORT = /\bimport\s*['"]/;

const ANY_FROM = /\bfrom\s*['"]/g;

const ENGINE_SPECIFIER = /^\.\.\/engine(\/[\w.-]+)*$/;

/** Lists every rule a source file breaks, as human-readable labels. */
function findViolations(source: string): string[] {
  const { code, bare } = stripSource(source);
  const violations: string[] = [];
  for (const [label, pattern] of FORBIDDEN) {
    if (pattern.test(bare)) violations.push(label);
  }
  if (SIDE_EFFECT_IMPORT.test(code)) violations.push('side-effect import');
  const statements = [...code.matchAll(IMPORT_STATEMENT)];
  const fromCount = [...code.matchAll(ANY_FROM)].length;
  if (fromCount !== statements.length) violations.push('unrecognised import or export');
  for (const statement of statements) {
    const [, kind, typeOnly, , specifier = ''] = statement;
    if (specifier.startsWith('./') && !specifier.includes('..')) continue;
    if (kind === 'import' && typeOnly !== undefined && ENGINE_SPECIFIER.test(specifier)) continue;
    violations.push(`import from ${specifier}`);
  }
  return violations;
}

describe('intent portability', () => {
  const dir = new URL('../../src/intent/', import.meta.url);
  const files = readdirSync(dir).filter((name) => name.endsWith('.ts'));

  it('finds the intent source files', () => {
    expect(files).toEqual(
      expect.arrayContaining([
        'classify.ts',
        'hosts.ts',
        'index.ts',
        'reducer.ts',
        'surface.ts',
        'url.ts',
      ]),
    );
  });

  it('ignores comments and strings but catches code', () => {
    const clean = [
      '/** Not the document, window or location; any string. */',
      '// chrome.storage and setTimeout and export default',
      "const a = 'document window location: any';",
      'const b = `${a}//window ${`location`}`;',
      "import type { ViewingContext } from '../engine/sanitise';",
      "import { siteForHost } from './hosts';",
    ].join('\n');
    expect(findViolations(clean)).toEqual([]);

    const dirty = [
      'const x: any = document.title;',
      'const t = `${window.name}`;',
      'export default x;',
      "import { advanceSignal } from '../engine/signal';",
      "import type { Stage } from '../content/shared/stages';",
      "import fc from 'fast-check';",
    ].join('\n');
    expect(findViolations(dirty)).toEqual([
      'document',
      'window',
      'export default',
      'any type',
      'import from ../engine/signal',
      'import from ../content/shared/stages',
      'import from fast-check',
    ]);
  });

  it.each(files)('%s uses no forbidden API, any type or outside import', (name) => {
    const text = readFileSync(new URL(name, dir), 'utf8');
    expect(findViolations(text), name).toEqual([]);
  });
});
