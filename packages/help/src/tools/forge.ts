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

/**
 * What `gh` says when no remote of the checkout is on a GitHub host it knows: its refusal to name a repository, not a failure to read one.
 * Its wording is `gh`'s, in `pkg/cmd/factory/remote_resolver.go` of `cli/cli`; a reworded refusal reads as a failure.
 */
const NO_GITHUB_HOST = 'point to a known GitHub host';

/** What `gh` says when it holds no login at all, before it looks at a remote: it can read no host, so it owns none. A token a host refused is a failure, and its hint names `gh auth login` too, so only this opening is matched. */
const NO_GITHUB_LOGIN = 'To get started with GitHub CLI';

/** How `gh` names its proposals, and the words of an answer no forge read. */
export const GITHUB: ForgeWords = { cli: 'gh', noun: 'pull request', sigil: '#', limit: 200 };

/**
 * `gh pr list` picks the repository from the remotes itself, Enterprise hosts
 * it is logged in to among them, and refuses when none is GitHub or it holds no
 * login. It is asked last, so a `gh` that is not installed is named as the
 * reason the proposals were not read, as it was before any other forge was.
 */
const github: Adapter = {
  read: (root) => {
    const listed = ran('gh', ['pr', 'list', '--state', 'open', '--limit', String(GITHUB.limit), '--json', 'number,headRefOid,headRefName,baseRefName,isCrossRepository,files'], root);
    if ('missing' in listed) return { kind: 'unread', words: GITHUB, why: '`gh` is not installed' };
    if ('stderr' in listed) {
      if (listed.stderr.includes(NO_GITHUB_HOST)) return { kind: 'declined', why: '`gh` knows no GitHub host among the remotes' };
      if (listed.stderr.includes(NO_GITHUB_LOGIN)) return { kind: 'declined', why: '`gh` holds no login' };
      return { kind: 'unread', words: GITHUB, why: `\`gh pr list\` failed${exit(listed)}` };
    }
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

/** `glab` asks first: it says whether it owns a host before it reads, where `gh` says so only by refusing to read. */
const ADAPTERS: readonly Adapter[] = [gitlab, github];

/**
 * The host of a remote URL as git reads it, and the project path after it: a
 * `scheme://` URL other than `file://`, or the scp-like `[user@]host:path`,
 * whose colon comes before any slash. A path and a `file://` URL name no host.
 */
export function remoteOf(url: string): Remote | undefined {
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//iu.exec(url);
  const path = (rest: string): string => rest.replace(/^\/+/u, '').replace(/\/+$/u, '').replace(/\.git$/u, '');
  if (scheme !== null) {
    if (scheme[1]?.toLowerCase() === 'file') return undefined;
    try {
      const parsed = new URL(url);
      return parsed.hostname === '' ? undefined : { host: parsed.hostname, path: path(decodeURIComponent(parsed.pathname)) };
    } catch {
      return undefined;
    }
  }
  const colon = url.indexOf(':');
  const slash = url.indexOf('/');
  if (colon <= 0 || (slash !== -1 && slash < colon)) return undefined;
  return { host: url.slice(url.lastIndexOf('@', colon) + 1, colon), path: path(url.slice(colon + 1)) };
}

/** The remote whose tracking ref `mainline` is, and its fetch URL's host and path; none when the mainline is no remote's branch or its URL names no host. */
export function mainlineRemote(root: string, mainline: string): Remote | undefined {
  const names = execFileSync('git', ['remote'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n').filter((name) => name !== '');
  const name = names.filter((one) => mainline.startsWith(`refs/remotes/${one}/`)).sort((a, b) => b.length - a.length)[0];
  if (name === undefined) return undefined;
  return remoteOf(execFileSync('git', ['remote', 'get-url', name], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim());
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
