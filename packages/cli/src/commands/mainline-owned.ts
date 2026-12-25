// compass: variance-authority.reach
/**
 * Which tests a checkout runs when its record is behind its merge base.
 *
 * The diff from the record holds two changes: the mainline's, up to the merge
 * base M, and the checkout's own, from M to the working tree. The mainline's
 * starts at the commit it shares with the record, which is older than the
 * record when the checkout made that itself. A test only the mainline's commits
 * reach is the mainline's to run, and it did or will, at M. So a checkout is
 * charged its own change, and runs a test the mainline's commits reach only
 * where its own change reaches that test too (ADR-0062).
 *
 * Neither side is read from the diff since the record alone: a file the checkout
 * answers for, or a part of one, may have its recorded text again, put back over
 * the mainline's.
 *
 * A file the mainline changed belongs to the checkout as well when the checkout
 * changed it, or when it reaches a file the checkout changed or one importing a
 * package it moved: the two changes meet there, and neither side ran them
 * together.
 *
 * A CI run of a mainline's own commit leaves nothing, whatever started it and
 * whatever it wrote into the checkout, because nobody else runs it.
 */

import { RUNTIME_EDGES, affectedBy, type Relations } from '@variance-authority/core/relate';
import { diffNames, isTestPath } from '@variance-authority/sense/checkout';
import { changeOfDiff, withWholeFiles, type Change } from '@variance-authority/sense/change';
import type { ExecutionNarrowing } from '@variance-authority/sense/narrowing';
import type { Snapshot } from '@variance-authority/sense/record-location';
import { onGitHub } from '../exit.js';
import { installDiffs } from './installed.js';
import { selectMainline, sharedWithMainline } from './mainline-selected.js';
import type { recordAgainst } from './resources.js';
import { restingOf } from './select-before.js';
import { beyondOf } from './select-beyond.js';
import type { Group } from './select-groups.js';
import { commitPoint, diffToTree, gitIn } from './since.js';

/** Both sides of a checkout whose merge base is past its record. */
export interface PastRecord {
  /** The commit the record's history shares with the mainline: the record's own, unless the checkout made the record. */
  readonly fork: string;
  /** The checkout's merge base with the mainline. */
  readonly base: string;
  /** The files the checkout changed from `base` to the working tree, untracked ones included. */
  readonly ours: readonly string[];
  /** The files that the mainline changed from `fork` to `base`. */
  readonly theirs: readonly string[];
  /** Those of `theirs` the mainline added as tests, so no record holds them. */
  readonly added: readonly string[];
  /** The files the record's commit and `base` hold differently. */
  readonly apart: readonly string[];
  /** The diff from `base` to the working tree. */
  readonly diff: string;
}

/** The checkout's own part of the change, charged in the record's coordinates. */
export interface OwnChange {
  readonly past: PastRecord;
  readonly change: Change;
  /** The test files the mainline added that the checkout's change does not reach. */
  readonly added: readonly string[];
}

/** The test files a selection leaves to the mainline, and the commits they are left between. */
export interface LeftToMainline {
  /** Those the suite's record holds whole, which are the ones counted. */
  readonly tests: readonly string[];
  /** Those the mainline added. They may be another suite's, as only its runner can say, so they are skipped and not counted. */
  readonly added: readonly string[];
  readonly says: readonly string[];
}

/**
 * The two sides of the checkout at `here`, or `undefined` where its merge base
 * is not past `recorded`, it changed nothing, it is a CI run of a mainline's own
 * commit, or git cannot say.
 */
export async function pastRecord(here: string, recorded: string, snapshot: Extract<Snapshot, { tree: string }>): Promise<PastRecord | undefined> {
  const chosen = await selectMainline(here);
  if ('unconfigured' in chosen) return undefined;
  const base = chosen.named?.base;
  if (base === undefined || base === recorded) return undefined;
  const git = gitIn(here, snapshot.env);
  const names = (from: string, to: string, ...how: string[]) => git(...diffNames(from, to, ...how)).split('\0').filter(Boolean);
  try {
    // The commit both histories hold is `base` when the record is at or past it.
    const fork = await sharedWithMainline(here, recorded, base);
    if (fork === base) return undefined;
    if (onGitHub() && git('rev-parse', 'HEAD').trim() === base) return undefined;
    const ours = names(base, snapshot.tree);
    if (ours.length === 0) return undefined;
    const theirs = names(fork, base);
    const added = names(fork, base, '--diff-filter=A').filter(isTestPath);
    const diff = await diffToTree(base, snapshot.tree, { cwd: here, env: snapshot.env });
    return diff === undefined ? undefined : { fork, base, ours, theirs, added, apart: names(recorded, base), diff };
  } catch {
    return undefined;
  }
}

/**
 * The checkout's own part of `groups`, whose diff from the record is `diff`.
 * `undefined` where none of it is the mainline's alone, and where the
 * checkout's own change runs the whole suite: it moved an install that cannot
 * be compared, or what the suite rests on before reach.
 */
