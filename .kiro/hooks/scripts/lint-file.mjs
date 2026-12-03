// Runs ESLint with autofix on the file named in the hook event (stdin JSON).
// Quiet no-op (exit 0) until package.json and node_modules exist.
// Dependency-free: Node built-ins only.
import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const root = process.cwd();
if (!existsSync(resolve(root, 'package.json')) || !existsSync(resolve(root, 'node_modules'))) {
  process.exit(0);
}

let raw = '';
try {
  raw = readFileSync(0, 'utf8');
} catch {
  process.exit(0);
}

/** Find the saved file path in the event, whatever the exact field is called. */
function findPath(text) {
  try {
    const event = JSON.parse(text);
    const seen = [event, event.tool_input, event.file, event.data];
    for (const obj of seen) {
      if (obj && typeof obj === 'object') {
        for (const key of ['file_path', 'filePath', 'path', 'file']) {
          if (typeof obj[key] === 'string') return obj[key];
        }
      }
    }
    if (typeof event.file === 'string') return event.file;
  } catch {
    // Not JSON: fall through to a plain-text match.
  }
  const match = text.match(/[^\s"']+\.ts\b/);
  return match ? match[0] : null;
}

const file = findPath(raw);
if (!file || !/\.ts$/.test(file)) process.exit(0);
const rel = file.startsWith(root) ? file.slice(root.length + 1) : file;
if (!/^(src|tests)\//.test(rel)) process.exit(0);
if (!existsSync(resolve(root, rel))) process.exit(0);

const result = spawnSync('npx', ['--no-install', 'eslint', '--fix', rel], {
  cwd: root,
  encoding: 'utf8',
});

if (result.status === 0) process.exit(0);
// Failures reach the agent on stderr with a non-zero exit code.
process.stderr.write(`${result.stdout ?? ''}${result.stderr ?? ''}`.trim().slice(0, 3000) + '\n');
process.exit(1);
