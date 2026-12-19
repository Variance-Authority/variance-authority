/**
 * `docs_concurrent` — which other work active within a window touches what
 * this checkout's change touches, or the files and lines the asker names
 * before it edits them: the other worktrees of the repository and the remote
 * branches a fetch moved, each named once with what it shares.
 *
 * It reads and stops there. Sharing a file or a line is a place two changes
 * meet, not a conflict, and sharing nothing is a finding within what was read,
 * not independence. Active is moved within the window: an unmerged branch
 * nobody moved is not somebody working, and is not read.
 */

// compass: variance-authority.report.agent-surface

import { isAbsolute } from 'node:path';
import { spanMilliseconds, spanOf } from '@variance-authority/core/span';
import { spellingOf, type Spelling, type Tool } from '@variance-authority/mcp/tools';
import { unmergedChanges, unmergedWork, type ActiveWindow, type PlannedPlace, type Sharing, type UnmergedChanges, type UnmergedPlace } from '@variance-authority/sense';
import { operatorError } from '../operator.js';
import { plural, span } from './format.js';
import { filesOf, placesOf } from './orient.js';

/** The ref the mainline is read at, and the remote it tracks. */
export interface Mainline {
  readonly ref: string;
  readonly remote: string;
}

/**
 * The mainline the host selected, or a refusal naming the host that selects one.
 *
 * Selection reads the share configuration, which `variance` owns and this
 * package cannot see, so it is handed in rather than defaulted here: a default
 * would answer from one line while `variance ask` refuses or reads another.
 */
export function selectedMainline(tool: string, invocation: { readonly mainline?: Mainline } | undefined): Mainline {
  const mainline = invocation?.mainline;
  if (mainline !== undefined) return mainline;
  throw operatorError(
    `\`${tool}\` measures from the mainline, and this host selected no mainline. ` +
      'Ask `variance`, which selects it from the share configuration: `variance serve`, or `variance ask` from a shell.',
  );
}

/** The answer. */
export type Concurrent = UnmergedChanges;

/** The window when none is named: work moved in the last two hours is active. */
export const ACTIVE_WINDOW = '2h';

/** The window said, a span of hours, days or weeks such as `2h`, in milliseconds; a month has no fixed length, so `m` is refused. */
function activeWindowOf(said: string = ACTIVE_WINDOW): number {
  const span = spanOf(said);
  const window = span === undefined ? undefined : spanMilliseconds(span);
  if (window === undefined) throw operatorError(`\`--since ${said}\` is no window: say hours, days or weeks, such as \`1h\`, \`2h\` or \`3d\`.`);
  return window;
}

/** The window `input` names, or {@link ACTIVE_WINDOW}, as a time in milliseconds from `now`. */
export function sinceIn(input: Readonly<Record<string, unknown>> | undefined, now: number): number {
  const said = input?.['since'];
  if (said !== undefined && typeof said !== 'string') throw operatorError('`since` is a window such as `2h`.');
  return now - activeWindowOf(said);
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
 * What the checkout at `root` shares with every other change that moved at or
 * after `since`, in milliseconds, measured from `mainline`: its own change, or
 * the `planned` places when any are named.
 */
export function concurrentOf(root: string, mainline: Mainline, since: number, planned: readonly PlannedPlace[] = []): Concurrent {
  return againstMainline(mainline, () => unmergedChanges(root, mainline.ref, since, planned));
}

/** One unmerged change, its places as {@link formatConcurrent} names them. */
export interface UnmergedSaid {
  readonly places: readonly string[];
  /** Whether it is the change of the checkout that asked. */
  readonly here: boolean;
  /** The files it changes, as git spells them. */
  readonly files: readonly string[];
}

/**
 * Every change {@link concurrentOf} would compare one with, the checkout's own
 * among them and none compared, with a sentence for each place that was not
 * read and for what the window left out. `around` widens the checkout's own
 * files, the only ones a worktree quiet in the window is asked about.
 */
export function unmergedOf(
  root: string,
  mainline: Mainline,
  since: number,
  now: number,
  around: (files: readonly string[]) => readonly string[],
): { readonly changes: readonly UnmergedSaid[]; readonly missed: readonly string[] } {
  const read = againstMainline(mainline, () => unmergedWork(root, mainline.ref, since, around));
  if ('unchanged' in read) return { changes: [], missed: [`This checkout changes nothing from the mainline, so there is nothing to set other work beside, and none is read.`] };
  return { changes: read.changes.map(({ places, here, files }) => ({ places: places.map(placeOf), here, files })), missed: [...windowSaid(read.window, now), ...missedOf(read)] };
}

/** What `reading` read, or a refusal naming the mainline when git could not read it. */
function againstMainline<T>(mainline: Mainline, reading: () => T): T {
  try {
    return reading();
  } catch (error) {
    throw operatorError(
      `The mainline \`${mainline.ref}\` could not be read against this checkout: ${error instanceof Error ? error.message : String(error)}. ` +
        'Fetch, and set it with `git remote set-head origin --auto` if the clone has none.',
      { cause: error },
    );
  }
}

function placeOf(place: UnmergedPlace): string {
  if (place.kind === 'worktree') return `worktree ${place.path}${place.branch === undefined ? '' : ` (${place.branch})`}`;
  return `branch ${place.ref}`;
}

/** A time span as a reader says it: minutes under two hours, hours under two days, then days. */
function ago(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 120) return plural(minutes, 'minute');
  return minutes < 2880 ? plural(Math.round(minutes / 60), 'hour') : plural(Math.round(minutes / 1440), 'day');
}

