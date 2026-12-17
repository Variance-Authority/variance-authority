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

import { spellingOf, type Spelling, type Tool } from '@variance-authority/mcp/tools';
import { unmergedChanges, unmergedWork, type FilesOnly, type ListedPullRequest, type PlannedPlace, type ProposalPlace, type Sharing, type UnmergedChanges, type UnmergedPlace } from '@variance-authority/sense';
import { operatorError } from '../operator.js';
import type { ForgeWords } from './forge-read.js';
import { mainlineRemote, proposalsOn } from './forge.js';
import { plural, span } from './format.js';
import { filesOf, placesOf } from './orient.js';

/** The ref the mainline is read at, and the remote it tracks, whose open proposals are read. */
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

/**
 * What became of the open proposals of the mainline's remote: read by the CLI
 * of the forge that owns its host, or not read by it and why; none to read,
 * because that remote names no host; or its host, which no CLI here reads,
 * with each one's reason. Each proposal read carries its forge's words on its
 * place, so the answer names it without asking which forge read it.
 */
export type Proposals =
  | { readonly kind: 'read'; readonly forge: ForgeWords; /** True when the CLI listed as many as were asked for, so more may be open. */ readonly capped: boolean }
  | { readonly kind: 'unread'; readonly forge: ForgeWords; readonly why: string }
  | { readonly kind: 'none'; readonly why: string }
  | { readonly kind: 'unasked'; readonly why: string }
  | { readonly kind: 'unowned'; readonly host: string; readonly why: readonly string[] };

/** The answer, and what became of the open proposals: absent when nothing was compared, so no forge was asked. */
export interface Concurrent extends UnmergedChanges {
  readonly proposals?: Proposals;
}

/**
 * The open proposals of the remote `remote` on its forge, read by the adapter
 * whose CLI owns its host. No CLI is asked when that remote is on this
 * machine, names no host that can be read, or is none of this clone's: another
 * remote's proposals are not the mainline's.
 */
export function openProposals(root: string, remote: string): ReturnType<typeof proposalsOn> | { readonly kind: 'none' | 'unasked'; readonly why: string } {
  const at = mainlineRemote(root, remote);
  if (at === 'missing') return { kind: 'unasked', why: `this clone has no remote named \`${remote}\`` };
  if (at === 'unknown') return { kind: 'unasked', why: `no host could be read from the URL of the remote \`${remote}\`` };
  return at === 'local' ? { kind: 'none', why: `the mainline's remote \`${remote}\` is a repository on this machine` } : proposalsOn(root, at);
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
 * are named. The forge of the mainline's remote is asked only when there is
 * something to compare.
 */
export function concurrentOf(root: string, mainline: Mainline, planned: readonly PlannedPlace[] = []): Concurrent {
  const { read, proposals } = besideProposals(root, mainline, (listed) => unmergedChanges(root, mainline.ref, listed, planned));
  return proposals === undefined ? read : { ...read, proposals };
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
 * Every unmerged change {@link concurrentOf} would compare one with, the
 * checkout's own among them and none compared, with a sentence for each place
 * that was not read, or read in part.
 */
export function unmergedOf(root: string, mainline: Mainline): { readonly changes: readonly UnmergedSaid[]; readonly missed: readonly string[] } {
  const { read, proposals } = besideProposals(root, mainline, (listed) => unmergedWork(root, mainline.ref, listed));
  return { changes: read.changes.map(({ places, here, files }) => ({ places: places.map(placeOf), here, files })), missed: missedOf(read, proposals, 'change') };
}

/** What `reading` read, and what became of the open proposals it asked for; absent when it asked for none. */
function besideProposals<T>(root: string, mainline: Mainline, reading: (listed: () => readonly ListedPullRequest[]) => T): { readonly read: T; readonly proposals?: Proposals } {
  let pulls: ReturnType<typeof openProposals> | undefined; // set only when the comparison asked for them
  const listed = (): readonly ListedPullRequest[] => {
    pulls = openProposals(root, mainline.remote);
    return pulls.kind === 'read' ? pulls.listed : [];
  };
  try {
    const read = reading(listed);
    if (pulls === undefined) return { read };
    return { read, proposals: pulls.kind === 'read' ? { kind: 'read', forge: pulls.forge, capped: pulls.listed.length >= pulls.forge.limit } : pulls };
  } catch (error) {
    throw operatorError(
      `The mainline \`${mainline.ref}\` could not be read against this checkout: ${error instanceof Error ? error.message : String(error)}. ` +
        'Fetch, and set it with `git remote set-head origin --auto` if the clone has none.',
      { cause: error },
    );
  }
}

/** A proposal as its forge names it alone: `#12`, `!4`. */
const numbered = (place: ProposalPlace): string => `${place.words.sigil}${String(place.number)}`;

function placeOf(place: UnmergedPlace): string {
  if (place.kind === 'worktree') return `worktree ${place.path}${place.branch === undefined ? '' : ` (${place.branch})`}`;
  return `${place.words.noun} ${numbered(place)} (${place.branch})`;
}

const spans = (ranges: readonly { readonly start: number; readonly end: number }[]): string =>
  ranges.map(span).join(', ');

function shared(one: Sharing): readonly string[] {
  // Two places of one change: the pull request is the second, so a worktree leads.
  const places = [...one.places].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'worktree' ? -1 : 1));
  return [
    places.map(placeOf).join(', '),
    ...[...one.lines].map(([file, ranges]) => `  same lines: ${file} ${spans(ranges)}`),
    ...(one.files.length === 0 ? [] : [`  same file: ${one.files.join(', ')}`]),
  ];
}

