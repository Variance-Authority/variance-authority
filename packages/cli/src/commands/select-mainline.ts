// compass: variance-authority.reach
/**
 * The tests a checkout leaves to its mainline: those only the mainline's
 * commits past the record selected (ADR-0062, which holds the rule and what it
 * does not guard).
 *
 * A test nothing the checkout changed can reach runs here as it runs at the
 * merge base, so its result is the mainline's and the push there reports it.
 * One stays when the checkout's change, or a load no graph could read, may
 * reach it, and nothing is left when the graph cannot place the change.
 */

import { extname } from 'node:path';
import { isCI } from 'ci-info';
import { EDGE_KINDS, RUNTIME_EDGES, affectedBy, idOf, type NodeId, type Relations } from '@variance-authority/core/relate';
import { isTestPath } from '@variance-authority/sense/checkout';
import { changeOfFiles } from '@variance-authority/sense/change';
import type { ExecutionNarrowing, SelectionCause, SelectionReason } from '@variance-authority/sense/narrowing';
import type { Snapshot } from '@variance-authority/sense/record-location';
import { recordAgainst } from './resources.js';
import { restsOf } from './select-before.js';
import { mainlineFork } from './select-local.js';
import { changedBetween } from './select-tested.js';
import { gitIn } from './since.js';

const MARKDOWN: readonly string[] = ['.md', '.markdown'];

/**
 * The formats that load no other file, so one no graph holds and no test read
 * is read by none. Any other format outside the graph may import what a test
 * reaches, and keeps every test: a format missing here costs a run, not a miss.
 */
const DATA: ReadonlySet<string> = new Set([...MARKDOWN, '.txt', '.csv', '.json', '.jsonc', '.json5', '.yml', '.yaml', '.toml', '.snap']);

/** The extension of `file`, which a file system or a tool may spell in capitals. */
const formatOf = (file: string): string => extname(file).toLowerCase();

