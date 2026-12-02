/**
 * What landed on an area over a window: the mainline's first-parent commits
 * that touched its files, and the lines each wrote, carried into the numbers
 * this checkout holds them in.
 *
 * Git owns every answer, and nothing is stored. One `git log` names the
 * commits, and each kept commit is read in two diffs limited to the area's
 * files: what it wrote, from its first parent, and how its tree stands from
 * the checkout's, through which `changeInRecord` carries those lines into
 * today's numbers. A hunk that only removed lines wrote none, and a file the checkout no longer holds keeps none. A line a later edit replaced is carried to the lines that
 * replaced it; where that edit replaced more lines or fewer, the diff does
 * not pair them, so the commit is credited with the edit's lines whole and
 * named as unpaired. A line deleted since has nowhere to go. Renames are not
 * followed, so a file the window added under a path another file left holds
 * no history before it: that commit is named as the cut, read from one more
 * diff of that commit alone, whole, since the path it left is outside the area.
 * The checkout carries only the lines of commits it holds, so one more log
 * names the window's commits it does not.
 */

// compass: variance-authority.reach

import { codeUnitOrder } from '@variance-authority/core/segment';
import { firstParentChanges, type CommitChange } from './commit-changes.js';
import { DIFF_UNDECORATED, gitRead as git } from './git-plain.js';
import { diffPath, type LineRange } from './test-selection/diff-lines.js';
import { changeInRecord, changeReadOf, hunksByFile, hunksMeet, writtenOf, type Hunk } from './test-selection/placed.js';

/** A run of lines of one file, in the checkout's numbers, and the commits that changed every line of it, newest first. */
export interface LandedRegion {
  readonly file: string;
  readonly start: number;
  readonly end: number;
  readonly commits: readonly string[];
}

/** A file of the area a commit in the window added where another file left: what came before is under the other name. */
export interface LandedCut {
  readonly file: string;
  readonly from: string;
  readonly commit: string;
}

/** A file whose lines a commit wrote were since rewritten by one hunk of more lines or fewer, so which of them each new line replaced is not known. */
export interface LandedUnpaired {
  readonly file: string;
  readonly commit: string;
}

/** The commits that landed on an area, and where their lines stand now. */
export interface LandedChanges {
  /** The mainline as asked, and the commit it named. */
  readonly mainline: string;
  readonly tip: string;
  readonly after: string;
  /** Newest first, each with the area's files alone. */
  readonly commits: readonly CommitChange[];
  /** Every run of lines a commit of the window wrote that the checkout still holds, by file then line. */
  readonly regions: readonly LandedRegion[];
  readonly cuts: readonly LandedCut[];
  /** The clone holds less of the line than the remote does. */
  readonly shallow: boolean;
  /** The window's commits the checkout does not hold, newest first: the lines they wrote are carried onto a tree without them, so their numbers are not sure. */
  readonly unheld: readonly string[];
  /** Each commit, newest first, whose lines a later hunk rewrote unevenly: they are credited with that hunk whole, since git does not pair its lines. */
  readonly unpaired: readonly LandedUnpaired[];
}

/** A hunk that both removed and wrote lines, but not as many of each: `-U0` does not say which old line each new one replaced. */
function uneven(hunk: Hunk): boolean {
  return hunk.oldCount > 0 && hunk.newCount > 0 && hunk.oldCount !== hunk.newCount;
}

const SHOWN = ['-p', ...DIFF_UNDECORATED, '--no-renames', '--relative', '-U0'];

/** A path asked or listed is the file it spells: `a[1].ts` is never a pattern that also names `a1.ts`. */
const LITERAL = '--literal-pathspecs';

/**
 * The commits on `mainline`'s first-parent line since `after` that touched
 * `paths`, files or folders from `root`, and every line they wrote that the
 * checkout still holds.
 */
