/**
 * `docs_concurrent` — which other unmerged work touches what this checkout's
 * change touches, or the files and lines the asker names before it edits them:
 * the other worktrees of the repository, and the open pull requests `gh`
 * lists, each named once with what it shares.
 *
 * It reads and stops there. Sharing a file or a line is a place two changes
 * meet, not a conflict, and sharing nothing is a finding within what was read,
 * not independence. A pull request's title and body are never read: of another
 * author's pull request only its number, branch name and paths reach the answer.
 */

// compass: variance-authority.report.agent-surface

import { execFileSync } from 'node:child_process';
import { spellingOf, type Spelling, type Tool } from '@variance-authority/mcp/tools';
import { unmergedChanges, type ListedPullRequest, type PlannedPlace, type Sharing, type UnmergedChanges, type UnmergedPlace } from '@variance-authority/sense';
import { operatorError } from '../operator.js';
import { plural } from './format.js';
import { filesOf, placesOf } from './orient.js';

/**
 * The mainline when the caller selected none: the branch the remote names as
 * its head, as a fetch leaves it — what the CLI's selection answers for a
 * checkout with no share configured. The CLI hands its own selection in.
 */
export const MAINLINE = 'refs/remotes/origin/HEAD';

/** How long `gh` may take before it is stopped and the pull requests are named as not read: a stalled network answers nothing. */
const GH_TIMEOUT_MS = 30_000;

/** As many open pull requests as are read; a list this long says more may be open. */
const PULL_REQUESTS_READ = 200;

/** As many files of one pull request as `gh pr list` gives: its query asks for the first 100, so a list this long may miss some. */
const FILES_LISTED = 100;

/** The answer, and what of it could not be read. */
export interface Concurrent extends UnmergedChanges {
  /** Why the open pull requests were not read, when they were not. */
  readonly pullRequestsUnread?: string;
  /** Why none can be open, when no remote is on GitHub: there was nothing to read, and nothing failed. */
  readonly pullRequestsNone?: string;
  /** True when `gh` listed as many as were asked for, so more may be open. */
  readonly pullRequestsCapped?: boolean;
}

/** What `gh` says when no remote of the checkout is on a GitHub host it knows: its refusal to name a repository, not a failure to read one. */
const NO_GITHUB_HOST = 'point to a known GitHub host';

/**
 * Whether a remote URL names a host, as git reads it: a `scheme://` URL other
 * than `file://`, or the scp-like `host:path`, whose colon comes before any
 * slash. A path, a `file://` URL and a drive letter name none, so they are
 * repositories on this machine, which no pull request can be open on.
 */
function hosted(url: string): boolean {
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//iu.exec(url);
  if (scheme !== null) return scheme[1]?.toLowerCase() !== 'file';
  if (/^[a-z]:[\\/]/iu.test(url)) return false;
  const colon = url.indexOf(':');
  const slash = url.indexOf('/');
  return colon > 0 && (slash === -1 || colon < slash);
}

