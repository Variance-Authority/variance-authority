/**
 * The proposals open on a checkout's forge: what git cannot answer, asked of
 * the host's own CLI, which holds the login — `glab` for GitLab, `gh` for
 * GitHub. This file wires the two: it reads this process's environment, runs
 * what `forge-run.ts` runs and hands each answer to `forge-read.ts`, which
 * decides what it means. No token is stored.
 */

// compass: variance-authority.report.agent-surface

import {
  ADAPTERS, GITHUB, GITHUB_TOKEN_VARIABLES, GITLAB_TOKEN_VARIABLES, MERGE_REQUESTS, PULL_REQUEST_FIELDS,
  githubDeclines, githubOwnHost, gitlabDeclines, gitlabOwnHost, mergeRequestsRead, pullRequestsRead, pushedAt, remoteAt,
  type ForgeRead, type Remote,
} from './forge-read.js';
import { glabHost, glabStoresTokenFor, holdsToken, listPullRequests, queryGitLab, remoteUrl, without } from './forge-run.js';

/**
 * `gh` reads the mainline remote's open pull requests by `--repo`, never
 * `GH_REPO`'s, with the token that decided it owns the host: on its own host
 * its environment's, which `gh` prefers to a stored one; on any other, the
 * stored one, its token variables left out.
 */
function github(root: string, remote: Remote): ForgeRead {
  const env = githubOwnHost(remote.host, process.env['GH_HOST']) ? process.env : without(process.env, GITHUB_TOKEN_VARIABLES);
  return githubDeclines(holdsToken('gh', ['auth', 'token', '--hostname', remote.host], root, env))
    ?? pullRequestsRead(listPullRequests(root, `${remote.host}/${remote.path}`, GITHUB.limit, PULL_REQUEST_FIELDS, env));
}

/**
 * `glab` reads the mainline remote's open merge requests and their paths in
 * one GraphQL query: on its own host with its environment, elsewhere without
 * its token variables, so it sends the token it stores for that host.
 */
function gitlab(root: string, remote: Remote): ForgeRead {
  const ownHost = gitlabOwnHost(glabHost(root, process.env), remote.host);
  const env = ownHost === true ? process.env : without(process.env, GITLAB_TOKEN_VARIABLES);
  return gitlabDeclines(ownHost, ownHost === false && glabStoresTokenFor(remote.host, root, env))
    ?? mergeRequestsRead(queryGitLab(root, remote.host, MERGE_REQUESTS, remote.path, env), remote.path);
}

/** Each adapter's reader, by the CLI it runs. */
const READERS: Readonly<Record<(typeof ADAPTERS)[number], typeof github>> = { gh: github, glab: gitlab };

/**
 * Where the remote `name` points, as `remoteAt` reads its fetch URL, or its
 * push URL when the fetch URL names no host: `local` only when both are on
 * this machine; `missing` when this clone has no remote by that name. The
 * caller names the remote: it settled which one the mainline is on.
 */
export function mainlineRemote(root: string, name: string): ReturnType<typeof remoteAt> | 'missing' {
  const fetched = remoteUrl(root, name, false);
  if (fetched === undefined) return 'missing';
  const fetch = remoteAt(fetched);
  return typeof fetch === 'string' ? pushedAt(fetch, remoteUrl(root, name, true)) : fetch;
}

/** The proposals of the first adapter that owns the host of `remote`, or, when none does, each adapter's reason. */
export function proposalsOn(root: string, remote: Remote): Exclude<ForgeRead, { kind: 'declined' }> | { readonly kind: 'unowned'; readonly host: string; readonly why: readonly string[] } {
  const why: string[] = [];
  for (const adapter of ADAPTERS) {
    const read = READERS[adapter](root, remote);
    if (read.kind !== 'declined') return read;
    why.push(read.why);
  }
  return { kind: 'unowned', host: remote.host, why };
}
