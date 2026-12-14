/**
 * The processes a forge's proposals are read through: git for a remote's URL,
 * and the host's own CLI — `gh` or `glab` — for its token and its proposals.
 * Each call takes the environment it runs in, so the caller decides which
 * token a CLI may read; what it answers is returned as a value, and what that
 * value means is decided in `forge-read.ts`. No token leaves this file.
 */

// compass: variance-authority.report.agent-surface

import { execFileSync } from 'node:child_process';

/** How long a forge's CLI may take before it is stopped and the proposals are named as not read: a stalled network answers nothing. */
const CLI_TIMEOUT_MS = 30_000;

/** What a CLI printed, or that it is not installed, or how it failed. */
export type Ran = { readonly out: string } | { readonly missing: true } | { readonly failed: string };

/**
 * How a CLI run failed, from the error `execFileSync` threw: `missing` when
 * it is not installed; else `timed out after N s`, or `failed`, its exit and
 * the first line it wrote to stderr when it wrote one, said after the
 * command's name.
 */
export function failure(error: unknown): Exclude<Ran, { readonly out: string }> {
  const { code, status, stderr } = error as { code?: unknown; status?: unknown; stderr?: unknown };
  if (code === 'ENOENT') return { missing: true };
  if (code === 'ETIMEDOUT') return { failed: `timed out after ${String(CLI_TIMEOUT_MS / 1000)} s` };
  const said = (typeof stderr === 'string' ? stderr : '').split('\n').map((line) => line.trim()).find((line) => line !== '')?.replace(/\.+$/u, '');
  return { failed: `failed${typeof status === 'number' ? ` (exit ${String(status)})` : ''}${said === undefined ? '' : `: ${said}`}` };
}

/** What a CLI run in `env` printed, or how it failed, as {@link failure} says it. */
export function ran(cli: string, args: readonly string[], root: string, env: NodeJS.ProcessEnv): Ran {
  try {
    return { out: execFileSync(cli, args, { timeout: CLI_TIMEOUT_MS, cwd: root, env, encoding: 'utf8', maxBuffer: Infinity, stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (error) {
    return failure(error);
  }
}

/** `env` without `variables`: a CLI run in it reads only the token it stores. */
export const without = (env: NodeJS.ProcessEnv, variables: readonly string[]): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(env).filter(([name]) => !variables.includes(name)));

/**
 * Whether `cli` holds a token, read offline by `args` in `env`: a command that
 * prints the token it holds and fails when it holds none, as `gh auth token`
 * does. The token is only tested for being there: it is neither kept, returned
 * nor printed. `missing` when the CLI is not installed. With its token
 * variables left out of `env`, what it answers is the token it stores; with
 * none left out, a token from the environment counts.
 */
export function holdsToken(cli: string, args: readonly string[], root: string, env: NodeJS.ProcessEnv): boolean | 'missing' {
  const token = ran(cli, args, root, env);
  if ('missing' in token) return 'missing';
  return 'out' in token && token.out.trim() !== '';
}

/**
 * Whether `glab` stores a token for `host` itself, read offline in `env`.
 * Asked for a host's token, `glab config get token --host` falls back to the
 * repository's `.git/glab-cli/config.yml` and then to the config's root
 * `token`, which `glab config get token` with no host answers alone; glab
 * lists no command for its `hosts` keys. So a host owns a token only when its
 * answer reads and differs from that fallback. Neither token is kept or returned.
 */
export function glabStoresTokenFor(host: string, root: string, env: NodeJS.ProcessEnv): boolean {
  const forHost = ran('glab', ['config', 'get', 'token', '--host', host], root, env);
  const fallback = ran('glab', ['config', 'get', 'token'], root, env);
  return 'out' in forHost && 'out' in fallback && forHost.out.trim() !== '' && forHost.out.trim() !== fallback.out.trim();
}

/** The host `glab` names as its own (`glab config get host`), as it says it. */
export const glabHost = (root: string, env: NodeJS.ProcessEnv): Ran => ran('glab', ['config', 'get', 'host'], root, env);

/** `gh pr list`'s JSON of the open pull requests of `repo` (`host/owner/name`), `limit` of them, each with `fields`. */
export const listPullRequests = (root: string, repo: string, limit: number, fields: string, env: NodeJS.ProcessEnv): Ran =>
  ran('gh', ['pr', 'list', '--repo', repo, '--state', 'open', '--limit', String(limit), '--json', fields], root, env);

/** What `glab api graphql` answered on `host` for `query`, with `path` as its `$path`. */
export const queryGitLab = (root: string, host: string, query: string, path: string, env: NodeJS.ProcessEnv): Ran =>
  ran('glab', ['api', 'graphql', '--hostname', host, '-f', `query=${query}`, '-f', `path=${path}`], root, env);

/** The fetch URL of the remote `name`, or its push URL; none when this clone has no remote by that name. */
export function remoteUrl(root: string, name: string, push: boolean): string | undefined {
  try {
    return execFileSync('git', ['remote', 'get-url', ...(push ? ['--push'] : []), name], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return undefined;
  }
}
