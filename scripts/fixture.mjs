// Browser-check fixture: builds tests/browser/fixture/ (index.html, fixture.ts and the
// modules it imports from src/content/) into .fixture/ with Vite's JavaScript API. The
// fixture is a local test page only: it is not written to dist/ and is not in the release
// zip, and `configFile: false` keeps any vite.config and Vitest's config out of it.
//
//   npm run fixture        build into .fixture/
//   npm run fixture:serve  build, then serve .fixture/ at http://127.0.0.1:4173/
//
// Open the served page with URL parameters, for example
//   http://127.0.0.1:4173/?mode=tv&view=player&signal=30
//   http://127.0.0.1:4173/?mode=tv&view=fallback&signal=50&calm=1
//   http://127.0.0.1:4173/?mode=tv&view=viewport&signal=10
//   http://127.0.0.1:4173/?mode=phone&signal=50&pixelfilter=1
// (tests/browser/fixture/params.ts lists every parameter). Serving is needed because the
// page is an ES module, which browsers do not load from file:// URLs.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const fixtureRoot = path.join(rootDir, 'tests', 'browser', 'fixture');
const outDir = path.join(rootDir, '.fixture');
const host = '127.0.0.1';
const port = 4173;

/** The one Vite config for the build and the preview server. */
const config = {
  configFile: false,
  root: fixtureRoot,
  base: './',
  mode: 'production',
  logLevel: 'info',
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: true,
    target: 'chrome120',
    // Readable output, and no inline polyfill script (the page's policy allows no inline
    // scripts).
    minify: false,
    sourcemap: false,
    modulePreload: { polyfill: false },
    reportCompressedSize: false,
  },
  preview: { host, port, strictPort: true, open: false },
};

function describeError(error) {
  return error instanceof Error ? error.message : String(error);
}

async function main() {
  try {
    await build(config);
  } catch (error) {
    console.error(`fixture build failed: ${describeError(error)}`);
    process.exitCode = 1;
    return;
  }
  console.log(`fixture built: ${outDir}`);

  if (!process.argv.includes('--serve')) return;
  try {
    const server = await preview(config);
    server.printUrls();
    console.log('Press Ctrl+C to stop.');
  } catch (error) {
    console.error(`fixture server failed to start: ${describeError(error)}`);
    process.exitCode = 1;
  }
}

await main();
