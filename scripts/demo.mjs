// The try-it page's Demo_Build and Demo_Server. Builds src/demo/ (index.html, main.ts and
// everything it imports, including the real renderers from src/content/) into dist-demo/
// with Vite's JavaScript API, then runs the Demo_Check on the result.
//
//   npm run build:demo   build into dist-demo/ and check it; exit 1 on any problem
//   npm run demo         the same, then serve dist-demo/ at http://127.0.0.1:4174/
//
// With --serve, Demo_Check problems are printed as warnings and the page is served anyway,
// so the page can be worked on before REPO_URL is set; a build error serves nothing. The
// deploy stays protected because the Pages_Workflow runs build:demo, which fails. This
// script writes only to dist-demo/: never to dist/ or .fixture/.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { checkDemo, readRepoUrl } from './demo-check.mjs';
import { demoViteConfig } from './demo-config.mjs';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const config = demoViteConfig(rootDir);
const serve = process.argv.includes('--serve');

function describeError(error) {
  return error instanceof Error ? error.message : String(error);
}

/** Reads REPO_URL from src/demo/links.ts, or `{ ok: false }` when the file cannot be read. */
function repoFromSource() {
  try {
    return readRepoUrl(readFileSync(path.join(rootDir, 'src', 'demo', 'links.ts'), 'utf8'));
  } catch {
    return { ok: false };
  }
}

async function main() {
  try {
    await build(config);
  } catch (error) {
    console.error(`demo build failed: ${describeError(error)}`);
    process.exitCode = 1;
    return;
  }

  const problems = checkDemo(config.build.outDir, repoFromSource());
  if (problems.length > 0) {
    const label = serve ? 'demo check warning' : 'demo check problem';
    for (const problem of problems) console.error(`${label}: ${problem}`);
    if (!serve) {
      process.exitCode = 1;
      return;
    }
  } else {
    console.log('demo check passed');
  }

  if (!serve) return;
  try {
    const server = await preview(config);
    server.printUrls();
    console.log('Press Ctrl+C to stop.');
  } catch (error) {
    console.error(`demo server failed to start: ${describeError(error)}`);
    process.exitCode = 1;
  }
}

await main();
