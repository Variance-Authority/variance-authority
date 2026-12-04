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
 * A change read from chosen cases' side: the changed files they stood on, each
 * with only the regions they stood on, then a count of the rest in two kinds.
 * A file is unreached when the record measured that they did not stand on any
 * of its change, and unknown when the record cannot say of some of it: it holds
 * no row of the file, a changed line lies outside every recorded region, or a
 * changed region ran while its module loaded and no graph names who loaded it.
 * A listed file counts its own such changes. A region the cases ran only in
 * the text an edit replaced is a suspect, listed as `overwritten`. A changed
 * test file that declares the cases is one they stood on.
 */
export function stoodOn(changed: readonly StatedChange[], lines: ReadonlyMap<string, readonly LineRange[]>): Pick<Covering, 'changed' | 'unreached'> {
  const kept: StatedChange[] = [];
  let files = 0;
  let unknown = 0;
  for (const file of changed) {
    const regions = file.regions.flatMap((region): StatedRegion[] => {
      if (entered(region)) return [{ ...region, stood: 'entered' }];
      return (region.overwritten?.length ?? 0) > 0 ? [{ ...region, stood: 'overwritten' }] : [];
    });
    const unsaid = file.recorded ? unplaced(file, lines.get(file.file) ?? []) : 0;
    if (regions.length > 0 || file.cases.length > 0) kept.push({ ...file, regions, ...(unsaid === 0 ? {} : { unknown: unsaid }) });
    else if (!file.recorded || unsaid > 0) unknown += 1;
    else files += 1;
  }
  return { changed: kept, unreached: { files, unknown } };
}

/** A case called in, or was carried in while its module loaded. Not `reachOf`'s `loaded`: cut to the chosen cases, a region's load flag is any case's, so only named passengers count. */
function entered(region: StatedRegion): boolean {
  return region.tests.length > 0 || (region.passengers?.length ?? 0) > 0;
}

/** The changes in a recorded file the record cannot say the cases reached: regions with unnamed loaders no case entered, and changed lines outside every recorded region. */
function unplaced(file: StatedChange, ranges: readonly LineRange[]): number {
  const loaders = file.regions.filter((region) => region.passengers === undefined && !entered(region) && (region.overwritten?.length ?? 0) === 0).length;
  // A change is one changed range, however many pieces of it the regions leave.
  return loaders + ranges.filter((range) => outsideRegions(file.regions, [range]).length > 0).length;
}

/**
 * The changed lines no recorded region holds, as ranges: each changed range less every region's lines, so a range
 * a region only partly holds keeps the rest. The record cannot say whether any case runs them.
 */
export function outsideRegions(regions: readonly Pick<CoveringRegion, 'startLine' | 'endLine'>[], ranges: readonly LineRange[]): readonly LineRange[] {
  const held = [...regions].sort((a, b) => a.startLine - b.startLine);
  return ranges.flatMap((range) => {
    const rest: LineRange[] = [];
    let from = range.start;
    for (const region of held) {
      if (region.endLine < from) continue;
      if (region.startLine > range.end) break;
      if (region.startLine > from) rest.push({ start: from, end: region.startLine - 1 });
      from = region.endLine + 1;
      if (from > range.end) break;
    }
    if (from <= range.end) rest.push({ start: from, end: range.end });
    return rest;
  });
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
