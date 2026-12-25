// compass: variance-authority.reach
/**
 * The tests a checkout leaves to its mainline: those only the mainline's
 * commits past the record selected.
 *
 * A record behind the checkout's merge base M charges every test the
 * mainline's commits since it reach (ADR-0062). One that nothing the checkout
 * changed since M can reach runs here as it runs at M, so its result is the
 * mainline's and the push to it is what reports it.
 *
 * A charged test stays when any of these holds:
 *
 * - it was selected for no reason the record names;
 * - a file it is, entered when it was recorded or declares is one the checkout
 *   changed, or imports one by the graph of the working tree, however many
 *   files away;
 * - a file that selected it has a load the graph could not read, a component of
 *   a format no reader here opens included;
 * - the mainline added or changed a file with such a load, the test leads to it
 *   in the same way, and had not entered it when it was recorded;
 * - the mainline moved a precondition it declares, since a configuration may
 *   name a setup file no graph follows.
 *
 * Nothing is left at all when the checkout changed a code or component file the
 * graph has no place for, deleted a file, or changed one the install is read from or the
 * suite rests on. Any other file the graph has no place for, such as Markdown or a
 * baseline, reaches only the tests whose record names it, as it does at M.
 *
 * Not guarded: the mainline sends a test to a computed load in a file it left
 * alone, or in a part the test had not run of a file it had entered, and the load
 * lands on a file this checkout changed. Holding every test that leads to such a
 * file would leave next to nothing to the mainline, whose push runs that test.
 */

import { extname } from 'node:path';
import { EDGE_KINDS, RUNTIME_EDGES, affectedBy, idOf, type Relations } from '@variance-authority/core/relate';
import { isTestPath } from '@variance-authority/sense/checkout';
import { changeOfFiles } from '@variance-authority/sense/change';
import type { ExecutionNarrowing, SelectionCause, SelectionReason } from '@variance-authority/sense/narrowing';
import type { Snapshot } from '@variance-authority/sense/record-location';
import { recordAgainst } from './resources.js';
import { restsOf } from './select-before.js';
import { mainlineFork } from './select-local.js';
import { changedBetween } from './select-tested.js';
import { gitIn } from './since.js';

