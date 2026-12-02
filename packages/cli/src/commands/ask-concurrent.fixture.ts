/**
 * The repository `variance ask concurrent` is asked about in the tests: a
 * mainline that is a remote-tracking ref, sibling worktrees, and the pull
 * requests a stub `gh` lists. Each case starts in a new home, with a `gh` that fails.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN } from '../exit.js';

export const cwd = process.cwd();
export let home: string;

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'va-concurrent-')));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'cache'));
  gh('exit 1');
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

export function git(args: readonly string[], root: string): string {
  return execFileSync('git', ['-c', 'user.name=Dev', '-c', 'user.email=dev@acme.test', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
}

/** `gh` on the path, as a shell script whose body is `body`. */
export function gh(body: string): void {
  const bin = join(home, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'gh'), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, 'gh'), 0o755);
  vi.stubEnv('PATH', `${bin}${delimiter}${process.env['PATH'] ?? ''}`);
}

/** A `gh pr list` that names `rows`, whatever it is asked. */
export function pullRequests(rows: readonly object[]): void {
  const file = join(home, 'prs.json');
  writeFileSync(file, JSON.stringify(rows));
  gh(`cat '${file}'`);
}

export const lines = (count: number, from = 1): string => Array.from({ length: count }, (_, at) => `export const line${String(from + at)} = ${String(from + at)};`).join('\n') + '\n';

export function write(root: string, file: string, text: string): void {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
}

/** Replace line `at` (1-based) of `file` with `text`. */
export function edit(root: string, file: string, at: number, text: string): void {
  const body = readFileSync(join(root, file), 'utf8').split('\n');
  body[at - 1] = text;
  writeFileSync(join(root, file), body.join('\n'));
}

export function commit(root: string, message: string): void {
  git(['add', '-A'], root);
  git(['commit', '--quiet', '-m', message], root);
}

/** The mainline as a fetch would have left it: `origin/main`, named by `origin/HEAD`. */
export function publish(root: string): void {
  git(['update-ref', 'refs/remotes/origin/main', 'HEAD'], root);
  git(['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'], root);
}

/** A primary checkout on `main`, cloned from `origin`, with three files of twenty lines, published as the mainline. */
export function primary(): string {
  const root = join(home, 'repo');
  mkdirSync(root);
  git(['init', '--quiet', '--initial-branch', 'main'], root);
  git(['remote', 'add', 'origin', join(home, 'origin.git')], root);
  write(root, 'src/a.ts', lines(20));
  write(root, 'src/b.ts', lines(20));
  write(root, 'src/c.ts', lines(20));
  commit(root, 'seed');
  publish(root);
  return root;
}

/** A worktree of `root` on a new branch `name`, cut from `from`. */
export function worktree(root: string, name: string, from = 'refs/remotes/origin/main'): string {
  const path = join(home, name);
  git(['worktree', 'add', '--quiet', '-b', name, path, from], root);
  return path;
}

export async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

export async function asked(at: string): Promise<string> {
  process.chdir(at);
  const answered = await run(['ask', 'concurrent']);
  expect(answered.err).toBe('');
  expect(answered.code).toBe(EXIT_CLEAN);
  return answered.out;
}
