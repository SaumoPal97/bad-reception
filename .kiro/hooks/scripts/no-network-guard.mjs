// PreToolUse guard: blocks writes under src/ that add network or dynamic-code APIs.
// Product rule: the extension makes no network requests and uses no eval.
// Reads the hook event JSON from stdin. Exit 2 blocks the write and sends stderr to the agent.
// Dependency-free: Node built-ins only. Fails open (exit 0) on unreadable input.
import { readFileSync } from 'node:fs';

const FORBIDDEN = [
  { name: 'fetch(', re: /\bfetch\s*\(/ },
  { name: 'XMLHttpRequest', re: /\bXMLHttpRequest\b/ },
  { name: 'WebSocket', re: /\bWebSocket\b/ },
  { name: 'eval(', re: /\beval\s*\(/ },
  { name: 'new Function', re: /\bnew\s+Function\b/ },
];

// Fields that hold text being removed or that are not file content.
const NON_CONTENT_KEYS = new Set(['path', 'oldStr', 'old_str', 'replace_all', 'command', 'explanation']);

let event;
try {
  event = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}

const input = event && typeof event.tool_input === 'object' && event.tool_input ? event.tool_input : {};
const target = typeof input.path === 'string' ? input.path : typeof input.file_path === 'string' ? input.file_path : '';
const normalized = target.replace(/\\/g, '/');
const inSrc = /(^|\/)src\//.test(normalized);
if (!inSrc) process.exit(0);

const added = Object.entries(input)
  .filter(([key, value]) => !NON_CONTENT_KEYS.has(key) && typeof value === 'string')
  .map(([, value]) => value)
  .join('\n');

const hits = FORBIDDEN.filter(({ re }) => re.test(added)).map(({ name }) => name);
if (hits.length === 0) process.exit(0);

process.stderr.write(
  `Blocked write to ${target}: the new content uses ${hits.join(', ')}. ` +
    'Bad Reception makes no network requests and allows no eval or new Function (see product.md and tech.md). ' +
    'Remove the call, or ask the user if a change to the rule is intended.\n',
);
process.exit(2);
