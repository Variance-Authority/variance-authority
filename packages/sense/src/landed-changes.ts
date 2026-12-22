/**
 * What landed on an area over a window: the mainline's first-parent commits
 * that touched its files, and the lines each wrote, carried into the numbers
 * this checkout holds them in. Git owns every answer, and nothing is stored.
 */

// compass: variance-authority.reach

import { codeUnitOrder } from '@variance-authority/core/segment';
import { firstParentChanges, type CommitChange } from './commit-changes.js';
import { DIFF_LINES, gitRead as git } from './git-plain.js';
import { binaryPaths, diffPath, type LineRange } from './test-selection/diff-lines.js';
import { editLines, type EditLines } from './test-selection/edit-lines.js';
import { changeInRecord, changeReadOf, hunksByFile, writtenOf, type Hunk } from './test-selection/placed.js';

/** A run of lines of one file, in the checkout's numbers, and the commits that changed every line of it, newest first. */
export interface LandedRegion {
  readonly file: string;
  readonly start: number;
  readonly end: number;
  readonly commits: readonly string[];
}

/**
 * A file of the area a commit in the window added where another file left:
 * what came before is under the other name. Renames are not followed, so the
 * cut is read from one more diff of that commit alone, whole, since the path
 * it left is outside the area.
 */
export interface LandedCut {
  readonly file: string;
  readonly from: string;
  readonly commit: string;
}

/** A file where a later hunk rewrote lines beside a commit's own: the diff does not pair them, so the commit keeps that hunk whole, lines it never wrote with it. */
export interface LandedUnpaired {
  readonly file: string;
  readonly commit: string;
}

/**
 * Lines a commit removed, and where they stood: the checkout line they stood
 * after, 0 above the first. It is absent when a later commit changed the
 * lines around them, so where they stood is not known.
 */
export interface LandedRemoval {
  readonly file: string;
  readonly commit: string;
  readonly after?: number;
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
  /** Each commit, newest first, credited with a later hunk whole that rewrote more than its own lines, since git does not pair a hunk's lines. */
  readonly unpaired: readonly LandedUnpaired[];
  /** Every run of lines a commit of the window removed, newest commit first: it wrote no line, so it gives no region. */
  readonly removals: readonly LandedRemoval[];
  /** Each commit, newest first, that wrote a file git reads as binary, as the commit wrote it or as the checkout holds it: git gives such a file no lines, so where they stand is not known. */
  readonly binary: readonly Pick<LandedRemoval, 'file' | 'commit'>[];
}

/** Whether a later hunk replaced only lines the commit wrote, one for one: then the checkout lines its credit gives are the commit's own. */
function pairs(later: Hunk, own: EditLines): boolean {
  if (later.oldCount === 0) return true;
  if (later.oldCount !== later.newCount) return false;
  for (let line = later.newStart; line < later.newStart + later.newCount; line++) {
    if (own.back(line) !== undefined) return false;
  }
  return true;
}

/** Where a hunk that only removed lines stood in the checkout, carried line by line as a written line is; a later hunk at its gap leaves it unplaced. */
function removalAt(file: string, commit: string, removed: Hunk, standing: EditLines): LandedRemoval {
  const after = standing.meets(removed) ? undefined : standing.back(removed.newStart);
  return after === undefined ? { file, commit } : { file, commit, after };
}

/** Paths from the root the diff runs in, as the area names them. */
const SHOWN = [...DIFF_LINES, '--relative'];

/** A path asked or listed is the file it spells: `a[1].ts` is never a pattern that also names `a1.ts`. */
const LITERAL = '--literal-pathspecs';

/**
 * The commits on `mainline`'s first-parent line since `after` that touched
 * `paths`, files or folders from `root`, and every line they wrote that the
 * checkout still holds. Each commit is read in two diffs limited to the
 * area's files, what it wrote and how its tree stands from the checkout's,
 * and `changeInRecord` carries the first through the second into today's
 * numbers: a line a later edit replaced goes to the lines that replaced it,
 * and a line deleted since has nowhere to go.
 */
