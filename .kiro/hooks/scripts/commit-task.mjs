// Commits the work for spec tasks that have just been ticked in a tasks.md file.
// Run by the commit-on-task hook with the save event as JSON on stdin.
// Quiet no-op (exit 0) when this is not a git repository, when no task was newly
// completed, or when there is nothing to commit. Dependency-free: Node built-ins only.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { relative, resolve } from 'node:path';

const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });

if (git('rev-parse', '--is-inside-work-tree').status !== 0) process.exit(0);

let event = {};
try {
  event = JSON.parse(readFileSync(0, 'utf8'));
} catch {
  process.exit(0);
}
const filePath = typeof event.file_path === 'string' ? event.file_path : null;
if (!filePath) process.exit(0);

const root = git('rev-parse', '--show-toplevel').stdout.trim() || process.cwd();
const tasksFile = relative(root, resolve(filePath));
const spec = tasksFile.match(/^\.kiro\/specs\/([^/]+)\/tasks\.md$/)?.[1];
if (!spec) process.exit(0);

// Task lines that are ticked now and were not ticked in the last commit. A tasks file
// that git has never seen is compared against nothing, so every ticked line counts.
const tracked = git('ls-files', '--error-unmatch', '--', tasksFile).status === 0;
const added = tracked
  ? git('diff', '-U0', 'HEAD', '--', tasksFile).stdout.split('\n')
  : readFileSync(resolve(root, tasksFile), 'utf8').split('\n').map((line) => `+${line}`);
const done = [];
for (const line of added) {
  const match = line.match(/^\+\s*- \[x\]\*?\s+(\d+(?:\.\d+)*)\.?\s+(.+?)\s*$/);
  if (match) done.push({ id: match[1], title: match[2] });
}
if (done.length === 0) process.exit(0);

git('add', '-A');
if (git('diff', '--cached', '--quiet').status === 0) process.exit(0);

const clip = (text, max) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
const first = done[0];
const subject = clip(`${spec} ${first.id}: ${first.title}`, 72);
const args = ['commit', '--quiet', '-m', subject];
if (done.length > 1) {
  args.push('-m', `Also completes:\n${done.slice(1).map((task) => `- ${task.id} ${task.title}`).join('\n')}`);
}
const result = git(...args);
if (result.status !== 0) {
  process.stderr.write(result.stderr || 'commit failed\n');
}
process.exit(0);