export async function ownChange(
  here: string,
  suite: string | undefined,
  ignore: readonly string[] | undefined,
  relations: Relations,
  past: PastRecord,
  { diff, groups }: { readonly diff: string; readonly groups: readonly Group[] },
): Promise<OwnChange | undefined> {
  // Nothing says what a group git could not diff ran over.
  if (groups.some((group) => group.diff === undefined)) return undefined;
  // The mainline's install is its own to test, so the checkout's is compared from the merge base.
  const [install] = await installDiffs([{ point: await commitPoint(past.base, [], here), changed: past.ours }], here);
  if (install !== undefined && 'whole' in install) return undefined;
  const installed = beyondOf(relations, install).files;
  // A file importing a package the checkout moved is the checkout's change, so the two meet at whatever reaches it.
  const seeds = [...past.ours, ...installed];
  const met = new Set([...seeds, ...affectedBy(relations, seeds, { through: RUNTIME_EDGES }).files]);
  const theirs = new Set(past.theirs.filter((file) => !met.has(file)));
  if (theirs.size === 0) return undefined;
  const own = [...new Set([...past.ours, ...groups.flatMap((group) => [...group.changed, ...group.undone ?? []])])].filter((file) => !theirs.has(file));

  if ((await restingOf(here, suite, [...own, ...installed], ignore)).whole !== undefined) return undefined;

  const { standChange } = await import('@variance-authority/sense/stands');
  // The merge base is one more commit the tree is read from, beside the record's and each stand's.
  const stands = [
    standChange(diff, past.diff, past.apart),
    ...groups.flatMap(({ stand, diff: since, undone }) => (stand === undefined ? [] : [standChange(diff, since!, undone ?? stand.changed)])),
  ];
  const undone = groups.flatMap((group) => group.undone ?? []);
  return {
    past,
    change: withWholeFiles(changeOfSides(changeOfDiff(diff), stands, own), [...undone.filter((file) => !theirs.has(file)), ...installed]),
    added: past.added.filter((file) => theirs.has(file)),
  };
}

/**
 * What `record` or any of `stands`, each in the record's lines, moves of
 * `files`. A file none of them names is changed whole, and one that a stand
 * names with no hunks is read by its lines alone.
 */
function changeOfSides(record: Change, stands: readonly Change[], files: readonly string[]): Change {
  const lines = new Map(files.map((file) => {
    const named = [record, ...stands].flatMap((side) => (side.lines.has(file) ? [side.lines.get(file)!] : []));
    return [file, named.some((ranges) => ranges.length === 0) ? [] : named.flat().sort((a, b) => a.start - b.start || a.end - b.end)] as const;
  }));
  const hunks = [...record.hunks].filter(([file]) => lines.has(file) && stands.every((side) => !side.lines.has(file) || side.hunks.has(file)));
  return { lines, hunks: new Map(hunks) };
}

/**
 * The tests of `narrowing`, charged the whole diff, that `reached`, the ones
 * the checkout's own change enters, does not hold, and apart from them the
 * files the mainline added as tests: `undefined` when there are neither. A test
 * the record never saw whole runs whatever changed, so it is not left.
 */
export function leftToMainline(
  narrowing: ExecutionNarrowing,
  reached: readonly string[],
  { past: { fork, base }, added: files }: Pick<OwnChange, 'past' | 'added'>,
): LeftToMainline | undefined {
  // With nothing recorded whole the suite runs whatever changed.
  if (narrowing.whole.length === 0) return undefined;
  const entered = new Set(narrowing.entered);
  const ours = new Set(reached);
  const tests = narrowing.whole.filter((test) => entered.has(test) && !ours.has(test));
  // A run of this checkout's own may have recorded one since.
  const held = new Set([...narrowing.whole, ...narrowing.incomplete ?? []]);
  const added = files.filter((file) => !held.has(file));
  if (tests.length === 0 && added.length === 0) return undefined;
  const commits = `from ${fork.slice(0, 12)} to ${base.slice(0, 12)}`;
  const why = 'nothing this checkout changed since then reaches';
  const [count, them] = tests.length === 1 ? ['1 test file is', 'it'] : [`${tests.length} test files are`, 'them'];
  return {
    tests,
    added,
    says: [
      ...(tests.length === 0 ? [] : [`${count} left to the mainline, whose commits ${commits} selected ${them}: ${why} ${them}`]),
      ...(added.length === 0 ? [] : [`a test file the mainline added ${commits} is left to it too, where this suite collects one: ${why} it`]),
    ],
  };
}

/** What a change was read to enter, as `recordAgainst` answers it. */
type Charged = NonNullable<Awaited<ReturnType<typeof recordAgainst>>>;

/**
 * `charged` without the tests `left` names. A test both changes enter is
 * explained and placed by `mine`, the checkout's own, since that is why it runs.
 * One only `mine` enters ran over the text it reads now, so it has no row.
 */
export function withoutLeft(charged: Charged, mine: Charged, left: LeftToMainline): Charged {
  const gone = new Set(left.tests);
  const entered = new Set(charged.narrowing.entered);
  const ours = new Set(mine.narrowing.entered.filter((test) => entered.has(test)));
  const merged = <Row extends { readonly test: string }>(all: readonly Row[] | undefined, own: readonly Row[] | undefined) =>
    [...(own ?? []).filter(({ test }) => ours.has(test)), ...(all ?? []).filter(({ test }) => !ours.has(test) && !gone.has(test))];
  return {
    narrowing: {
      ...charged.narrowing,
      entered: charged.narrowing.entered.filter((test) => !gone.has(test)),
      because: merged(charged.narrowing.because, mine.narrowing.because),
    },
    ...(charged.distances === undefined ? {} : { distances: merged(charged.distances, mine.distances) }),
  };
}
