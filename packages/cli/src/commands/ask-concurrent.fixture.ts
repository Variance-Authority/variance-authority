/**
 * The repository `variance ask concurrent` is asked about in the tests: a
 * mainline that is a remote-tracking ref, sibling worktrees, and the pull
 * requests a stub `gh` lists, or the merge requests a stub `glab` lists. Each
 * case starts in a new home, with a `gh` logged in to github.com that fails to list,
 * and a `glab` that owns no host.
 */
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { run } from './ask-packages.fixture.js';

export const cwd = process.cwd();
export let home: string;

beforeEach(() => {
  home = realpathSync(mkdtempSync(join(tmpdir(), 'va-concurrent-')));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'cache'));
  gh('case "$*" in "auth token --hostname github.com") echo gho_stub ;; *) exit 1 ;; esac');
  glab('exit 1');
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

export function git(args: readonly string[], root: string): string {
  return execFileSync('git', ['-c', 'user.name=Dev', '-c', 'user.email=dev@acme.test', ...args], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
}

/** `name` on the path, as a shell script whose body is `body`. */
function stub(name: string, body: string): void {
  const bin = join(home, 'bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
  chmodSync(join(bin, name), 0o755);
  if (!(process.env['PATH'] ?? '').startsWith(`${bin}${delimiter}`)) vi.stubEnv('PATH', `${bin}${delimiter}${process.env['PATH'] ?? ''}`);
}

/** `gh` on the path, as a shell script whose body is `body`. */
export const gh = (body: string): void => stub('gh', body);

/** `glab` on the path, as a shell script whose body is `body`. */
export const glab = (body: string): void => stub('glab', body);

/** A shell line that appends to `<cli>-sent` in the home each token variable of `pattern` a listing call runs with: the token it would send. */
export const sent = (cli: string, pattern: string): string => `{ env | grep -E '^(${pattern})=' || true; } >> '${join(home, `${cli}-sent`)}'`;

/** The variables `gh` reads a token from, and `glab`'s. */
export const GH_TOKENS = 'GH_TOKEN|GITHUB_TOKEN|GH_ENTERPRISE_TOKEN|GITHUB_ENTERPRISE_TOKEN';
export const GLAB_TOKENS = 'GITLAB_TOKEN|GITLAB_ACCESS_TOKEN|OAUTH_TOKEN';

/**
 * A `glab` storing a token for `host` alone, refusing `auth status`, whose GraphQL API lists `requests` as the
 * project's open merge requests, each with its `paths` as its diff stats and
 * `fileCount` (as many as its paths unless given) as the files it changes, from
 * this project unless `sourceProjectId` names a fork. Every call's arguments are
 * appended to `glab-asked` in the home, and the token variables its listing
 * runs with to `glab-sent`.
 */
export function mergeRequests(host: string, requests: readonly { readonly iid: number; readonly sha: string; readonly source_branch: string; readonly target_branch: string; readonly paths: readonly string[]; readonly fileCount?: number; readonly sourceProjectId?: number }[]): void {
  const nodes = requests.map((request) => ({
    iid: String(request.iid),
    diffHeadSha: request.sha,
    sourceBranch: request.source_branch,
    targetBranch: request.target_branch,
    sourceProjectId: request.sourceProjectId ?? 1,
    targetProjectId: 1,
    diffStats: request.paths.map((path) => ({ path })),
    diffStatsSummary: { fileCount: request.fileCount ?? request.paths.length },
  }));
  writeFileSync(join(home, 'mrs.json'), JSON.stringify({ data: { project: { mergeRequests: { nodes } } } }));
  glab([
    `echo "$*" >> '${join(home, 'glab-asked')}'`,
    'case "$*" in',
    `  "config get token --host ${host}") echo glpat_stub ;;`,
    '  "config get token"|"config get token "*) ;;',
    '  "auth "*) exit 1 ;;',
    '  "config get host") echo "${GITLAB_HOST:-gitlab.com}" ;;',
    `  "api graphql "*) ${sent('glab', GLAB_TOKENS)}; cat '${join(home, 'mrs.json')}' ;;`,
    '  *) exit 1 ;;',
    'esac',
  ].join('\n'));
}

/**
 * A `glab` whose config holds a root `token` and no host's own, naming
 * gitlab.com as its host: asked for the token of any host it falls back to the
 * root one, as glab's `GetWithSource` does, and its GraphQL API answers with no
 * merge request. Every call's arguments are appended to `glab-asked` in the home.
 */
export function glabRootToken(): void {
  glab([
    `echo "$*" >> '${join(home, 'glab-asked')}'`,
    'case "$*" in',
    '  "config get token"|"config get token --host "*) echo glpat_root ;;',
    '  "config get host") echo gitlab.com ;;',
    `  "api graphql "*) echo '{"data":{"project":{"mergeRequests":{"nodes":[]}}}}' ;;`,
    '  *) exit 1 ;;',
    'esac',
  ].join('\n'));
}

/**
 * A `gh` storing a token for `host` alone, refusing `auth status`, whose `gh pr list` names `rows` whatever
 * repository it is asked for. Every call's arguments are appended to
 * `gh-asked` in the home, and the token variables its listing runs with to `gh-sent`.
 */
export function pullRequests(rows: readonly object[], host = 'github.com'): void {
  const file = join(home, 'prs.json');
  writeFileSync(file, JSON.stringify(rows));
  gh([
    `echo "$*" >> '${join(home, 'gh-asked')}'`,
    'case "$*" in',
    `  "auth token --hostname ${host}") echo gho_stub ;;`,
    '  "auth "*) exit 1 ;;',
    `  *) ${sent('gh', GH_TOKENS)}; cat '${file}' ;;`,
    'esac',
  ].join('\n'));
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
 * of twenty lines, published as the mainline. The origin is on GitHub unless
 * `url` says otherwise, so the stub `gh` is asked.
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
