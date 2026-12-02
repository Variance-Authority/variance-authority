/**
 * `docs_concurrent` — which other unmerged work touches what this checkout's
 * change touches: the other worktrees of the repository, and the open pull
 * requests `gh` lists, each named once with what it shares.
 *
 * It reads and stops there. Sharing a file or a line is a place two changes
 * meet, not a conflict, and sharing nothing is a finding within what was read,
 * not independence. A pull request's title and body are never read, so no text
 * another author wrote reaches the answer.
 */

// compass: variance-authority.reach

import { execFileSync } from 'node:child_process';
import type { Tool } from '@variance-authority/mcp/tools';
import { unmergedChanges, type ListedPullRequest, type Sharing, type UnmergedChanges, type UnmergedPlace } from '@variance-authority/sense';
import { operatorError } from '../operator.js';
import { plural } from './format.js';

/** The mainline every change is measured from: the branch the remote names as its head, as a fetch leaves it. */
export const MAINLINE = 'refs/remotes/origin/HEAD';

/** The answer, and what of it could not be read. */
export interface Concurrent extends UnmergedChanges {
  /** Why the open pull requests were not read, when they were not. */
  readonly pullRequestsUnread?: string;
}

/** Open pull requests from `gh`, or why there are none to read. */
export function openPullRequests(root: string): { readonly listed: readonly ListedPullRequest[] } | { readonly unread: string } {
  let out: string;
  try {
    out = execFileSync('gh', ['pr', 'list', '--state', 'open', '--limit', '200', '--json', 'number,headRefOid,headRefName,files'], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: Infinity,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (code === 'ENOENT') return { unread: '`gh` is not installed' };
    const status = (error as { status?: unknown }).status;
    return { unread: `\`gh pr list\` failed${typeof status === 'number' ? ` (exit ${String(status)})` : ''}` };
  }
  try {
    const rows = JSON.parse(out) as readonly { number: number; headRefOid: string; headRefName: string; files?: readonly { path: string }[] }[];
    return { listed: rows.map((row) => ({ number: row.number, head: row.headRefOid, branch: row.headRefName, files: (row.files ?? []).map((file) => file.path) })) };
  } catch {
    return { unread: '`gh pr list` answered with something that is not its JSON' };
  }
}

/** What the checkout at `root` shares with every other unmerged change. */
export function concurrentOf(root: string): Concurrent {
  const pulls = openPullRequests(root);
  try {
    const read = unmergedChanges(root, MAINLINE, 'listed' in pulls ? pulls.listed : []);
    return 'unread' in pulls ? { ...read, pullRequestsUnread: pulls.unread } : read;
  } catch (error) {
    throw operatorError(
      `The mainline \`${MAINLINE}\` could not be read against this checkout: ${error instanceof Error ? error.message : String(error)}. ` +
        'Fetch, and set it with `git remote set-head origin --auto` if the clone has none.',
      { cause: error },
    );
  }
}

function placeOf(place: UnmergedPlace): string {
  return place.kind === 'worktree'
    ? `worktree ${place.path}${place.branch === undefined ? '' : ` (${place.branch})`}`
    : `pull request #${String(place.number)} (${place.branch})`;
}

const spans = (ranges: readonly { readonly start: number; readonly end: number }[]): string =>
  ranges.map(({ start, end }) => (start === end ? String(start) : `${String(start)}-${String(end)}`)).join(', ');

function shared(one: Sharing): readonly string[] {
  // Two places of one change: the pull request is the second, so a worktree leads.
  const places = [...one.places].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'worktree' ? -1 : 1));
  return [
    places.map(placeOf).join(', '),
    ...[...one.lines].map(([file, ranges]) => `  same lines: ${file} ${spans(ranges)}`),
    ...(one.files.length === 0 ? [] : [`  same file: ${one.files.join(', ')}`]),
  ];
}

/** The answer as a person reads it. */
export function formatConcurrent(read: Concurrent): string {
  const notHeld = read.sharing.flatMap((one) => one.filesOnly === undefined ? [] : one.places.flatMap((place) => place.kind === 'pull-request' ? [`#${String(place.number)}`] : []));
  return [
    `This change: ${plural(read.files, 'file')} changed since ${read.base.slice(0, 12)}, its merge base with ${read.mainline}.`,
    'Lines are numbered as that commit holds them. Sharing a file or a line is where two changes meet, not a conflict.',
    '',
    ...(read.sharing.length === 0 ? ['No other unmerged change touches what this one does.'] : read.sharing.flatMap((one) => [...shared(one), ''])),
    ...(read.apart === 0 ? [] : [`${plural(read.apart, 'other change shares', 'other changes share')} nothing with this one.`]),
    ...notHeld.map((number) => `${number}: its head is not in this clone, so only its files were compared.`),
    ...(read.pullRequestsUnread === undefined ? [] : [`Open pull requests were not read: ${read.pullRequestsUnread}.`]),
    ...read.unread.map((path) => `Worktree ${path} could not be read.`),
  ].join('\n').replace(/\n+$/u, '');
}

/** Typed over nothing, like `docs_containment`: the checkout is the one the host names on the call. */
export const concurrent: Tool<unknown> = {
  name: 'docs_concurrent',
  description:
    'Which other unmerged changes touch what this checkout changes: every other git worktree of the ' +
    'repository, committed and uncommitted, and every open pull request `gh` lists, each named once ' +
    'with the files and the lines both changed. Measured from the merge base with the remote\'s head ' +
    'branch. A place two changes meet, not a conflict. Reads git and `gh`; writes nothing.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },

  run: (_subject, _input, invocation) => {
    const root = invocation?.root;
    if (root === undefined) throw new Error('`docs_concurrent` reads the worktrees of a checkout, and this host named none');
    return formatConcurrent(concurrentOf(root));
  },
};
