/**
 * What a forge's CLI answered, read as the proposals open on a checkout's
 * forge: where a remote URL points, whether a CLI owns its host, and the
 * pull or merge requests it listed. Each CLI decides whether it owns the host;
 * nothing here names a forge from a host's spelling. Pure: every answer is a
 * value `forge-run.ts` returned.
 *
 * An adapter answers with the proposals it read, why it could not read them,
 * or that it does not own the host. The first that does not decline answers.
 */

// compass: variance-authority.report.agent-surface

import type { ListedPullRequest, ProposalWords } from '@variance-authority/sense';
import type { Ran } from './forge-run.js';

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

/** The CLIs asked whether they own the host before they read, in order: `gh` first, so a GitHub checkout never runs `glab`. */
export const ADAPTERS = ['gh', 'glab'] as const;

/** As many files of one pull request as `gh pr list` gives: a list this long may miss some. */
const FILES_LISTED = 100;

/** How `gh` names its proposals. */
export const GITHUB: ForgeWords = { cli: 'gh', noun: 'pull request', sigil: '#', limit: 200, cut: `lists only its first ${String(FILES_LISTED)} files` };

/** The fields `gh pr list --json` is asked for: only what the answer carries, never a title or a body. */
export const PULL_REQUEST_FIELDS = 'number,headRefOid,headRefName,baseRefName,isCrossRepository,files';

/**
 * The variables `gh` reads a token from (`gh help environment`):
 * `GH_ENTERPRISE_TOKEN` and `GITHUB_ENTERPRISE_TOKEN` for any host but
 * github.com, so `gh auth token --hostname` answers them for a GitLab as well.
 */
export const GITHUB_TOKEN_VARIABLES = ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN', 'GITHUB_ENTERPRISE_TOKEN'];

/**
 * Whether `host` is `gh`'s own — `GH_HOST`, or github.com — where a token in
 * its environment is meant for it and wins; on any other host only a token it
 * stores counts, read and sent with its token variables left out, so a token
 * meant for another host is never sent there.
 */
export const githubOwnHost = (host: string, ghHost: string | undefined): boolean => host === (hostNamed(ghHost ?? '') ?? 'github.com');

/**
 * `gh` owns a host it holds a token for, as `gh auth token --hostname` read it
 * offline: a refused token or a failed network is `gh pr list` failing. None
 * when it owns the host; else why it declines.
 */
export function githubDeclines(holds: boolean | 'missing'): Extract<ForgeRead, { kind: 'declined' }> | undefined {
  if (holds === 'missing') return { kind: 'declined', why: '`gh` is not installed' };
  return holds ? undefined : { kind: 'declined', why: '`gh` stores no login for it' };
}

/** The open pull requests `gh pr list` printed, or why they were not read. */
export function pullRequestsRead(listed: Ran): ForgeRead {
  if (!('out' in listed)) return { kind: 'unread', forge: GITHUB, why: 'missing' in listed ? '`gh` is not installed' : `\`gh pr list\` ${listed.failed}` };
  try {
    const rows = JSON.parse(listed.out) as readonly { number: number; headRefOid: string; headRefName: string; baseRefName?: string; isCrossRepository?: boolean; files?: readonly { path: string }[] }[];
    return { kind: 'read', forge: GITHUB, listed: rows.map((row) => ({ number: row.number, words: GITHUB, head: row.headRefOid, branch: row.headRefName, ...(row.baseRefName === undefined ? {} : { base: row.baseRefName }), ...(row.isCrossRepository === true ? { crossRepository: true } : {}), ...((row.files ?? []).length >= FILES_LISTED ? { filesCut: true } : {}), files: (row.files ?? []).map((file) => file.path) })) };
  } catch {
    return { kind: 'unread', forge: GITHUB, why: '`gh pr list` answered with something that is not its JSON' };
  }
}

/** How `glab` names its proposals. */
const GITLAB: ForgeWords = { cli: 'glab', noun: 'merge request', sigil: '!', limit: 100, cut: 'lists fewer of its files than it changes' };