/** A checkout whose mainline is past the record. */
export interface PastRecord {
  /** The commit the record was made at. */
  readonly recorded: string;
  /** The checkout's merge base with the mainline. */
  readonly base: string;
  /** The files the checkout changed from `base` to the working tree, untracked ones included. */
  readonly own: readonly string[];
  /** Those of `own` that are still there, no code and nothing the install is read from: the only ones that may be read by no test. */
  readonly data: readonly string[];
  /** The files the mainline added or changed past the record, as they are now. */
  readonly landed: readonly string[];
  /** The files it added that are named or placed as tests, so no record holds them. */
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

/** What the questions below are asked of: the checkout, its suite's record and the graph of its working tree. */
export interface Asked {
  readonly here: string;
  readonly root: string;
  readonly suite: string | undefined;
  /** The record. */
  readonly at: string;
  readonly relations: Relations;
}

/**
 * What the checkout at `here` changed from its merge base to `snapshot`, when
 * `recorded` is behind that merge base; `undefined` when it is not, when the
 * checkout changed nothing, and when git cannot say. A checkout that changed
 * nothing is the mainline's own job, and nobody else runs what it would leave.
 */
export async function pastRecord(here: string, recorded: string, snapshot: Extract<Snapshot, { tree: string }>): Promise<PastRecord | undefined> {
  const [base, { readByInstall }, { CODE_EXTENSIONS, UNREAD_CODE_EXTENSIONS }] = await Promise.all([
    mainlineFork(here), import('@variance-authority/sense/mainline'), import('@variance-authority/sense/names'),
  ]);
  if (base === undefined || base === recorded) return undefined;
  const git = gitIn(here, snapshot.env);
  try {
    // Exits 1, and so throws, when the record is not in the merge base's history.
    git('merge-base', '--is-ancestor', recorded, base);
    const own = changedBetween(git, base, snapshot.tree);
    if (own.length === 0) return undefined;
    // A deleted file, a rename's old name included, is in no graph of the tree, so an import it breaks names nobody.
    const code = new Set([...CODE_EXTENSIONS, ...UNREAD_CODE_EXTENSIONS]);
    const data = own.filter((file) => !readByInstall(file) && !code.has(extname(file)));
    const deleted = data.length === 0 ? new Set<string>() : new Set(changedBetween(git, base, snapshot.tree, '--diff-filter=D'));
    return {
      recorded,
      base,
      own,
      data: data.filter((file) => !deleted.has(file)),
      landed: changedBetween(git, recorded, base, '--diff-filter=d'),
      added: changedBetween(git, recorded, base, '--diff-filter=A').filter(isTestPath),
    };
  } catch {
    return undefined;
  }
}

/**
 * The files the checkout changed that a test may read: all but the data the
 * record holds nothing about, as a module or a precondition, that the graph has
 * no place for and that no suite rests on. A suite's `ignore` and `unmeasured`
 * are not asked: they say what a change selects, not what a test reads.
 */
export async function readable({ here, root, at, relations }: Omit<Asked, 'suite'>, { own, data }: PastRecord): Promise<readonly string[]> {
  if (data.length === 0) return own;
  const answer = await recordAgainst(here, changeOfFiles(data), { relations, at, checkout: root, undone: false });
  const rests = new Set((await restsOf(here, undefined, data)).rests);
  const quiet = new Set((answer?.narrowing.unread ?? []).filter((file) => !rests.has(file)));
  return own.filter((file) => !quiet.has(file));
}

/**
 * Whether a test charged for `via` stays in this checkout, whose change a test
 * may read is `own`; `undefined` when every test does.
 *
 * What a test loads is asked of the graph and the record together: every file
 * whose imports lead to the change, and every test the record saw enter or
 * declare one of those. A load the graph could not read may lead to the change
 * too. It keeps a test selected by the file that holds it, and one
 * {@link sentToUnread} names. A `/// <depends>` answers for the loads of a file
 * the mainline left alone, and not for one it moved.
 */
export async function reachedByOwn({ here, root, suite, at, relations }: Asked, own: readonly string[], { data, landed }: PastRecord): Promise<((cause: SelectionCause) => boolean) | undefined> {
  const [{ readByInstall }, { UNREAD_CODE_EXTENSIONS }] = await Promise.all([
    import('@variance-authority/sense/mainline'), import('@variance-authority/sense/names'),
  ]);
  if (own.some(readByInstall)) return undefined;
  const { files, missing } = affectedBy(relations, own, { through: RUNTIME_EDGES });
  // Data the graph has no place for keeps no other test: the record names who reads it.
  if (missing.some((file) => !data.includes(file)) || (await restsOf(here, suite, own)).rests.length > 0) return undefined;
  // A test's own file is one of its preconditions, so this finds a test by its imports too.
  const answer = await recordAgainst(here, changeOfFiles([...new Set([...own, ...files])]), { relations, at, checkout: root, undone: false });
  if (answer === undefined) return undefined;
  const loads = new Set(answer.narrowing.entered);
  const loadsUnread = (file: string) => {
    const id = idOf(relations, 'file', file);
    return id !== undefined && (relations.unknown[id] === 1 || UNREAD_CODE_EXTENSIONS.includes(extname(file)));
  };
  const moved = new Set(landed);
  const sent = await sentToUnread({ here, root, at, relations }, landed.filter(loadsUnread));
  const mayLoad = (file: string) => loadsUnread(file) && (moved.has(file) || !declares(relations, file));
  const leading = new Map<string, ReadonlySet<string>>();
  const leadingTo = (file: string) => {
    const known = leading.get(file) ?? new Set(affectedBy(relations, [file], { through: RUNTIME_EDGES }).files);
    leading.set(file, known);
    return known;
  };
  const throughLoad = (reason: SelectionReason): boolean => {
    switch (reason.kind) {
      case 'precondition': return mayLoad(reason.name);
      case 'region': return mayLoad(reason.file);
      case 'importer': return reason.trail.some(mayLoad);
      // Named with the file whose value it reads, and not with the modules that pass the value on.
      case 'reader': return [...leadingTo(reason.file)].some((file) => mayLoad(file) && leadingTo(file).has(reason.reader));
    }
  };
  // A setup file or a configuration that moved may name another file by string.
  return ({ test, via }) => via.length === 0 || loads.has(test) || sent.has(test) || via.some((reason) =>
    (reason.kind === 'precondition' && reason.name !== test) || throughLoad(reason));
}

/** Whether a `/// <depends>` in `file` names something it loads. */
function declares(relations: Relations, file: string): boolean {
  const id = idOf(relations, 'file', file);
  const { kind, offset } = relations.depends;
  return id !== undefined && kind.subarray(offset[id], offset[id + 1]).includes(EDGE_KINDS.indexOf('depends'));
}

/**
 * The tests that lead to one of `unread`, files the mainline moved with a load
 * the graph could not read, and had not entered it when they were recorded. The
 * mainline is what sends such a test there, so no record says where the load
 * goes. One that had entered the file is selected by it when the part it ran moved.
 */
async function sentToUnread({ here, root, at, relations }: Omit<Asked, 'suite'>, unread: readonly string[]): Promise<ReadonlySet<string>> {
  if (unread.length === 0) return new Set();
  // Walked one at a time, since a test may have entered one and be sent to another.
  const leading = new Map(unread.map((file) => [file, new Set(affectedBy(relations, [file], { through: RUNTIME_EDGES }).files)]));
  const all = new Set([...leading.values()].flatMap((files) => [...files]));
  const answer = await recordAgainst(here, changeOfFiles([...all]), { relations, at, checkout: root, undone: false });
  // A file changed whole selects every test that entered it by a region of it. The other reasons are the graph's.
  const entered = new Map<string, Set<string>>();
  for (const { test, via } of answer?.narrowing.because ?? []) {
    entered.set(test, new Set([...entered.get(test) ?? [test], ...via.flatMap((reason) => (reason.kind === 'region' ? [reason.file] : []))]));
  }
  return new Set((answer?.narrowing.entered ?? []).filter((test) => {
    const files = entered.get(test);
    return files === undefined || unread.some((file) => !files.has(file) && [...files].some((one) => leading.get(file)!.has(one)));
  }));
}

/**
 * The tests of `narrowing` the mainline's commits reach and `stays` does not
 * keep: `undefined` when there are none. A test the record never saw whole runs
 * whatever changed, so it is not left. With no `stays` the checkout changes only
 * files no recorded test is known to read, so every charged test is left, and with them the files
 * the mainline added as tests, which no record holds.
 */
export function leftToMainline(narrowing: ExecutionNarrowing, { recorded, base, added: files }: PastRecord, stays?: (cause: SelectionCause) => boolean): LeftToMainline | undefined {
  // With nothing recorded whole the suite runs whatever changed.
  if (narrowing.whole.length === 0) return undefined;
  const entered = new Set(narrowing.entered);
  // A test two stands or a whole reading answered for has more than one cause.
  const via = new Map<string, SelectionCause['via'][number][]>();
  for (const cause of stays === undefined ? [] : narrowing.because ?? []) via.set(cause.test, [...via.get(cause.test) ?? [], ...cause.via]);
  const tests = narrowing.whole.filter((test) => entered.has(test) && stays?.({ test, via: via.get(test) ?? [] }) !== true);
  // A run of this checkout's own may have recorded one since.
  const held = new Set([...narrowing.whole, ...narrowing.incomplete ?? []]);
  const added = stays === undefined ? files.filter((file) => !held.has(file)) : [];
  if (tests.length === 0 && added.length === 0) return undefined;
  const commits = `from ${recorded.slice(0, 12)} to ${base.slice(0, 12)}`;
  const [count, them] = tests.length === 1 ? ['1 test file is', 'it'] : [`${tests.length} test files are`, 'them'];
  const why = stays === undefined ? 'this checkout changes only files that no recorded test is known to read' : `nothing this checkout changed since reaches ${them}`;
  return {
    tests,
    added,
    says: [
      ...(tests.length === 0 ? [] : [`${count} left to the mainline, whose commits ${commits} selected ${them}: ${why}`]),
      ...(added.length === 0 ? [] : [`a test file the mainline added ${commits} is left to it too, where this suite collects one: ${why}`]),
    ],
  };
}

/** `narrowing` without the tests `left` names, and why they were selected. */
export function withoutLeft(narrowing: ExecutionNarrowing, left: LeftToMainline): ExecutionNarrowing {
  const gone = new Set(left.tests);
  return {
    ...narrowing,
    entered: narrowing.entered.filter((test) => !gone.has(test)),
    ...(narrowing.because === undefined ? {} : { because: narrowing.because.filter(({ test }) => !gone.has(test)) }),
  };
}