/** A sentence for each place not read, or read in part, where what is said of it is what it would `verb`. */
function missedOf(read: Pick<UnmergedChanges, 'otherBase' | 'filesCut' | 'unread'>, proposals: Proposals | undefined, verb: 'share' | 'change'): readonly string[] {
  return [
    ...read.otherBase.map(({ place, base }) => `${numbered(place)}: \`${place.words.cli}\` lists its files against \`${base}\`, not the mainline, so what it ${verb}s may differ from this.`),
    ...read.filesCut.map((place) => `${numbered(place)}: \`${place.words.cli}\` ${place.words.cut}, so it may ${verb} more than this says.`),
    ...(proposals?.kind === 'unread' ? [`Open ${proposals.forge.noun}s were not read: ${proposals.why}.`] : []),
    ...(proposals?.kind === 'none' ? [`No open proposals to read: ${proposals.why}.`] : []),
    ...(proposals?.kind === 'unasked' ? [`Open proposals were not read: ${proposals.why}.`] : []),
    ...(proposals?.kind === 'unowned' ? [`Open proposals on ${proposals.host} are not read: no CLI here reads that host (${proposals.why.join('; ')}).`] : []),
    ...(proposals?.kind === 'read' && proposals.capped ? [`Only the first ${String(proposals.forge.limit)} open ${proposals.forge.noun}s were read; more may be open.`] : []),
    ...read.unread.map((path) => `Worktree ${path} could not be read.`),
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
  const proposals = read.proposals;
  const why = (reason: FilesOnly, place: ProposalPlace): string =>
    reason === 'head-not-held' ? 'its head is not in this clone' : reason === 'lines-unread' ? 'git could not read its lines' : `\`${place.words.cli}\` gave no head for it`;
  const filesOnly = read.sharing.flatMap(({ filesOnly: reason, places }) => reason === undefined ? [] : places.flatMap((place) =>
    place.kind === 'pull-request' ? [`${numbered(place)}: ${why(reason, place)}, so only its files were compared.`] : []));
  return [
    read.asked === 'named'
      ? `Planned: ${plural(read.files, 'file')} named, compared at ${read.base.slice(0, 12)}, this checkout's merge base with ${read.mainline}.`
      : `This change: ${plural(read.files, 'file')} changed since ${read.base.slice(0, 12)}, its merge base with ${read.mainline}.`,
    'Lines are numbered as that commit holds them. Sharing a file or a line is where two changes meet, not a conflict.',
    '',
    ...(read.sharing.length === 0 ? [`No other unmerged change touches ${read.asked === 'named' ? 'the files named' : 'what this one does'}.`] : read.sharing.flatMap((one) => [...shared(one), ''])),
    ...(read.apart === 0 ? [] : [`${plural(read.apart, 'other change shares', 'other changes share')} nothing with ${read.asked === 'named' ? 'the files named' : 'this one'}.`]),
    ...filesOnly,
    ...missedOf(read, proposals, 'share'),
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
    return formatConcurrent(concurrentOf(root, selectedMainline('docs_concurrent', invocation), plannedIn(input)), spellingOf(invocation));
  },
};

/** The places named in `input`, as {@link concurrentOf} takes them: what the CLI and the help binary hand in. */
export const plannedIn = (input: Readonly<Record<string, unknown>> | undefined): readonly PlannedPlace[] => plannedOf(filesOf(input ?? {}));