/** A merge request GitLab gave no file count for: its list may be whole, or cut. */
const GITLAB_UNCOUNTED: ProposalWords = { ...GITLAB, cut: 'may list fewer of its files than it changes' };

/**
 * One GraphQL query for the open merge requests of a project and the paths each
 * changes: only the fields the answer carries, never a title, a description or
 * a patch. GraphQL gives at most 100 nodes a page.
 */
export const MERGE_REQUESTS = `query($path: ID!) { project(fullPath: $path) { mergeRequests(state: opened, first: ${String(GITLAB.limit)}) { nodes { iid diffHeadSha sourceBranch targetBranch sourceProjectId targetProjectId diffStats { path } diffStatsSummary { fileCount } } } } }`;

/**
 * The variables `glab` reads a token from for any host (its schema's `token`
 * key). They are left out of the environment its stored token is read in, so a
 * token meant for one GitLab never makes `glab` own another host — github.com
 * among them; a host such a token is for is named by `GITLAB_HOST`, which
 * `glab config get host` still reads.
 */
export const GITLAB_TOKEN_VARIABLES = ['GITLAB_TOKEN', 'GITLAB_ACCESS_TOKEN', 'OAUTH_TOKEN'];

/**
 * Whether `host` is the one `glab config get host` named as `glab`'s own
 * (gitlab.com unless set, or `GITLAB_HOST`): there it reads with its
 * environment; `missing` when `glab` is not installed.
 */
export function gitlabOwnHost(said: Ran, host: string): boolean | 'missing' {
  if ('missing' in said) return 'missing';
  return 'out' in said && hostNamed(said.out) === host.toLowerCase();
}

/**
 * `glab` owns the host it names as its own and every host it stores a token
 * of its own for, both read offline, so a token the forge refuses or a network
 * that fails is `glab api` failing, not a host `glab` stores no login for.
 * None when it owns the host; else why it declines.
 */
export function gitlabDeclines(ownHost: boolean | 'missing', storesToken: boolean): Extract<ForgeRead, { kind: 'declined' }> | undefined {
  if (ownHost === 'missing') return { kind: 'declined', why: '`glab` is not installed' };
  return ownHost || storesToken ? undefined : { kind: 'declined', why: '`glab` stores no login for it and does not name it as its host' };
}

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
 * The open merge requests of the project at `path` and their paths, as
 * `glab api graphql` answered `MERGE_REQUESTS`, or why they were not read. A
 * merge request whose diff stats name fewer paths than it changes files, or
 * none, is cut.
 */
export function mergeRequestsRead(answered: Ran, path: string): ForgeRead {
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
  if (!Array.isArray(nodes)) return { kind: 'unread', forge: GITLAB, why: `\`glab api\` answered without the open merge requests of ${path}` };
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
}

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

/**
 * The host a CLI's setting names as its own — `GH_HOST`, `GITLAB_HOST` or
 * `glab config get host` — as {@link remoteAt} reads a remote's: a bare host or
 * a URL, which may be `https://gitlab.corp/`. None when it names none.
 */
function hostNamed(said: string): string | undefined {
  const trimmed = said.trim();
  if (trimmed === '') return undefined;
  const at = remoteAt(/^[a-z][a-z0-9+.-]*:\/\//iu.test(trimmed) ? trimmed : `https://${trimmed}`);
  return typeof at === 'string' ? undefined : at.host;
}

/** The host and project path of a remote URL, as {@link remoteAt} reads it, or none when it names no host. */
export function remoteOf(url: string): Remote | undefined {
  const at = remoteAt(url);
  return typeof at === 'string' ? undefined : at;
}

/**
 * Where a remote points whose fetch URL names no host (`fetch`, as
 * {@link remoteAt} read it): its push URL's host when that names one or does
 * not parse, else `fetch` — `local` only when both are on this machine.
 */
export function pushedAt(fetch: 'local' | 'unknown', push: string | undefined): ReturnType<typeof remoteAt> {
  const at = push === undefined ? fetch : remoteAt(push);
  return typeof at !== 'string' || at === 'unknown' ? at : fetch;
}