/** A time as the answer names it: to the minute, in UTC. */
const minute = (at: number): string => `${new Date(at).toISOString().slice(0, 16)}Z`;

/** What the window left out, in one sentence; none when it left out nothing. */
function windowSaid(window: ActiveWindow, now: number): readonly string[] {
  // Nothing left out says nothing.
  if (window.idle === 0) return [];
  const fetched = window.fetched === undefined ? 'this clone has not fetched' : `the last fetch was ${ago(now - window.fetched)} ago`;
  return [`Work moved before ${minute(window.since)}, ${ago(now - window.since)} ago, is not read: ${plural(window.idle, 'worktree or remote branch', 'worktrees and remote branches')}. Remote branches are as fresh as the last fetch, and ${fetched}. A pull request from a fork is not seen.`];
}

const spans = (ranges: readonly { readonly start: number; readonly end: number }[]): string =>
  ranges.map(span).join(', ');

function shared(one: Sharing): readonly string[] {
  // Two places of one change: the remote branch is the second, so a worktree leads.
  const places = [...one.places].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'worktree' ? -1 : 1));
  return [
    places.map(placeOf).join(', '),
    ...[...one.lines].map(([file, ranges]) => `  same lines: ${file} ${spans(ranges)}`),
    ...(one.files.length === 0 ? [] : [`  same file: ${one.files.join(', ')}`]),
  ];
}

/** A sentence for each place not read. */
function missedOf(read: Pick<UnmergedChanges, 'unread' | 'window'>): readonly string[] {
  return [
    ...(read.window.undated === 0 ? [] : [read.window.undated === 1 ? '1 remote branch has no fetch in its log, so when it moved is not known, and it is not read.' : `${String(read.window.undated)} remote branches have no fetch in their logs, so when they moved is not known, and they are not read.`]),
    ...(read.window.branchesUnread === undefined ? [] : [`Remote branches were not read: ${read.window.branchesUnread}.`]),
    ...read.unread.map((place) => `${isAbsolute(place) ? 'Worktree' : 'Branch'} ${place} could not be read.`),
  ];
}

/** The question an asker types to name what it plans to change, on the surface it asked on. */
const naming = (spell: Spelling): string => spell.question(concurrent, { files: '<path>[:<first>-<last>],...' });

/** The answer as its reader reads it, any question it names spelled by `spell`. */
export function formatConcurrent(read: Concurrent, now: number, spell: Spelling = spellingOf(undefined)): string {
  if (read.files === 0) {
    return [
      `No change to compare: no files are named, and this checkout changed nothing since ${read.base.slice(0, 12)}, its merge base with ${read.mainline}.`,
      'Name the files you plan to change, with their lines when you know them:',
      naming(spell),
    ].join('\n');
  }
  return [
    read.asked === 'named'
      ? `Planned: ${plural(read.files, 'file')} named, compared at ${read.base.slice(0, 12)}, this checkout's merge base with ${read.mainline}.`
      : `This change: ${plural(read.files, 'file')} changed since ${read.base.slice(0, 12)}, its merge base with ${read.mainline}.`,
    'Lines are numbered as that commit holds them. Sharing a file or a line is where two changes meet, not a conflict.',
    '',
    ...(read.sharing.length === 0 ? [`No other change active since ${minute(read.window.since)} touches ${read.asked === 'named' ? 'the files named' : 'what this one does'}.`] : read.sharing.flatMap((one) => [...shared(one), ''])),
    ...(read.apart === 0 ? [] : [`${plural(read.apart, 'other change shares', 'other changes share')} nothing with ${read.asked === 'named' ? 'the files named' : 'this one'}.`]),
    ...windowSaid(read.window, now),
    ...missedOf(read),
  ].join('\n').replace(/\n+$/u, '');
}

/** Typed over nothing, like `docs_containment`: the checkout is the one the host names on the call. */
export const concurrent: Tool<unknown> = {
  name: 'docs_concurrent',
  description:
    'Worktrees and remote branches active in the window that change the files named or this checkout\'s diff, ' +
    'with the lines both changed. Reads git only.',
  inputSchema: {
    type: 'object',
    properties: {
      files: {
        type: 'array',
        items: { type: 'string' },
        description: 'Git paths you plan to change, each optionally :line or :first-last.',
      },
      since: {
        type: 'string',
        description: 'Window such as 1h, 2h or 3d; default 2h.',
      },
    },
    additionalProperties: false,
  },

  run: (_subject, input, invocation) => {
    const root = invocation?.root;
    if (root === undefined) throw new Error('`docs_concurrent` reads the worktrees of a checkout, and this host named none');
    const now = Date.now();
    return formatConcurrent(concurrentOf(root, selectedMainline('docs_concurrent', invocation), sinceIn(input, now), plannedIn(input)), now, spellingOf(invocation));
  },
};

/** The places named in `input`, as {@link concurrentOf} takes them: what the CLI and the help binary hand in. */
export const plannedIn = (input: Readonly<Record<string, unknown>> | undefined): readonly PlannedPlace[] => plannedOf(filesOf(input ?? {}));