/** A checkout whose mainline is past the record. */
export interface PastRecord {
  /** The commit the record was made at. */
  readonly recorded: string;
  /** The checkout's merge base with the mainline. */
  readonly base: string;
  /** The files the checkout changed from `base` to the working tree, untracked ones included. */
  readonly own: readonly string[];
  /** Those of `own` that are still there, in a format that loads nothing, and nothing the install is read from: the only ones that may be read by no test. */
  readonly data: readonly string[];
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
 * checkout changed nothing, and when git cannot say. Nobody else runs what the
 * mainline's own job would leave, so a CI checkout with no commit of its own
 * changed nothing either: a file written there is a step's, not a branch's.
 */
export async function pastRecord(here: string, recorded: string, snapshot: Extract<Snapshot, { tree: string }>): Promise<PastRecord | undefined> {
  const [base, { readByInstall }] = await Promise.all([mainlineFork(here), import('@variance-authority/sense/mainline')]);
  if (base === undefined || base === recorded) return undefined;
  const git = gitIn(here, snapshot.env);
  try {
    // Exits 1, and so throws, when the record is not in the merge base's history.
    git('merge-base', '--is-ancestor', recorded, base);
    if (isCI && git('rev-parse', 'HEAD').trim() === base) return undefined;
    const own = changedBetween(git, base, snapshot.tree);
    if (own.length === 0) return undefined;
    // A deleted file, a rename's old name included, is in no graph of the tree, so an import it breaks names nobody.
    const data = own.filter((file) => !readByInstall(file) && DATA.has(formatOf(file)));
    const deleted = data.length === 0 ? new Set<string>() : new Set(changedBetween(git, base, snapshot.tree, '--diff-filter=D'));
    return {
      recorded,
      base,
      own,
      data: data.filter((file) => !deleted.has(file)),
      added: changedBetween(git, recorded, base, '--diff-filter=A').filter(isTestPath),
    };
  } catch {
    return undefined;
  }
}

/** Whether all the checkout changed is Markdown that is still there. */
export function onlyMarkdown({ own, data }: PastRecord): boolean {
  return data.length === own.length && data.every((file) => MARKDOWN.includes(formatOf(file)));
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
 * may read is `own`; `undefined` when every test does. A change of Markdown alone
 * that no test reads keeps none.
 *
 * What a test loads is asked of the graph and the record together: every file
 * whose imports lead to the change, and every test the record saw enter or
 * declare one of those. A load the graph could not read may lead to the change
 * too, so it keeps a test selected by the file that holds it. A mock cuts no
 * import here: a runner loads the module to learn the shape of a mock given none.
 */
export async function reachedByOwn({ here, root, suite, at, relations }: Asked, own: readonly string[], past: PastRecord): Promise<((cause: SelectionCause) => boolean) | undefined> {
  if (own.length === 0 && onlyMarkdown(past)) return () => false;
  const { readByInstall } = await import('@variance-authority/sense/mainline');
  if (own.some(readByInstall)) return undefined;
  const { files, missing } = affectedBy(relations, own, { through: RUNTIME_EDGES, shadows: new Map() });
  // Data the graph has no place for keeps no other test: the record names who reads it.
  if (missing.some((file) => !past.data.includes(file)) || (await restsOf(here, suite, own)).rests.length > 0) return undefined;
  // A test's own file is one of its preconditions, so this finds a test by its imports too.
  const answer = await recordAgainst(here, changeOfFiles([...new Set([...own, ...files])]), { relations, at, checkout: root, undone: false });
  if (answer === undefined) return undefined;
  const loads = new Set(answer.narrowing.entered);
  // A setup file or a configuration that moved may name another file by string.
  return ({ test, via }) => via.length === 0 || loads.has(test) || via.some((reason) =>
    (reason.kind === 'precondition' && reason.name !== test) || mayLoadElsewhere(relations, reason));
}

/** The files `reason` selects a test by. */
function namedBy(reason: SelectionReason): readonly string[] {
  switch (reason.kind) {
    case 'precondition': return [reason.name];
    case 'region': return [reason.file];
    case 'importer': return reason.trail;
    case 'reader': return [reason.file, reason.reader];
  }
}

/**
 * Whether what moved may have pointed a load the graph could not read at
 * another file. A module whose only link to what moved is a `/// <depends>` is
 * as the record saw it, so the record holds what it loads.
 */
function mayLoadElsewhere(relations: Relations, reason: SelectionReason): boolean {
  const files = namedBy(reason);
  return files.some((file, at) => {
    const id = idOf(relations, 'file', file);
    if (id === undefined || relations.unknown[id] !== 1) return false;
    return reason.kind !== 'importer' || at === 0 || !onlyDeclares(relations, id, files[at - 1]!);
  });
}

/** Whether every edge from `id` to `name` is a `/// <depends>`. */
function onlyDeclares({ depends, names }: Relations, id: NodeId, name: string): boolean {
  let declared = false;
  for (let edge = depends.offset[id]!; edge < depends.offset[id + 1]!; edge++) {
    if (names[depends.target[edge]!] !== name) continue;
    if (EDGE_KINDS[depends.kind[edge]!] !== 'depends') return false;
    declared = true;
  }
  return declared;
}

/**
 * The tests of `narrowing` the mainline's commits reach and `stays` does not
 * keep, with the files the mainline added as tests that it does not keep
 * either: `undefined` when there are none. No record holds an added file, so it
 * is asked about with no reason. A test the record never saw whole runs
 * whatever changed, so it is not left.
 */
export function leftToMainline(narrowing: ExecutionNarrowing, { recorded, base, added: files }: PastRecord, stays: (cause: SelectionCause) => boolean): LeftToMainline | undefined {
  // With nothing recorded whole the suite runs whatever changed.
  if (narrowing.whole.length === 0) return undefined;
  const entered = new Set(narrowing.entered);
  // A test two stands or a whole reading answered for has more than one cause.
  const via = new Map<string, SelectionCause['via'][number][]>();
  for (const cause of narrowing.because ?? []) via.set(cause.test, [...via.get(cause.test) ?? [], ...cause.via]);
  const tests = narrowing.whole.filter((test) => entered.has(test) && !stays({ test, via: via.get(test) ?? [] }));
  // A run of this checkout's own may have recorded one since.
  const held = new Set([...narrowing.whole, ...narrowing.incomplete ?? []]);
  const added = files.filter((file) => !held.has(file) && !stays({ test: file, via: [] }));
  if (tests.length === 0 && added.length === 0) return undefined;
  const commits = `from ${recorded.slice(0, 12)} to ${base.slice(0, 12)}`;
  const [count, them] = tests.length === 1 ? ['1 test file is', 'it'] : [`${tests.length} test files are`, 'them'];
  const why = 'nothing this checkout changed since reaches';
  return {
    tests,
    added,
    says: [
      ...(tests.length === 0 ? [] : [`${count} left to the mainline, whose commits ${commits} selected ${them}: ${why} ${them}`]),
      ...(added.length === 0 ? [] : [`a test file the mainline added ${commits} is left to it too, where this suite collects one: ${why} it`]),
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
