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
import type { ListedPullRequest, ProposalWords } from '@variance-authority/sense';

/** How long a forge's CLI may take before it is stopped and the proposals are named as not read: a stalled network answers nothing. */
const CLI_TIMEOUT_MS = 30_000;

/** As many files of one pull request as `gh pr list` gives: a list this long may miss some. */
const FILES_LISTED = 100;

/**
 * How a forge's proposals are named in the answer — its CLI as typed, `pull
 * request` or `merge request`, `#` or `!`, and how a cut file list is said
 * after the CLI's name — stamped on each one it lists, and how many one read lists.
 */
export interface ForgeWords extends ProposalWords {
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
  | { readonly kind: 'read'; readonly forge: ForgeWords; readonly listed: readonly ListedPullRequest[] }
  | { readonly kind: 'unread'; readonly forge: ForgeWords; readonly why: string }
  | { readonly kind: 'declined'; readonly why: string };

interface Adapter {
  readonly read: (root: string, remote: Remote) => ForgeRead;
}

/**
 * What a CLI run in `env` printed, or how it failed: `missing` when it is not
 * installed; else `timed out after N s`, or `failed`, its exit and the first
 * line it wrote to stderr when it wrote one, said after the command's name.
 */
export function ran(cli: string, args: readonly string[], root: string, env: NodeJS.ProcessEnv = process.env, timeout = CLI_TIMEOUT_MS): { readonly out: string } | { readonly missing: true } | { readonly failed: string } {
  try {
    return { out: execFileSync(cli, args, { timeout, cwd: root, env, encoding: 'utf8', maxBuffer: Infinity, stdio: ['ignore', 'pipe', 'pipe'] }) };
  } catch (error) {
    const { code, status, stderr } = error as { code?: unknown; status?: unknown; stderr?: unknown };
    if (code === 'ENOENT') return { missing: true };
    if (code === 'ETIMEDOUT') return { failed: `timed out after ${String(timeout / 1000)} s` };
    const said = (typeof stderr === 'string' ? stderr : '').split('\n').map((line) => line.trim()).find((line) => line !== '')?.replace(/\.+$/u, '');
    return { failed: `failed${typeof status === 'number' ? ` (exit ${String(status)})` : ''}${said === undefined ? '' : `: ${said}`}` };
  }
}

/** This process's environment without `variables`: a CLI run in it reads only the token it stores. */
const without = (variables: readonly string[]): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([name]) => !variables.includes(name)));

/**
 * Whether `cli` holds a token, read offline by `args`: a command that prints
 * the token it holds and fails when it holds none, as `gh auth token` does.
 * The token is only tested for being there: it is neither kept, returned nor
 * printed. `missing` when the CLI is not installed. It runs without
 * `variables`, the ones `cli` reads a token from, so what it answers is the
 * token it stores; with none left out, a token from the environment counts.
 */
function holdsToken(cli: string, args: readonly string[], root: string, variables: readonly string[]): boolean | 'missing' {
  const token = ran(cli, args, root, without(variables));
  if ('missing' in token) return 'missing';
  return 'out' in token && token.out.trim() !== '';
}

/** How `gh` names its proposals. */
const GITHUB: ForgeWords = { cli: 'gh', noun: 'pull request', sigil: '#', limit: 200, cut: `lists only its first ${String(FILES_LISTED)} files` };

/**
 * The variables `gh` reads a token from (`gh help environment`):
 * `GH_ENTERPRISE_TOKEN` and `GITHUB_ENTERPRISE_TOKEN` for any host but
 * github.com, so `gh auth token --hostname` answers them for a GitLab as well.
 */
const GITHUB_TOKEN_VARIABLES = ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN'];

/**
 * `gh` owns a host it stores a token for outside its environment
 * (`gh auth token --hostname`, the active account's), and its own host —
 * `GH_HOST`, or github.com — when it holds a token there with its environment,
 * both read offline and never printed; a refused token or a failed network is
 * `gh pr list` failing. It lists the mainline remote's open pull requests by
 * `--repo`, never `GH_REPO`'s, with the token that decided it owns the host:
 * on its own host its environment's, which `gh` prefers to a stored one; on any
 * other, the stored one with its token variables left out, so a token meant
 * for another host is never sent there.
 */
