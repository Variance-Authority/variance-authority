/**
 * The proposals open on a checkout's forge: what git cannot answer, asked of
 * the host's own CLI, which holds the login — `glab` for GitLab, `gh` for
 * GitHub. Each CLI decides whether it owns the host; nothing here names a
 * forge from a host's spelling, and no token is stored.
 *
 * An adapter answers with the proposals it read, why it could not read them,
 * or that it does not own the host. The first that does not decline answers.
 */

// compass: variance-authority.report.agent-surface

import { execFileSync } from 'node:child_process';
import type { ListedPullRequest } from '@variance-authority/sense';

/** How long a forge's CLI may take before it is stopped and the proposals are named as not read: a stalled network answers nothing. */
const CLI_TIMEOUT_MS = 30_000;

/** As many files of one proposal as are read: `gh pr list` asks for the first 100, and one page of GitLab's diffs is as many; a list this long may miss some. */
export const FILES_LISTED = 100;

/** How a forge's proposals are named in the answer, and how many of them one read lists. */
export interface ForgeWords {
  /** The CLI that read them, as typed. */
  readonly cli: string;
  /** One proposal: `pull request`, `merge request`. */
  readonly noun: string;
  /** What precedes its number: `#`, `!`. */
  readonly sigil: string;
  /** As many as are read; a list this long says more may be open. */
  readonly limit: number;
}

/** The host and project path of a remote's URL. */
export interface Remote {
  readonly host: string;
  readonly path: string;
}

/** What one adapter answered. */
export type ForgeRead =
  | { readonly kind: 'read'; readonly words: ForgeWords; readonly listed: readonly ListedPullRequest[] }
  | { readonly kind: 'unread'; readonly words: ForgeWords; readonly why: string }
  | { readonly kind: 'declined'; readonly why: string };

interface Adapter {
  readonly read: (root: string, remote: Remote | undefined) => ForgeRead;
}

