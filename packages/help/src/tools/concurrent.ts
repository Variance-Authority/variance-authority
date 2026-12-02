/**
 * `docs_concurrent` — which other unmerged work touches what this checkout's
 * change touches, or the files and lines the asker names before it edits them:
 * the other worktrees of the repository, and the open pull or merge requests
 * the forge's CLI lists, each named once with what it shares.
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
import { FILES_LISTED, GITHUB, mainlineRemote, proposalsOn, remoteOf, type ForgeWords } from './forge.js';
import { plural } from './format.js';
import { filesOf, placesOf } from './orient.js';

/**
 * The mainline when the caller selected none: the branch the remote names as
 * its head, as a fetch leaves it — what the CLI's selection answers for a
 * checkout with no share configured. The CLI hands its own selection in.
 */
export const MAINLINE = 'refs/remotes/origin/HEAD';

/** The answer, and what of it could not be read. */
export interface Concurrent extends UnmergedChanges {
  /** The forge whose CLI read the open proposals, when one did or failed to. */
  readonly forge?: ForgeWords;
  /** Why the open proposals were not read, when the CLI that owns the host could not read them. */
  readonly pullRequestsUnread?: string;
  /** Why none can be open, when no remote names a host: there was nothing to read, and nothing failed. */
  readonly pullRequestsNone?: string;
  /** The mainline remote's host, when no CLI here reads it, and each one's reason. Nothing failed. */
  readonly proposalsUnowned?: { readonly host?: string; readonly why: readonly string[] };
  /** True when the CLI listed as many as were asked for, so more may be open. */
  readonly pullRequestsCapped?: boolean;
}

/** The fetch and push URLs of each remote of the checkout at `root`, as git rewrites them: `gh` names a repository by either. */
function remoteUrls(root: string): readonly string[] {
  return execFileSync('git', ['remote', '-v'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n').flatMap((row) => {
    const url = /^\S+\t(.+) \((?:fetch|push)\)$/u.exec(row);
    return url?.[1] === undefined ? [] : [url[1]];
  });
}

/**
 * The open proposals on the forge of the checkout at `root`, read by the
 * adapter whose CLI owns the host of the remote `mainline` tracks. No CLI is
 * asked when no remote names a host and `GH_REPO` names no repository in their place.
 */