export function landedChanges(root: string, mainline: string, after: string, paths: readonly string[]): LandedChanges {
  const tip = git(root, ['rev-parse', '--verify', '--end-of-options', `${mainline}^{commit}`]).trim();
  const { commits, shallow } = firstParentChanges(root, after, tip, paths);
  const spans: { readonly file: string; readonly range: LineRange; readonly commit: string }[] = [];
  const cuts: LandedCut[] = [];
  const unpaired: LandedUnpaired[] = [];
  for (const one of commits) {
    // bound: the area's files this one commit touched
    const wrote = git(root, one.compared ? [LITERAL, 'diff-tree', '-r', ...SHOWN, `${one.commit}^1`, one.commit, '--', ...one.files] : [LITERAL, 'diff-tree', '-r', '--root', ...SHOWN, one.commit, '--', ...one.files]);
    const stands = git(root, [LITERAL, 'diff-index', ...SHOWN, '-R', one.commit, '--', ...one.files]);
    // The checkout's side of `-R` is the old one, so a file it no longer holds is one the diff adds: it holds no line of the area's.
    const absent = new Set(added(stands));
    // A range charged for `added` text alone is the gap a line the checkout no longer holds leaves: selection reads its neighbours, but here they are lines the commit never wrote.
    const written = writtenOf(changeReadOf(wrote));
    const standing = hunksByFile(stands);
    for (const [file, hunks] of written.hunks) {
      if (!absent.has(file) && (standing.get(file) ?? []).some((later) => uneven(later) && hunks.some((own) => hunksMeet(later, own)))) unpaired.push({ file, commit: one.commit });
    }
    for (const [file, ranges] of changeInRecord(stands, written)) {
      if (!absent.has(file)) for (const range of ranges) if (range.added === undefined) spans.push({ file, range, commit: one.commit });
    }
    if (one.compared) cuts.push(...cutsOf(root, one.commit, added(wrote)));
  }
  return { mainline, tip, after, commits, regions: regionsOf(spans, commits), cuts, shallow, unheld: unheldBy(root, { tip, after, commits }, 'HEAD'), unpaired };
}

/**
 * Of the window's commits, those `ref` does not hold, newest first, read from
 * one walk of the mainline bounded by the window. Git failing to read `ref`
 * throws: what an unreadable ref holds is not known.
 */
export function unheldBy(root: string, line: Pick<LandedChanges, 'tip' | 'after' | 'commits'>, ref: string): readonly string[] {
  if (line.commits.length === 0) return [];
  // bound: the mainline's first-parent commits in the window that `ref` does not hold
  const missing = new Set(git(root, ['rev-list', '--first-parent', `--since-as-filter=${line.after}T00:00:00Z`, line.tip, `^${ref}`, '--']).split('\n'));
  return line.commits.map(({ commit }) => commit).filter((commit) => missing.has(commit));
}

/** The files a diff adds: `--- /dev/null` over their header, under either prefix, since `-R` swaps them. */
function added(diff: string): readonly string[] {
  return [...diff.matchAll(/^--- \/dev\/null\n\+\+\+ (.+)$/gmu)].flatMap((match) => diffPath(match[1]!) ?? []);
}

/** Of the files `commit` added, those git reads as moved from another path. */
function cutsOf(root: string, commit: string, files: readonly string[]): readonly LandedCut[] {
  if (files.length === 0) return [];
  const moved = git(root, ['diff-tree', '-r', '-z', '-M', '--relative', '--diff-filter=R', '--name-status', `${commit}^1`, commit]).split('\0');
  const cuts: LandedCut[] = [];
  // `-z` writes a rename as its status, the old path and the new one.
  for (let at = 0; at + 2 < moved.length; at += 3) {
    const [from, to] = [moved[at + 1]!, moved[at + 2]!];
    if (files.includes(to)) cuts.push({ file: to, from, commit });
  }
  return cuts;
}

/**
 * The lines every commit wrote, cut where the set of commits that wrote them
 * changes: a run two commits wrote is one region, and the lines only one of
 * them wrote beside it are another.
 */
function regionsOf(spans: readonly { readonly file: string; readonly range: LineRange; readonly commit: string }[], commits: readonly CommitChange[]): readonly LandedRegion[] {
  const order = new Map(commits.map(({ commit }, at) => [commit, at]));
  const byFile = new Map<string, { start: number; end: number; commit: string }[]>();
  for (const { file, range, commit } of spans) {
    const list = byFile.get(file) ?? [];
    list.push({ start: range.start, end: range.end, commit });
    byFile.set(file, list);
  }
  const regions: LandedRegion[] = [];
  for (const file of [...byFile.keys()].sort(codeUnitOrder)) {
    const list = byFile.get(file)!;
    const bounds = [...new Set(list.flatMap(({ start, end }) => [start, end + 1]))].sort((one, other) => one - other);
    let open: { start: number; end: number; key: string; commits: readonly string[] } | undefined;
    for (let at = 0; at + 1 < bounds.length; at++) {
      const [start, end] = [bounds[at]!, bounds[at + 1]! - 1];
      const by = [...new Set(list.filter((span) => span.start <= start && end <= span.end).map(({ commit }) => commit))]
        .sort((one, other) => order.get(one)! - order.get(other)!);
      const key = by.join(' ');
      if (open !== undefined && (by.length === 0 || key !== open.key || open.end + 1 !== start)) {
        regions.push({ file, start: open.start, end: open.end, commits: open.commits });
        open = undefined;
      }
      if (by.length === 0) continue;
      if (open === undefined) open = { start, end, key, commits: by };
      else open.end = end;
    }
    if (open !== undefined) regions.push({ file, start: open.start, end: open.end, commits: open.commits });
  }
  return regions;
}