/** What a CLI printed, or how it failed: `missing` when it is not installed. */
function ran(cli: string, args: readonly string[], root: string): { readonly out: string } | { readonly missing: true } | { readonly status?: number; readonly stderr: string } {
  try {
    return { out: execFileSync(cli, args, { timeout: CLI_TIMEOUT_MS, cwd: root, encoding: 'utf8', maxBuffer: Infinity, stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') return { missing: true };
    const { status, stderr } = error as { status?: unknown; stderr?: unknown };
    return { ...(typeof status === 'number' ? { status } : {}), stderr: typeof stderr === 'string' ? stderr : '' };
  }
}

const exit = (failed: { readonly status?: number }): string => (failed.status === undefined ? '' : ` (exit ${String(failed.status)})`);

/** How `gh` names its proposals. */
export const GITHUB: ForgeWords = { cli: 'gh', noun: 'pull request', sigil: '#', limit: 200 };

/**
 * `gh` owns a host it holds a login for (`gh auth status --hostname`), and
 * lists the open pull requests of the mainline's remote there, by `--repo`, so
 * another remote's pull requests are never taken for the mainline's. A
 * repository `GH_REPO` names is read as `gh` reads it, without a remote.
 */
const github: Adapter = {
  read: (root, remote) => {
    const named = process.env['GH_REPO'] !== undefined;
    if (!named && remote === undefined) return { kind: 'declined', why: '`gh` is asked of the mainline\'s remote, and the mainline is no remote\'s branch' };
    if (!named && remote !== undefined) {
      const login = ran('gh', ['auth', 'status', '--hostname', remote.host], root);
      if ('missing' in login) return { kind: 'declined', why: '`gh` is not installed' };
      if (!('out' in login)) return { kind: 'declined', why: '`gh` holds no login for it' };
    }
    const repo = named || remote === undefined ? [] : ['--repo', `${remote.host}/${remote.path}`];
    const listed = ran('gh', ['pr', 'list', ...repo, '--state', 'open', '--limit', String(GITHUB.limit), '--json', 'number,headRefOid,headRefName,baseRefName,isCrossRepository,files'], root);
    if ('missing' in listed) return { kind: 'declined', why: '`gh` is not installed' };
    if ('stderr' in listed) return { kind: 'unread', words: GITHUB, why: `\`gh pr list\` failed${exit(listed)}` };
    try {
      const rows = JSON.parse(listed.out) as readonly { number: number; headRefOid: string; headRefName: string; baseRefName?: string; isCrossRepository?: boolean; files?: readonly { path: string }[] }[];
      return { kind: 'read', words: GITHUB, listed: rows.map((row) => ({ number: row.number, head: row.headRefOid, branch: row.headRefName, ...(row.baseRefName === undefined ? {} : { base: row.baseRefName }), ...(row.isCrossRepository === true ? { crossRepository: true } : {}), ...((row.files ?? []).length >= FILES_LISTED ? { filesCut: true } : {}), files: (row.files ?? []).map((file) => file.path) })) };
    } catch {
      return { kind: 'unread', words: GITHUB, why: '`gh pr list` answered with something that is not its JSON' };
    }
  },
};

const GITLAB: ForgeWords = { cli: 'glab', noun: 'merge request', sigil: '!', limit: 100 };

/**
 * `glab` owns the host it names as its own (`glab config get host`, gitlab.com
 * unless set) and every host it is logged in to. It reads the open merge
 * requests of the mainline's remote, then each one's diffs for its paths.
 */
const gitlab: Adapter = {
  read: (root, remote) => {
    const own = ran('glab', ['config', 'get', 'host'], root);
    if ('missing' in own) return { kind: 'declined', why: '`glab` is not installed' };
    if (remote === undefined) return { kind: 'declined', why: '`glab` is asked of the mainline\'s remote, and the mainline is no remote\'s branch' };
    if (!('out' in own && own.out.trim() === remote.host) && !('out' in ran('glab', ['auth', 'status', '--hostname', remote.host], root))) {
      return { kind: 'declined', why: '`glab` holds no login for it and does not name it as its host' };
    }
    const api = (endpoint: string): { readonly rows: readonly Record<string, unknown>[] } | { readonly why: string } => {
      const answered = ran('glab', ['api', '--hostname', remote.host, endpoint], root);
      if (!('out' in answered)) return { why: `\`glab api\` failed${'missing' in answered ? '' : exit(answered)}` };
      try {
        const rows = JSON.parse(answered.out) as unknown;
        if (Array.isArray(rows)) return { rows: rows as Record<string, unknown>[] };
      } catch { /* named below */ }
      return { why: '`glab api` answered with something that is not its JSON' };
    };
    const project = `projects/${encodeURIComponent(remote.path)}/merge_requests`;
    const open = api(`${project}?state=opened&per_page=${String(GITLAB.limit)}`);
    if ('why' in open) return { kind: 'unread', words: GITLAB, why: open.why };
    const listed: ListedPullRequest[] = [];
    for (const row of open.rows) {
      const diffs = api(`${project}/${String(row['iid'])}/diffs?per_page=${String(FILES_LISTED)}`);
      if ('why' in diffs) return { kind: 'unread', words: GITLAB, why: diffs.why };
      const files = [...new Set(diffs.rows.flatMap((diff) => [diff['old_path'], diff['new_path']].filter((path): path is string => typeof path === 'string')))];
      listed.push({
        number: Number(row['iid']),
        head: String(row['sha']),
        branch: String(row['source_branch']),
        ...(typeof row['target_branch'] === 'string' ? { base: row['target_branch'] } : {}),
        ...(row['source_project_id'] !== undefined && row['source_project_id'] !== row['target_project_id'] ? { crossRepository: true } : {}),
        ...(diffs.rows.length >= FILES_LISTED ? { filesCut: true } : {}),
        files,
      });
    }
    return { kind: 'read', words: GITLAB, listed };
  },
};

/** Each CLI is asked whether it owns the host before it reads, so the order decides only which reason comes first. */
const ADAPTERS: readonly Adapter[] = [gitlab, github];

/**
 * The host of a remote URL as git reads it, and the project path after it: a
 * `scheme://` URL other than `file://`, or the scp-like `[user@]host:path`,
 * whose colon comes before any slash. A path and a `file://` URL name no host.
 * An HTTP(S) URL's port is part of the host a forge's CLI knows it by; an SSH
 * port is not.
 */
export function remoteOf(url: string): Remote | undefined {
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//iu.exec(url);
  const path = (rest: string): string => rest.replace(/^\/+/u, '').replace(/\/+$/u, '').replace(/\.git$/u, '');
  if (scheme !== null) {
    if (scheme[1]?.toLowerCase() === 'file') return undefined;
    try {
      const parsed = new URL(url);
      const host = /^https?:$/u.test(parsed.protocol) ? parsed.host : parsed.hostname;
      return parsed.hostname === '' ? undefined : { host, path: path(decodeURIComponent(parsed.pathname)) };
    } catch {
      return undefined;
    }
  }
  const colon = url.indexOf(':');
  const slash = url.indexOf('/');
  if (colon <= 0 || (slash !== -1 && slash < colon)) return undefined;
  return { host: url.slice(url.lastIndexOf('@', colon) + 1, colon), path: path(url.slice(colon + 1)) };
}

/** The remote whose tracking ref `mainline` is, and the host and path of its fetch URL, or of its push URL when the fetch URL names no host; none when the mainline is no remote's branch or neither URL names a host. */
export function mainlineRemote(root: string, mainline: string): Remote | undefined {
  const names = execFileSync('git', ['remote'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n').filter((name) => name !== '');
  const name = names.filter((one) => mainline.startsWith(`refs/remotes/${one}/`)).sort((a, b) => b.length - a.length)[0];
  if (name === undefined) return undefined;
  const url = (...push: readonly string[]): string => execFileSync('git', ['remote', 'get-url', ...push, name], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  return remoteOf(url()) ?? remoteOf(url('--push'));
}

/** The proposals of the first adapter that owns the host of `remote`, or, when none does, each adapter's reason. */
export function proposalsOn(root: string, remote: Remote | undefined): Exclude<ForgeRead, { kind: 'declined' }> | { readonly kind: 'unowned'; readonly host?: string; readonly why: readonly string[] } {
  const why: string[] = [];
  for (const adapter of ADAPTERS) {
    const read = adapter.read(root, remote);
    if (read.kind !== 'declined') return read;
    why.push(read.why);
  }
  return { kind: 'unowned', ...(remote === undefined ? {} : { host: remote.host }), why };
}