export function openProposals(root: string, mainline: string): ReturnType<typeof proposalsOn> | { readonly kind: 'none'; readonly why: string } {
  if (process.env['GH_REPO'] === undefined && !remoteUrls(root).some((url) => remoteOf(url) !== undefined)) return { kind: 'none', why: 'no remote of this checkout is on GitHub' };
  return proposalsOn(root, mainlineRemote(root, mainline));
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
 * are named. The forge is asked only when there is something to compare.
 */
export function concurrentOf(root: string, mainline: string = MAINLINE, planned: readonly PlannedPlace[] = []): Concurrent {
  let pulls: ReturnType<typeof openProposals> | undefined; // set only when the comparison asked for them
  const listed = (): readonly ListedPullRequest[] => {
    pulls = openProposals(root, mainline);
    return pulls.kind === 'read' ? pulls.listed : [];
  };
  try {
    const read = unmergedChanges(root, mainline, listed, planned);
    if (pulls === undefined) return read;
    if (pulls.kind === 'none') return { ...read, pullRequestsNone: pulls.why };
    if (pulls.kind === 'unowned') return { ...read, proposalsUnowned: { ...(pulls.host === undefined ? {} : { host: pulls.host }), why: pulls.why } };
    if (pulls.kind === 'unread') return { ...read, forge: pulls.words, pullRequestsUnread: pulls.why };
    return { ...read, forge: pulls.words, ...(pulls.listed.length >= pulls.words.limit ? { pullRequestsCapped: true } : {}) };
  } catch (error) {
    throw operatorError(
      `The mainline \`${mainline}\` could not be read against this checkout: ${error instanceof Error ? error.message : String(error)}. ` +
        'Fetch, and set it with `git remote set-head origin --auto` if the clone has none.',
      { cause: error },
    );
  }
}

function placeOf(place: UnmergedPlace, words: ForgeWords): string {
  return place.kind === 'worktree'
    ? `worktree ${place.path}${place.branch === undefined ? '' : ` (${place.branch})`}`
    : `${words.noun} ${words.sigil}${String(place.number)} (${place.branch})`;
}

const spans = (ranges: readonly { readonly start: number; readonly end: number }[]): string =>
  ranges.map(({ start, end }) => (start === end ? String(start) : `${String(start)}-${String(end)}`)).join(', ');

function shared(one: Sharing, words: ForgeWords): readonly string[] {
  // Two places of one change: the pull request is the second, so a worktree leads.
  const places = [...one.places].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'worktree' ? -1 : 1));
  return [
    places.map((place) => placeOf(place, words)).join(', '),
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
  const words = read.forge ?? GITHUB;
  const why = { 'head-not-held': 'its head is not in this clone', 'lines-unread': 'git could not read its lines' } as const;
  const filesOnly = read.sharing.flatMap(({ filesOnly: reason, places }) => reason === undefined ? [] : places.flatMap((place) =>
    place.kind === 'pull-request' ? [`${words.sigil}${String(place.number)}: ${why[reason]}, so only its files were compared.`] : []));
  return [
    read.asked === 'named'
      ? `Planned: ${plural(read.files, 'file')} named, compared at ${read.base.slice(0, 12)}, this checkout's merge base with ${read.mainline}.`
      : `This change: ${plural(read.files, 'file')} changed since ${read.base.slice(0, 12)}, its merge base with ${read.mainline}.`,
    'Lines are numbered as that commit holds them. Sharing a file or a line is where two changes meet, not a conflict.',
    '',
    ...(read.sharing.length === 0 ? [`No other unmerged change touches ${read.asked === 'named' ? 'the files named' : 'what this one does'}.`] : read.sharing.flatMap((one) => [...shared(one, words), ''])),
    ...(read.apart === 0 ? [] : [`${plural(read.apart, 'other change shares', 'other changes share')} nothing with ${read.asked === 'named' ? 'the files named' : 'this one'}.`]),
    ...filesOnly,
    ...read.otherBase.map(({ number, base }) => `${words.sigil}${String(number)}: \`${words.cli}\` lists its files against \`${base}\`, not the mainline, so what it shares may differ from this.`),
    ...read.filesCut.map((number) => `${words.sigil}${String(number)}: \`${words.cli}\` lists only its first ${String(FILES_LISTED)} files, so it may share more than this says.`),
    ...(read.pullRequestsUnread === undefined ? [] : [`Open ${words.noun}s were not read: ${read.pullRequestsUnread}.`]),
    ...(read.pullRequestsNone === undefined ? [] : [`No open pull requests to read: ${read.pullRequestsNone}.`]),
    ...(read.proposalsUnowned === undefined ? [] : [read.proposalsUnowned.host === undefined ? `Open proposals of this checkout are not read (${read.proposalsUnowned.why.join('; ')}).` : `Open proposals on ${read.proposalsUnowned.host} are not read: no CLI here reads that host (${read.proposalsUnowned.why.join('; ')}).`]),
    ...(read.pullRequestsCapped === true ? [`Only the first ${String(words.limit)} open ${words.noun}s were read; more may be open.`] : []),
    ...read.unread.map((path) => `Worktree ${path} could not be read.`),
  ].join('\n').replace(/\n+$/u, '');
}

/** Typed over nothing, like `docs_containment`: the checkout is the one the host names on the call. */
export const concurrent: Tool<unknown> = {
  name: 'docs_concurrent',
  description:
    'Other worktrees and open pull or merge requests that change the files named, or this checkout\'s diff, ' +
    'with the lines and files both changed. Reads git, and `gh` or `glab` for the host; writes nothing.',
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