const github: Adapter = {
  read: (root, remote) => {
    // On its own host an environment token is meant for it and wins; anywhere else only a stored token counts.
    const ownHost = remote.host === (process.env['GH_HOST'] || 'github.com');
    const owns = holdsToken('gh', ['auth', 'token', '--hostname', remote.host], root, ownHost ? [] : GITHUB_TOKEN_VARIABLES);
    if (owns === 'missing') return { kind: 'declined', why: '`gh` is not installed' };
    if (!owns) return { kind: 'declined', why: '`gh` stores no login for it' };
    const listed = ran('gh', ['pr', 'list', '--repo', `${remote.host}/${remote.path}`, '--state', 'open', '--limit', String(GITHUB.limit), '--json', 'number,headRefOid,headRefName,baseRefName,isCrossRepository,files'], root, ownHost ? process.env : without(GITHUB_TOKEN_VARIABLES));
    if (!('out' in listed)) return { kind: 'unread', forge: GITHUB, why: 'missing' in listed ? '`gh` is not installed' : `\`gh pr list\` ${listed.failed}` };
    try {
      const rows = JSON.parse(listed.out) as readonly { number: number; headRefOid: string; headRefName: string; baseRefName?: string; isCrossRepository?: boolean; files?: readonly { path: string }[] }[];
      return { kind: 'read', forge: GITHUB, listed: rows.map((row) => ({ number: row.number, words: GITHUB, head: row.headRefOid, branch: row.headRefName, ...(row.baseRefName === undefined ? {} : { base: row.baseRefName }), ...(row.isCrossRepository === true ? { crossRepository: true } : {}), ...((row.files ?? []).length >= FILES_LISTED ? { filesCut: true } : {}), files: (row.files ?? []).map((file) => file.path) })) };
    } catch {
      return { kind: 'unread', forge: GITHUB, why: '`gh pr list` answered with something that is not its JSON' };
    }
  },
};

const GITLAB: ForgeWords = { cli: 'glab', noun: 'merge request', sigil: '!', limit: 100, cut: 'lists fewer of its files than it changes' };

/** A merge request GitLab gave no file count for: its list may be whole, or cut. */
const GITLAB_UNCOUNTED: ProposalWords = { ...GITLAB, cut: 'may list fewer of its files than it changes' };

/**
 * One GraphQL query for the open merge requests of a project and the paths each
 * changes: only the fields the answer carries, never a title, a description or
 * a patch. GraphQL gives at most 100 nodes a page.
 */
const MERGE_REQUESTS = `query($path: ID!) { project(fullPath: $path) { mergeRequests(state: opened, first: ${String(GITLAB.limit)}) { nodes { iid diffHeadSha sourceBranch targetBranch sourceProjectId targetProjectId diffStats { path } diffStatsSummary { fileCount } } } } }`;

/** A merge request as `MERGE_REQUESTS` selects it; `diffStatsSummary` is null when GitLab could not count its files. */
interface MergeRequestNode {
  readonly iid: string;
  readonly diffHeadSha: string | null;
  readonly sourceBranch: string;
  readonly targetBranch: string;
  readonly sourceProjectId: number | null;
  readonly targetProjectId: number;
  readonly diffStats: readonly { readonly path: string }[] | null;
  readonly diffStatsSummary: { readonly fileCount: number } | null;
}

/** Whether `value` is a merge request as `MERGE_REQUESTS` selects it, every field of the type it is declared with. */
function isMergeRequestNode(value: unknown): value is MergeRequestNode {
  if (typeof value !== 'object' || value === null) return false;
  const node = value as Record<string, unknown>;
  const stats = node['diffStats'];
  const summary = node['diffStatsSummary'];
  return typeof node['iid'] === 'string'
    && (node['diffHeadSha'] === null || typeof node['diffHeadSha'] === 'string')
    && typeof node['sourceBranch'] === 'string'
    && typeof node['targetBranch'] === 'string'
    && (node['sourceProjectId'] === null || typeof node['sourceProjectId'] === 'number')
    && typeof node['targetProjectId'] === 'number'
    && (stats === null || (Array.isArray(stats) && stats.every((stat: unknown) => typeof (stat as { path?: unknown } | null)?.path === 'string')))
    && (summary === null || typeof (summary as { fileCount?: unknown }).fileCount === 'number');
}

/**
 * The variables `glab` reads a token from for any host (its schema's `token`
 * key). They are left out of the environment its stored token is read in, so a
 * token meant for one GitLab never makes `glab` own another host — github.com
 * among them; a host such a token is for is named by `GITLAB_HOST`, which
 * `glab config get host` still reads.
 */
