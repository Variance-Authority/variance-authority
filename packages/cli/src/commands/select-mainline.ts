// compass: variance-authority.reach
/**
 * What git, the graph and the record say of a checkout whose mainline is past
 * the record: what it changed, and which tests load that.
 * [`mainline-left.ts`](./mainline-left.ts) decides from it which tests are the
 * mainline's.
 */

import type { Relations } from '@variance-authority/core/relate';
import { isTestPath } from '@variance-authority/sense/checkout';
import { changeOfFiles } from '@variance-authority/sense/change';
import type { SelectionCause } from '@variance-authority/sense/narrowing';
import type { Snapshot } from '@variance-authority/sense/record-location';
import { reachOfChange, selectedBlind } from './change-reach.js';
import { recordAgainst } from './resources.js';
import { restsOf } from './select-before.js';
import { mainlineFork } from './select-local.js';
import { changedBetween, gitIn } from './since.js';

/** A checkout whose mainline is past the record. */
export interface PastRecord {
  /** The commit the record was made at. */
  readonly recorded: string;
  /** The checkout's merge base with the mainline. */
  readonly base: string;
  /** The files the checkout changed from `base` to the working tree, untracked ones included. */
  readonly own: readonly string[];
  /** Those of `own` that are still there and that no install is read from. */
  readonly there: readonly string[];
  /** The files it added that are named or placed as tests, so no record holds them. */
  readonly added: readonly string[];
}

/** What the checkout changed that a test may read, and the tests that may load it. */
export interface OwnChange {
  readonly own: readonly string[];
  /** The tests an import or a recording leads from to `own`. */
  readonly loads: ReadonlySet<string>;
  /** The tests selected by way of a load the graph could not read. */
  readonly blind: ReadonlySet<string>;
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
 * mainline's own job would leave, so a `ci` checkout with no commit of its own
 * changed nothing either: a file written there is a step's, not a branch's.
 */
export async function pastRecord(here: string, recorded: string, snapshot: Extract<Snapshot, { tree: string }>, ci: boolean): Promise<PastRecord | undefined> {
  const [base, { readByInstall }] = await Promise.all([mainlineFork(here), import('@variance-authority/sense/mainline')]);
  if (base === undefined || base === recorded) return undefined;
  const git = gitIn(here, snapshot.env);
  try {
    // Exits 1, and so throws, when the record is not in the merge base's history.
    git('merge-base', '--is-ancestor', recorded, base);
    if (ci && git('rev-parse', 'HEAD').trim() === base) return undefined;
    const own = changedBetween(git, base, snapshot.tree);
    if (own.length === 0) return undefined;
    // A deleted file, a rename's old name included, is in no graph of the tree, so an import it breaks names nobody.
    return {
      recorded,
      base,
      own,
      there: changedBetween(git, base, snapshot.tree, '--diff-filter=d').filter((file) => !readByInstall(file)),
      added: changedBetween(git, recorded, base, '--diff-filter=A').filter(isTestPath),
    };
  } catch {
    return undefined;
  }
}

/**
 * The files the checkout changed that a test may read: all but those of
 * `data` the record holds nothing about, as a module or a precondition, that the
 * graph has no place for and that no suite rests on. A suite's `ignore` and `unmeasured`
 * are not asked: they say what a change selects, not what a test reads.
 */
export async function readable({ here, root, at, relations }: Omit<Asked, 'suite'>, own: readonly string[], data: readonly string[]): Promise<readonly string[]> {
  if (data.length === 0) return own;
  const answer = await recordAgainst(here, changeOfFiles(data), { relations, at, checkout: root, undone: false });
  const rests = new Set((await restsOf(here, undefined, data)).rests);
  const quiet = new Set((answer?.narrowing.unread ?? []).filter((file) => !rests.has(file)));
  return own.filter((file) => !quiet.has(file));
}

/**
 * The tests that load a file of `own`, the checkout's change a test may read:
 * asked of the graph and the record together, so every file whose imports lead
 * to the change, and every test the record saw enter or declare one of those.
 * `undefined` when the graph cannot place the change, or a suite rests on it.
 */
async function loadingOwn({ here, root, suite, at, relations }: Asked, own: readonly string[], data: readonly string[]): Promise<ReadonlySet<string> | undefined> {
  if (own.length === 0) return new Set();
  const { readByInstall } = await import('@variance-authority/sense/mainline');
  if (own.some(readByInstall)) return undefined;
  const { files, missing } = reachOfChange(relations, own);
  // `data` the graph has no place for keeps no other test: the record names who reads it.
  if (missing.some((file) => !data.includes(file)) || (await restsOf(here, suite, own)).rests.length > 0) return undefined;
  // A test's own file is one of its preconditions, so this finds a test by its imports too.
  const answer = await recordAgainst(here, changeOfFiles([...new Set([...own, ...files])]), { relations, at, checkout: root, undone: false });
  return answer === undefined ? undefined : new Set(answer.narrowing.entered);
}

/**
 * What the checkout changed since `past.base`, against the tests selected for
 * `because`. `data` are the files of it that may go unread, and `reads` its
 * {@link readable} files where they were already asked for. `undefined` when
 * the graph or the record cannot say, which keeps every test.
 */
export async function ownChange(
  asked: Asked,
  past: PastRecord,
  data: readonly string[],
  because: readonly SelectionCause[],
  reads?: readonly string[],
): Promise<OwnChange | undefined> {
  const own = reads ?? await readable(asked, past.own, data);
  const loads = await loadingOwn(asked, own, data);
  return loads === undefined ? undefined : { own, loads, blind: selectedBlind(asked.relations, because) };
}
