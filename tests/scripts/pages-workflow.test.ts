import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// The Pages_Workflow (Requirement 22), read as text: the file is small and fixed, so a
// line-level check is enough and needs no YAML parser.

const text = readFileSync(new URL('../../.github/workflows/pages.yml', import.meta.url), 'utf8');
const lines = text.split(/\r?\n/);

/** The lines of one job, from its `  name:` line to the next job or the end. */
function job(name: string): string {
  const start = lines.findIndex((line) => line === `  ${name}:`);
  if (start === -1) return '';
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^ {2}[\w-]+:\s*$/.test(lines[i] ?? '')) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

/** The `permissions:` block of a job, as `key: value` strings. */
function permissions(jobText: string): string[] {
  const jobLines = jobText.split('\n');
  const start = jobLines.findIndex((line) => line.trim() === 'permissions:');
  if (start === -1) return [];
  const out: string[] = [];
  for (const line of jobLines.slice(start + 1)) {
    if (!/^ {6}\S/.test(line)) break;
    out.push(line.trim());
  }
  return out;
}

describe('pages.yml', () => {
  it('runs on pushes to main and on manual dispatch (22.1)', () => {
    expect(text).toMatch(/^on:\n {2}push:\n {4}branches: \[main\]\n {2}workflow_dispatch:/m);
  });

  it('grants nothing at the top level (22.6)', () => {
    expect(lines).toContain('permissions: {}');
  });

  it('runs one deployment at a time without cancelling (22.7)', () => {
    expect(text).toMatch(/^concurrency:\n {2}group: pages\n {2}cancel-in-progress: false$/m);
  });

  it('tests, lints and builds in order on Node 22, then uploads dist-demo (22.2)', () => {
    const build = job('build');
    expect(build).toContain('node-version: 22');
    const order = ['run: npm ci', 'run: npm test', 'run: npm run lint', 'run: npm run build:demo'];
    const positions = order.map((step) => build.indexOf(step));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
    const checkout = build.indexOf('uses: actions/checkout@');
    const upload = build.indexOf('uses: actions/upload-pages-artifact@');
    expect(checkout).toBeGreaterThanOrEqual(0);
    expect(checkout).toBeLessThan(positions[0] ?? -1);
    expect(upload).toBeGreaterThan(positions[3] ?? Infinity);
    expect(build).toMatch(/path: dist-demo$/m);
  });

  it('gives the build job only contents: read (22.6)', () => {
    expect(permissions(job('build'))).toEqual(['contents: read']);
  });

  it('deploys after the build to github-pages with only pages and id-token (22.3, 22.4, 22.6)', () => {
    const deploy = job('deploy');
    expect(deploy).toContain('needs: build');
    expect(permissions(deploy).sort()).toEqual(['id-token: write', 'pages: write']);
    expect(deploy).toContain('name: github-pages');
    expect(deploy).toContain('url: ${{ steps.deployment.outputs.page_url }}');
    expect(deploy).toMatch(/- id: deployment\n\s+uses: actions\/deploy-pages@v\d+/);
  });

  it('uses only GitHub actions pinned to a major tag (22.5)', () => {
    const uses = Array.from(text.matchAll(/uses:\s*(\S+)/g), (m) => m[1] ?? '');
    expect(uses.length).toBeGreaterThanOrEqual(4);
    for (const action of uses) expect(action).toMatch(/^actions\/[\w-]+@v\d+$/);
  });

  it('references no secret (22.6)', () => {
    expect(text).not.toMatch(/secrets\./);
  });
});