export function landedChanges(root: string, mainline: string, after: string, paths: readonly string[]): LandedChanges {
  const tip = git(root, ['rev-parse', '--verify', '--end-of-options', `${mainline}^{commit}`]).trim();
  const { commits, shallow } = firstParentChanges(root, after, tip, paths);
  const spans: { readonly file: string; readonly range: LineRange; readonly commit: string }[] = [];
  const cuts: LandedCut[] = [];
  const unpaired: LandedUnpaired[] = [];
  const removals: LandedRemoval[] = [];
  const binary: Pick<LandedRemoval, 'file' | 'commit'>[] = [];
  for (const one of commits) {
    // bound: the area's files this one commit touched
    const wrote = git(root, one.compared ? [LITERAL, 'diff-tree', '-r', ...SHOWN, `${one.commit}^1`, one.commit, '--', ...one.files] : [LITERAL, 'diff-tree', '-r', '--root', ...SHOWN, one.commit, '--', ...one.files]);
    const stands = git(root, [LITERAL, 'diff-index', ...SHOWN, '-R', one.commit, '--', ...one.files]);
    // The checkout's side of `-R` is the old one, so a file it no longer holds is one the diff adds: it holds no line of the area's.
    const unreadable = binaryIn(stands);
    const absent = new Set([...added(stands), ...unreadable.filter(({ before }) => !before).map(({ file }) => file)]);
    // A range charged for `added` text alone is the gap a line the checkout no longer holds leaves: selection reads its neighbours, but here they are lines the commit never wrote.
    const read = changeReadOf(wrote);
    const written = writtenOf(read);
    const standing = hunksByFile(stands);
    for (const [file, hunks] of read.hunks) {
      if (absent.has(file)) continue;
      const stood = editLines(standing.get(file) ?? []);
      for (const hunk of hunks) if (hunk.newCount === 0) removals.push(removalAt(file, one.commit, hunk, stood));
    }
    // A file git reads as binary, in what the commit wrote or in the checkout, has lines no hunk places.
    const opaque = new Set(unreadable.map(({ file }) => file));
    const unplaced = new Set([...binaryIn(wrote).filter(({ after }) => after).map(({ file }) => file), ...[...written.hunks.keys()].filter((file) => opaque.has(file))]);
    for (const file of unplaced) if (!absent.has(file)) binary.push({ file, commit: one.commit });
    for (const [file, hunks] of written.hunks) {
      const own = editLines(hunks);
      if (!absent.has(file) && (standing.get(file) ?? []).some((later) => !pairs(later, own) && own.meets(later))) unpaired.push({ file, commit: one.commit });
    }
    for (const [file, ranges] of changeInRecord(stands, written)) {
      if (!absent.has(file)) for (const range of ranges) if (range.added === undefined) spans.push({ file, range, commit: one.commit });
    }
    if (one.compared) cuts.push(...cutsOf(root, one.commit, added(wrote)));
  }
  return { mainline, tip, after, commits, regions: regionsOf(spans, commits), cuts, shallow, unheld: unheldBy(root, { tip, after, commits }, 'HEAD'), unpaired, removals, binary };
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

/** The files a diff reads as binary on either side, and which sides hold them: git prints each as one line and no hunk, so none of their lines are placed. */
function binaryIn(diff: string): readonly NonNullable<ReturnType<typeof binaryPaths>>[] {
  return diff.split('\n').flatMap((line) => binaryPaths(line) ?? []);
}

/** Of the files `commit` added, those git reads as moved from another path. */
function cutsOf(root: string, commit: string, files: readonly string[]): readonly LandedCut[] {
  if (files.length === 0) return [];
  const moved = git(root, ['diff-tree', '-r', '-z', '-M', '--relative', '--diff-filter=R', '--name-status', `${commit}^1`, commit]).split('\0');
  const cuts: LandedCut[] = [];
  const asked = new Set(files);
  // `-z` writes a rename as its status, the old path and the new one.
  for (let at = 0; at + 2 < moved.length; at += 3) {
    const [from, to] = [moved[at + 1]!, moved[at + 2]!];
    if (asked.has(to)) cuts.push({ file: to, from, commit });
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
    const edges = new Map<number, Map<string, number>>();
    const edge = (at: number, commit: string, by: number): void => {
      const here = edges.get(at) ?? new Map<string, number>();
      edges.set(at, here.set(commit, (here.get(commit) ?? 0) + by));
    };
    for (const { start, end, commit } of list) {
      edge(start, commit, 1);
      edge(end + 1, commit, -1);
    }
    const bounds = [...edges.keys()].sort((one, other) => one - other);
    // The spans of each commit that hold the lines after the bound being read.
    const holding = new Map<string, number>();
    let open: { start: number; end: number; key: string; commits: readonly string[] } | undefined;
    for (let at = 0; at + 1 < bounds.length; at++) {
      const [start, end] = [bounds[at]!, bounds[at + 1]! - 1];
      for (const [commit, by] of edges.get(start)!) {
        const spans = (holding.get(commit) ?? 0) + by;
        if (spans === 0) holding.delete(commit);
        else holding.set(commit, spans);
      }
      const by = [...holding.keys()].sort((one, other) => order.get(one)! - order.get(other)!);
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