const GITLAB_TOKEN_VARIABLES = ['GITLAB_TOKEN', 'GITLAB_ACCESS_TOKEN', 'OAUTH_TOKEN'];

/**
 * Whether `glab` stores a token for `host` itself. Asked for a host's token,
 * `glab config get token --host` falls back to the repository's
 * `.git/glab-cli/config.yml` and then to the config's root `token`, which
 * `glab config get token` with no host answers alone; glab lists no command
 * for its `hosts` keys. So a host owns a token only when its answer reads and
 * differs from that fallback, and a root token never sends a GitLab's token to
 * github.com. Both are read offline, without the variables it reads a token from.
 */
function storesTokenFor(host: string, root: string): boolean {
  const env = without(GITLAB_TOKEN_VARIABLES);
  const forHost = ran('glab', ['config', 'get', 'token', '--host', host], root, env);
  const fallback = ran('glab', ['config', 'get', 'token'], root, env);
  return 'out' in forHost && 'out' in fallback && forHost.out.trim() !== '' && forHost.out.trim() !== fallback.out.trim();
}

/** The host `glab` names as its own, as a remote's host is spelled: `GITLAB_HOST` may be a URL, `https://gitlab.corp/`. */
const hostNamed = (said: string): string => said.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//iu, '').replace(/\/+$/u, '').toLowerCase();

/**
 * `glab` owns the host it names as its own (`glab config get host`, gitlab.com
 * unless set, or `GITLAB_HOST`) and every host it stores a token of its own
 * for, both read offline, so a token the forge refuses or a network that
 * fails is `glab api` failing, not a host `glab` stores no login for. It reads
 * the mainline remote's open merge requests and their paths in one GraphQL
 * query: on its own host with its environment, elsewhere without its token
 * variables, so it sends the token it stores for that host. A merge request
 * whose diff stats name fewer paths than it changes files, or none, is cut.
 */
const gitlab: Adapter = {
  read: (root, remote) => {
    const own = ran('glab', ['config', 'get', 'host'], root);
    if ('missing' in own) return { kind: 'declined', why: '`glab` is not installed' };
    const ownHost = 'out' in own && hostNamed(own.out) === remote.host.toLowerCase();
    if (!ownHost && !storesTokenFor(remote.host, root)) {
      return { kind: 'declined', why: '`glab` stores no login for it and does not name it as its host' };
    }
    const answered = ran('glab', ['api', 'graphql', '--hostname', remote.host, '-f', `query=${MERGE_REQUESTS}`, '-f', `path=${remote.path}`], root, ownHost ? process.env : without(GITLAB_TOKEN_VARIABLES));
    if (!('out' in answered)) return { kind: 'unread', forge: GITLAB, why: 'missing' in answered ? '`glab` is not installed' : `\`glab api\` ${answered.failed}` };
    let answer: { data?: { project?: { mergeRequests?: { nodes?: unknown } } | null }; errors?: unknown } | undefined;
    try {
      answer = JSON.parse(answered.out) as typeof answer;
    } catch { /* named below */ }
    const errors: unknown = answer?.errors;
    if (Array.isArray(errors) && errors.length > 0) {
      const first: unknown = (errors[0] as { message?: unknown } | null)?.message;
      return { kind: 'unread', forge: GITLAB, why: `\`glab api\` answered with errors${typeof first === 'string' ? `: ${first.trim().replace(/\.+$/u, '')}` : ''}` };
    }
    const nodes: unknown = answer?.data?.project?.mergeRequests?.nodes;
    if (!Array.isArray(nodes)) return { kind: 'unread', forge: GITLAB, why: `\`glab api\` answered without the open merge requests of ${remote.path}` };
    if (!nodes.every(isMergeRequestNode)) return { kind: 'unread', forge: GITLAB, why: '`glab api` answered with a merge request it did not give whole' };
    return {
      kind: 'read',
      forge: GITLAB,
      listed: nodes.map((node) => {
        const files = [...new Set((node.diffStats ?? []).map((stat) => stat.path))];
        return {
          number: Number(node.iid),
          words: node.diffStatsSummary === null ? GITLAB_UNCOUNTED : GITLAB,
          ...(node.diffHeadSha === null ? {} : { head: node.diffHeadSha }),
          branch: node.sourceBranch,
          base: node.targetBranch,
          ...(node.sourceProjectId !== node.targetProjectId ? { crossRepository: true } : {}),
          ...(files.length < (node.diffStatsSummary?.fileCount ?? Infinity) ? { filesCut: true } : {}),
          files,
        };
      }),
    };
  },
};

