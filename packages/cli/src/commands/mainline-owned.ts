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
 * The cut is by lines, so by region, and never by file. In a file both sides
 * changed, the parts only the mainline wrote stay the mainline's. They become
 * the checkout's as well where the mainline's commits added an import that
 * reaches what the checkout changed, as neither side ran the two together.
 */

import { RUNTIME_EDGES, affectedBy, idOf, type Relations } from '@variance-authority/core/relate';
import { diffNames, isTestPath } from '@variance-authority/sense/checkout';
import { changeInRecord, changeOfDiff, changeReadOf, withWholeFiles, type Change } from '@variance-authority/sense/change';
import type { ExecutionNarrowing } from '@variance-authority/sense/narrowing';
import type { Snapshot } from '@variance-authority/sense/record-location';
import { lineOfReader } from '../share-lines.js';
import { installDiffs } from './installed.js';
import { selectMainline, sharedWithMainline } from './mainline-selected.js';
import { blobs } from './patch-blobs.js';
import type { recordAgainst } from './resources.js';
import { restingOf } from './select-before.js';
import { beyondOf } from './select-beyond.js';
import type { Group } from './select-groups.js';
import { commitPoint, diffToTree, gitIn } from './since.js';

/** Both sides of a checkout whose merge base is past its record. */
export interface PastRecord {
  /** The record's own commit. */
  readonly recorded: string;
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
 * is not past `recorded`, it changed nothing, it is the mainline itself, or git
 * cannot say.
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
    // At the merge base on no branch of its own, this checkout is the mainline, and nobody else runs that commit.
    if (git('rev-parse', 'HEAD').trim() === base && 'none' in await lineOfReader(chosen.share === undefined ? {} : { share: chosen.share }, snapshot.env, here)) return undefined;
    const ours = names(base, snapshot.tree);
    if (ours.length === 0) return undefined;
    const theirs = names(fork, base);
    const added = names(fork, base, '--diff-filter=A').filter(isTestPath);
    const diff = await diffToTree(base, snapshot.tree, { cwd: here, env: snapshot.env });
    return diff === undefined ? undefined : { recorded, fork, base, ours, theirs, added, apart: names(recorded, base), diff };
  } catch {
    return undefined;
  }
}

/**
 * The checkout's own part of `groups`, whose diff from the record is `diff`.
 * `undefined` where none of it is the mainline's alone, where it changed a file
 * the whole suite rests on, and for a job whose own install cannot be compared.
 */
export async function ownChange(
  here: string,
  suite: string | undefined,
  ignore: readonly string[] | undefined,
  relations: Relations,
  past: PastRecord,
  { diff, groups: all, job = false }: { readonly diff: string; readonly groups: readonly Group[]; readonly job?: boolean },
): Promise<OwnChange | undefined> {
  // A group git could not diff says nothing of what changed, and takes nothing from what the others say.
  const groups = all.filter((group) => group.diff !== undefined);
  // The mainline's install is its own to test, so the checkout's is compared from the merge base.
  const [install] = await installDiffs([{ point: await commitPoint(past.base, [], here), changed: past.ours }], here);
  if (job && install !== undefined && 'whole' in install) return undefined;
  const installed = beyondOf(relations, install).files;
  // A file importing a package the checkout moved is the checkout's change, so the two meet at whatever reaches it.
  const seeds = [...past.ours, ...installed];
  const met = new Set([...seeds, ...affectedBy(relations, seeds, { through: RUNTIME_EDGES }).files]);
  const joined = await joinedIn(here, relations, past, met);
  const kept = past.theirs.filter((file) => !joined.has(file));
  if (kept.length === 0) return undefined;
  const changed = new Set(past.ours);
  const theirs = new Set(kept.filter((file) => !changed.has(file)));
  const own = [...new Set([...past.ours, ...groups.flatMap((group) => [...group.changed, ...group.undone ?? []])])].filter((file) => !theirs.has(file));

  if ((await restingOf(here, suite, [...own, ...installed], ignore)).whole !== undefined) return undefined;

  const { standChange } = await import('@variance-authority/sense/stands');
  const written = await writtenByMainline(here, past, kept.filter((file) => changed.has(file)));
  if (written === undefined) return undefined;
  // The merge base is one more commit the tree is read from, beside the record's and each stand's: a part the checkout
  // put back over the mainline's has its recorded text again, so the diff since the record does not name it.
  const stands = [
    standChange(diff, past.diff, past.apart),
    ...groups.flatMap(({ stand, diff: since, undone }) => (stand === undefined ? [] : [withoutWritten(standChange(diff, since!, undone ?? stand.changed), written)])),
  ];
  const undone = groups.flatMap((group) => group.undone ?? []);
  return {
    past,
    change: withWholeFiles(changeOfSides(withoutWritten(changeOfDiff(diff), written), stands, own), [...undone.filter((file) => !theirs.has(file)), ...installed]),
    added: past.added.filter((file) => !met.has(file)),
  };
}

/**
 * Of the files both the mainline changed and `met` holds, those where it added
 * an import of another `met` file, those it created, since an import that
 * stood may now lead to one, and those whose imports cannot be read.
 */
async function joinedIn(here: string, relations: Relations, past: PastRecord, met: ReadonlySet<string>): Promise<ReadonlySet<string>> {
  const files = past.theirs.filter((file) => met.has(file));
  if (files.length === 0) return new Set();
  const { baseEdgesOf } = await import('@variance-authority/sense/mainline');
  const texts = await blobs(files.flatMap((file) => [`${past.fork}:${file}`, `${past.base}:${file}`]), here);
  const { added, created, unknown } = baseEdgesOf(here, relations, files.map((file) => {
    const [before, after] = [texts.get(`${past.fork}:${file}`), texts.get(`${past.base}:${file}`)];
    return { file, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) };
  }));
  const into = new Set([...met].map((file) => idOf(relations, 'file', file)));
  const joins = (file: string) => {
    const id = idOf(relations, 'file', file)!;
    return created.has(id) || [...added.get(id) ?? []].some((target) => into.has(target));
  };
  return new Set(files.filter((file) => unknown.has(file) || joins(file)));
}

/** The lines the mainline's commits changed in `files`, in the record's numbers; `undefined` when git cannot say. */
async function writtenByMainline(here: string, { recorded, fork, base }: PastRecord, files: readonly string[]): Promise<Change['lines'] | undefined> {
  if (files.length === 0) return new Map();
  const [theirs, since] = await Promise.all([fork, recorded].map((from) => diffToTree(from, base, { cwd: here })));
  if (theirs === undefined || since === undefined) return undefined;
  const written = changeInRecord(since, changeReadOf(theirs));
  // A file the record already holds as the merge base does, or one changed whole, has no lines to take away.
  return new Map(files.flatMap((file) => (written.get(file)?.length ? [[file, written.get(file)!] as const] : [])));
}

/** `side` without the ranges `written` covers whole: one that holds a line more is the checkout's as well. */
function withoutWritten(side: Change, written: Change['lines']): Change {
  const lines = [...side.lines].flatMap(([file, ranges]) => {
    const theirs = written.get(file);
    if (theirs === undefined) return [[file, ranges] as const];
    const left = ranges.filter(({ start, end }) => !theirs.some((one) => one.start <= start && end <= one.end));
    // A file named with no ranges is changed whole, so one whose every range is the mainline's is not named.
    return ranges.length > 0 && left.length === 0 ? [] : [[file, left] as const];
  });
  return { lines: new Map(lines), hunks: side.hunks };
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
