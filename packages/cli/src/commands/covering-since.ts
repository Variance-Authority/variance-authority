// compass: variance-authority.reach
/**
 * `variance covering --since`: the lines a diff changed, in the record's
 * coordinates, and each changed region stated over every case that reached it.
 */

import { changedLines, changeInRecord, hunksByFile, type ChangeRead, type CoveringRegion, type LineRange } from '@variance-authority/sense/test-selection';
import { OperatorError } from '../exit.js';
import { requireCommit, unreadDiff } from './base-diff.js';
import { regionState } from './covering-frame.js';
import { diffPoint, diffSince, topLevel } from './since.js';
import type { ChangingCommit } from '@variance-authority/sense/test-selection';
import type { Covering, StatedChange, StatedRegion } from './covering.js';

/** A changed region as `--where` lists it, stated, with the cases that stopped, over every case that reached it. */
export function stated(listed: CoveringRegion, reached: CoveringRegion): StatedRegion {
  const { stopped: _, ...region } = listed;
  const state = regionState(reached);
  return {
    ...region,
    ...(reached.stopped === undefined ? {} : { stopped: reached.stopped }),
    ...(state === undefined ? {} : { state }),
  };
}

/** What a change changed, read once for every suite asked: the commit it parted from `since` at, and its diff from there, with no lines when it changed nothing. */
export interface ListedChange extends ChangeRead {
  readonly base: string;
  /** The change in the numbers of each record commit asked: suites that stand on one commit read its diff once. */
  readonly inRecords: Map<string, Promise<ReadonlyMap<string, readonly LineRange[]>>>;
}

const readChange = (diff: string): ChangeRead => ({ lines: changedLines(diff), hunks: hunksByFile(diff) });

/**
 * The change since `since`'s merge base. A ref that does not read is one
 * refusal, before any record is read: every suite would give it the same way.
 */
export async function listedChange(since: string, root: string): Promise<ListedChange> {
  const base = (await diffPoint(since, [], root))?.base;
  const diff = base === undefined ? undefined : await diffSince(since, [], base, { cwd: root, unified: 0 });
  if (base === undefined || diff === undefined) {
    throw new OperatorError(
      `\`--since ${since}\` could not be read as a diff. Check the ref exists and that this is a git checkout ` +
        '(a shallow CI clone needs every commit: `fetch-depth: 0` with `filter: tree:0`); ' +
        'an empty answer here would read as `your change touches nothing`.',
      { kind: 'undiffed' },
    );
  }
  return { base, ...readChange(diff), inRecords: new Map() };
}

/**
 * Every line the change changed, named from `--root` as the diff names them,
 * which is the index's coordinates. The listed change is the scope and the
 * commit the record was written at only says how to read it, since a hunk read
 * at another end lands on another region: every file listed stays, however much
 * of it that record already holds.
 */
export async function changeSince(listed: ListedChange, since: string, root: string, at: string | undefined): Promise<ReadonlyMap<string, readonly LineRange[]>> {
  return at === undefined || at === listed.base ? listed.lines : inRecordAt(listed, at, since, root);
}

/** The listed change in the numbers of `at`, read the first time that commit is asked. */
function inRecordAt(listed: ListedChange, at: string, since: string, root: string): Promise<ReadonlyMap<string, readonly LineRange[]>> {
  const read = listed.inRecords.get(at) ?? readFrom(at, since, root).then((diff) => changeInRecord(diff, listed));
  listed.inRecords.set(at, read);
  return read;
}

/** The diff from `at`. The listed change read, so what git could not read is from the record's commit. */
async function readFrom(at: string, since: string, root: string): Promise<string> {
  const diff = await diffSince(since, [], at, { cwd: root, unified: 0 });
  if (diff !== undefined) return diff;
  await requireCommit(at, (await topLevel(root)) ?? root, 'The record');
  throw new OperatorError(unreadDiff('The record', at), { kind: 'undiffed' });
}

/** The refusal of a change with no region in it: each suite's reason, when a question reads them all. */
export function nothingChanged(since: string): OperatorError {
  return new OperatorError(`nothing has changed since \`${since}\`, so there is no region to ask about.`);
}

/**
 * A change read from chosen cases' side: the changed files they stood on, and
 * in each only the regions they stood on, then a count of the rest. A region
 * they stood on is one a case called into, was carried into while its module
 * evaluated, or ran in another text, whose case is not known and so is not
 * cleared; a changed test file that declares them is one they stood on.
 */
export function stoodOn(changed: readonly StatedChange[]): Pick<Covering, 'changed' | 'unreached'> {
  const kept = changed
    .map((file) => ({ ...file, regions: file.regions.filter(reached) }))
    .filter((file) => file.regions.length > 0 || file.cases.length > 0);
  const listed = new Set(kept.map((file) => file.file));
  const left = changed.filter((file) => !listed.has(file.file));
  return { changed: kept, unreached: { files: left.length, unrecorded: left.filter((file) => !file.recorded).length } };
}

/**
 * A case called in, was carried in, or ran it in a text an edit wrote over. Not
 * `reachOf`'s `loaded`: under the cut a region's load flag is any case's, and
 * empty passengers say none of the chosen ones loaded it. Absent passengers are
 * loaders nobody could name, which may be the chosen cases: not known, so not cleared.
 */
function reached(region: StatedRegion): boolean {
  return region.tests.length > 0
    || region.passengers === undefined
    || region.passengers.length > 0
    || (region.overwritten?.length ?? 0) > 0;
}

/** The first-parent line since the change's base, read once per invocation however many suites ask. */
const lines = new WeakMap<ListedChange, Promise<readonly { readonly commit: string; readonly subject: string; readonly files: readonly string[] }[]>>();

/**
 * Each listed file with the commits on `HEAD`'s first-parent line since the
 * change's base that changed it, newest first: git owns the history, so it is
 * read from git, once, and only when a file is listed.
 */
export async function withCommits(listed: ListedChange, root: string, changed: readonly StatedChange[]): Promise<readonly StatedChange[]> {
  if (changed.length === 0) return changed;
  const line = lines.get(listed) ?? import('@variance-authority/sense').then(({ firstParentChangesBetween }) => firstParentChangesBetween(root, listed.base, 'HEAD'));
  lines.set(listed, line);
  const commits = await line;
  return changed.map((file) => ({
    ...file,
    commits: commits.filter((commit) => commit.files.includes(file.file)).map(({ commit, subject }): ChangingCommit => ({ commit, subject })),
  }));
}