/** The fetch URL of each remote of the checkout at `root`, as git rewrites it; absent when git cannot say, so `gh` is asked. */
function remoteUrls(root: string): readonly string[] | undefined {
  try {
    const out = execFileSync('git', ['remote', '-v'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return out.split('\n').flatMap((row) => {
      const fetched = /^\S+\t(.+) \(fetch\)$/u.exec(row);
      return fetched?.[1] === undefined ? [] : [fetched[1]];
    });
  } catch {
    return undefined;
  }
}

/**
 * Open pull requests from `gh`, why they were not read, or why none can be
 * open. `gh` is not asked when no remote names a host; when one does, `gh`
 * decides which hosts are GitHub, Enterprise hosts it is logged in to among them.
 */
export function openPullRequests(root: string): { readonly listed: readonly ListedPullRequest[] } | { readonly unread: string } | { readonly none: string } {
  const urls = remoteUrls(root);
  if (urls !== undefined && !urls.some(hosted)) return { none: 'no remote of this checkout is on GitHub' };
  let out: string;
  try {
    out = execFileSync('gh', ['pr', 'list', '--state', 'open', '--limit', String(PULL_REQUESTS_READ), '--json', 'number,headRefOid,headRefName,baseRefName,isCrossRepository,files'], {
      timeout: GH_TIMEOUT_MS,
      cwd: root,
      encoding: 'utf8',
      maxBuffer: Infinity,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const code = (error as { code?: unknown }).code;
    if (code === 'ENOENT') return { unread: '`gh` is not installed' };
    const stderr = (error as { stderr?: unknown }).stderr;
    if (typeof stderr === 'string' && stderr.includes(NO_GITHUB_HOST)) {
      return { none: 'no remote of this checkout is on a GitHub host `gh` knows; `gh auth login --hostname <host>` adds one' };
    }
    const status = (error as { status?: unknown }).status;
    return { unread: `\`gh pr list\` failed${typeof status === 'number' ? ` (exit ${String(status)})` : ''}` };
  }
  try {
    const rows = JSON.parse(out) as readonly { number: number; headRefOid: string; headRefName: string; baseRefName?: string; isCrossRepository?: boolean; files?: readonly { path: string }[] }[];
    return { listed: rows.map((row) => ({ number: row.number, head: row.headRefOid, branch: row.headRefName, ...(row.baseRefName === undefined ? {} : { base: row.baseRefName }), ...(row.isCrossRepository === true ? { crossRepository: true } : {}), ...((row.files ?? []).length >= FILES_LISTED ? { filesCut: true } : {}), files: (row.files ?? []).map((file) => file.path) })) };
  } catch {
    return { unread: '`gh pr list` answered with something that is not its JSON' };
  }
}

/**
 * Each place as said, `<path>`, `<path>:<line>` or `<path>:<first>-<last>`,
 * the path from the checkout's top level, the lines as the checkout holds them.
 */
export function plannedOf(said: readonly string[]): readonly PlannedPlace[] {
  return placesOf(said).map(({ said: one, file, lines }) => {
    if (lines !== undefined && (lines.start < 1 || lines.end < lines.start)) {
      throw operatorError(`\`${one}\` names lines ${String(lines.start)} to ${String(lines.end)}; lines run from 1, the first no later than the last.`);
    }
    return lines === undefined ? { file } : { file, lines };
  });
}

/**
 * What the checkout at `root` shares with every other unmerged change,
 * measured from `mainline`: its own change, or the `planned` places when any
 * are named. `gh` is asked only when there is something to compare.
 */
export function concurrentOf(root: string, mainline: string = MAINLINE, planned: readonly PlannedPlace[] = []): Concurrent {
  let pulls: ReturnType<typeof openPullRequests> | undefined; // set only when the comparison asked for them
  const listed = (): readonly ListedPullRequest[] => {
    pulls = openPullRequests(root);
    return 'listed' in pulls ? pulls.listed : [];
  };
  try {
    const read = unmergedChanges(root, mainline, listed, planned);
    if (pulls === undefined) return read;
    if ('unread' in pulls) return { ...read, pullRequestsUnread: pulls.unread };
    if ('none' in pulls) return { ...read, pullRequestsNone: pulls.none };
    return pulls.listed.length >= PULL_REQUESTS_READ ? { ...read, pullRequestsCapped: true } : read;
  } catch (error) {
    throw operatorError(
      `The mainline \`${mainline}\` could not be read against this checkout: ${error instanceof Error ? error.message : String(error)}. ` +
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

/** The question an asker types to name what it plans to change, on the surface it asked on. */
const naming = (spell: Spelling): string => spell.question(concurrent, { files: '<path>[:<first>-<last>],...' });

/** The answer as its reader reads it, any question it names spelled by `spell`. */
export function formatConcurrent(read: Concurrent, spell: Spelling = spellingOf(undefined)): string {
  if (read.files === 0) {
    return [
      `No change to compare: no files are named, and this checkout changed nothing since ${read.base.slice(0, 12)}, its merge base with ${read.mainline}.`,
      'Name the files you plan to change, with their lines when you know them:',
      naming(spell),
    ].join('\n');
  }
  const why = { 'head-not-held': 'its head is not in this clone', 'lines-unread': 'git could not read its lines' } as const;
  const filesOnly = read.sharing.flatMap(({ filesOnly: reason, places }) => reason === undefined ? [] : places.flatMap((place) =>
    place.kind === 'pull-request' ? [`#${String(place.number)}: ${why[reason]}, so only its files were compared.`] : []));
  return [
    read.asked === 'named'
      ? `Planned: ${plural(read.files, 'file')} named, compared at ${read.base.slice(0, 12)}, this checkout's merge base with ${read.mainline}.`
      : `This change: ${plural(read.files, 'file')} changed since ${read.base.slice(0, 12)}, its merge base with ${read.mainline}.`,
    'Lines are numbered as that commit holds them. Sharing a file or a line is where two changes meet, not a conflict.',
    '',
    ...(read.sharing.length === 0 ? [`No other unmerged change touches ${read.asked === 'named' ? 'the files named' : 'what this one does'}.`] : read.sharing.flatMap((one) => [...shared(one), ''])),
    ...(read.apart === 0 ? [] : [`${plural(read.apart, 'other change shares', 'other changes share')} nothing with ${read.asked === 'named' ? 'the files named' : 'this one'}.`]),
    ...filesOnly,
    ...read.otherBase.map(({ number, base }) => `#${String(number)}: \`gh\` lists its files against \`${base}\`, not the mainline, so what it shares may differ from this.`),
    ...read.filesCut.map((number) => `#${String(number)}: \`gh\` lists only its first ${String(FILES_LISTED)} files, so it may share more than this says.`),
    ...(read.pullRequestsUnread === undefined ? [] : [`Open pull requests were not read: ${read.pullRequestsUnread}.`]),
    ...(read.pullRequestsNone === undefined ? [] : [`No open pull requests to read: ${read.pullRequestsNone}.`]),
    ...(read.pullRequestsCapped === true ? [`Only the first ${String(PULL_REQUESTS_READ)} open pull requests were read; more may be open.`] : []),
    ...read.unread.map((path) => `Worktree ${path} could not be read.`),
  ].join('\n').replace(/\n+$/u, '');
}

/** Typed over nothing, like `docs_containment`: the checkout is the one the host names on the call. */
export const concurrent: Tool<unknown> = {
  name: 'docs_concurrent',
  description:
    'Other worktrees and open pull requests that change the files named, or this checkout\'s diff, ' +
    'with the lines and files both changed. Reads git and `gh`; writes nothing.',
  inputSchema: {
    type: 'object',
    properties: {
      files: {
        type: 'array',
        items: { type: 'string' },
        description: 'Git paths you plan to change, each optionally :line or :first-last.',
      },
    },
    additionalProperties: false,
  },

  run: (_subject, input, invocation) => {
    const root = invocation?.root;
    if (root === undefined) throw new Error('`docs_concurrent` reads the worktrees of a checkout, and this host named none');
    return formatConcurrent(concurrentOf(root, MAINLINE, plannedIn(input)), spellingOf(invocation));
  },
};

/** The places named in `input`, as {@link concurrentOf} takes them: what the CLI and the help binary hand in. */
export const plannedIn = (input: Readonly<Record<string, unknown>> | undefined): readonly PlannedPlace[] => plannedOf(filesOf(input ?? {}));
