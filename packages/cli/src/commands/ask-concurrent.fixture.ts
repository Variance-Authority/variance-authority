/**
 * The repository `variance ask concurrent` is asked about in the tests: a
 * mainline that is a remote-tracking ref, sibling worktrees, and remote
 * branches as a fetch left them.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { run } from './ask-packages.fixture.js';

export const cwd = process.cwd();
export let home: string;

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'va-concurrent-')));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'cache'));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

export function git(args: readonly string[], root: string): string {
  return execFileSync('git', ['-c', 'user.name=Dev', '-c', 'user.email=dev@acme.test', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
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

/**
 * A primary checkout on `main`, cloned from `origin` at `url`, with three files
 * of twenty lines, published as the mainline.
 */
export function primary(url = 'https://github.com/acme/app.git'): string {
  const root = join(home, 'repo');
  mkdirSync(root);
  git(['init', '--quiet', '--initial-branch', 'main'], root);
  git(['remote', 'add', 'origin', url], root);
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

/** `variance ask concurrent` with `args`, run in `at`. */
export async function asked(at: string, ...args: readonly string[]): Promise<string> {
  process.chdir(at);
  const answered = await run(['ask', 'concurrent', ...args]);
  expect(answered.err).toBe('');
  expect(answered.code).toBe(EXIT_CLEAN);
  return answered.out;
}

/**
 * `branch` of `origin` at `commit`, as a fetch `minutesAgo` minutes ago left it:
 * the tracking ref moved, and its log dated by that fetch.
 */
export function fetched(root: string, branch: string, commit: string, minutesAgo: number, remote = 'origin'): void {
  const at = Math.floor(Date.now() / 1000) - minutesAgo * 60;
  execFileSync('git', ['update-ref', '-m', 'fetch: storing head', `refs/remotes/${remote}/${branch}`, commit], { cwd: root, stdio: 'pipe', env: { ...process.env, GIT_COMMITTER_NAME: 'Dev', GIT_COMMITTER_EMAIL: 'dev@acme.test', GIT_COMMITTER_DATE: `@${String(at)} +0000` } });
  const common = git(['rev-parse', '--path-format=absolute', '--git-common-dir'], root).trim();
  utimesSync(join(common, 'logs', 'refs', 'remotes', remote, branch), at, at);
}

/** A commit on top of the mainline that changes line `line` of `file`, dated `daysAgo` days ago, held by no branch or worktree. */
export function oldCommit(root: string, file: string, line: number, daysAgo: number): string {
  const at = `@${String(Math.floor(Date.now() / 1000) - daysAgo * 86_400)} +0000`;
  const path = join(home, `old-${String(line)}`);
  git(['worktree', 'add', '--quiet', '--detach', path, 'refs/remotes/origin/main'], root);
  edit(path, file, line, `export const line${String(line)} = ${String(line * 1000)};`);
  git(['add', '-A'], path);
  execFileSync('git', ['-c', 'user.name=Dev', '-c', 'user.email=dev@acme.test', 'commit', '--quiet', '-m', 'old'], { cwd: path, stdio: 'pipe', env: { ...process.env, GIT_COMMITTER_DATE: at, GIT_AUTHOR_DATE: at } });
  const commit = git(['rev-parse', 'HEAD'], path).trim();
  git(['worktree', 'remove', '--force', path], root);
  return commit;
}

/** The worktree at `path`, as if nobody had touched its git directory or its files for `hoursAgo` hours. */
export function leftAlone(path: string, hoursAgo: number): void {
  const at = Date.now() / 1000 - hoursAgo * 3600;
  const dir = git(['rev-parse', '--path-format=absolute', '--git-dir'], path).trim();
  for (const file of ['index', 'HEAD', join('logs', 'HEAD')]) {
    try {
      utimesSync(join(dir, file), at, at);
    } catch {
      // A git directory without that file has nothing to date.
    }
  }
  // Nobody wrote its files either.
  for (const file of git(['ls-files', '-z'], path).split('\0').filter((name) => name !== '')) utimesSync(join(path, file), at, at);
}