/** Each CLI is asked whether it owns the host before it reads: `gh` first, so a GitHub checkout never runs `glab`. */
const ADAPTERS: readonly Adapter[] = [github, gitlab];

/**
 * Where a remote URL points, as git reads it: a host and the project path
 * after it, from a `scheme://` URL other than `file://` or the scp-like
 * `[user@]host:path`, whose colon comes before any slash, the host without
 * case; `local` for a path, a Windows drive path or a `file://` URL; and
 * `unknown` for a remote helper's `<transport>::<address>` or a URL that does
 * not parse. An HTTP(S) URL's port is part of the host a forge's CLI knows it
 * by; an SSH port, scp-like `[host:port]:path` included, is not.
 */
export function remoteAt(url: string): Remote | 'local' | 'unknown' {
  const path = (rest: string): string => rest.replace(/^\/+/u, '').replace(/\/+$/u, '').replace(/\.git$/u, '');
  if (/^[a-z][a-z0-9+.-]*::/iu.test(url)) return 'unknown';
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//iu.exec(url);
  if (scheme !== null) {
    if (scheme[1]?.toLowerCase() === 'file') return 'local';
    try {
      const parsed = new URL(url);
      const host = (/^https?:$/u.test(parsed.protocol) ? parsed.host : parsed.hostname).toLowerCase();
      return parsed.hostname === '' ? 'unknown' : { host, path: path(decodeURIComponent(parsed.pathname)) };
    } catch {
      return 'unknown';
    }
  }
  if (/^[a-z]:[\\/]/iu.test(url)) return 'local';
  // `[user@]host`, or a bracketed `[user@]host:port` or IPv6 address, before the colon that starts the path.
  const bracketed = /^(?:[^@/[\]]*@)?\[(?:[^@/[\]]*@)?([^/[\]]+)\]:(.*)$/u.exec(url);
  if (bracketed !== null) {
    const inner = bracketed[1] ?? '';
    const host = inner.split(':').length === 2 ? inner.slice(0, inner.indexOf(':')) : `[${inner}]`;
    return host === '' ? 'unknown' : { host: host.toLowerCase(), path: path(bracketed[2] ?? '') };
  }
  const colon = url.indexOf(':');
  const slash = url.indexOf('/');
  if (colon === -1 || (slash !== -1 && slash < colon)) return 'local';
  const host = url.slice(url.lastIndexOf('@', colon) + 1, colon);
  return host === '' || /[[\]]/u.test(host) ? 'unknown' : { host: host.toLowerCase(), path: path(url.slice(colon + 1)) };
}

/** The host and project path of a remote URL, as {@link remoteAt} reads it, or none when it names no host. */
export function remoteOf(url: string): Remote | undefined {
  const at = remoteAt(url);
  return typeof at === 'string' ? undefined : at;
}

/**
 * Where the remote `name` points, as {@link remoteAt} reads its fetch URL, or
 * its push URL when the fetch URL names no host: `local` only when both are on
 * this machine; `missing` when this clone has no remote by that name. The
 * caller names the remote: it settled which one the mainline is on.
 */
export function mainlineRemote(root: string, name: string): ReturnType<typeof remoteAt> | 'missing' {
  const url = (...push: readonly string[]): string => execFileSync('git', ['remote', 'get-url', ...push, name], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  let fetched: string;
  try {
    fetched = url();
  } catch {
    return 'missing';
  }
  const fetch = remoteAt(fetched);
  if (typeof fetch !== 'string') return fetch;
  const push = remoteAt(url('--push'));
  return typeof push !== 'string' || push === 'unknown' ? push : fetch;
}

/** The proposals of the first adapter that owns the host of `remote`, or, when none does, each adapter's reason. */
export function proposalsOn(root: string, remote: Remote): Exclude<ForgeRead, { kind: 'declined' }> | { readonly kind: 'unowned'; readonly host: string; readonly why: readonly string[] } {
  const why: string[] = [];
  for (const adapter of ADAPTERS) {
    const read = adapter.read(root, remote);
    if (read.kind !== 'declined') return read;
    why.push(read.why);
  }
  return { kind: 'unowned', host: remote.host, why };
}
