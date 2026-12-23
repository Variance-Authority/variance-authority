/**
 * What two changes share, decided from what was read of them: where their
 * line ranges meet, and which files they share by name alone. Nothing here
 * reads git; `unmerged-changes` reads the changes and asks this.
 */

// compass: variance-authority.reach

import { append } from '@variance-authority/core/append';
import type { LineRange } from './test-selection/diff-lines.js';
import { firstAt } from './test-selection/first-at.js';
import { lineRuns } from './test-selection/line-runs.js';

/** A remote branch a fetch moved within the window, as git names it short: `origin/topic`. */
export interface BranchPlace {
  readonly kind: 'branch';
  readonly ref: string;
  /** The branch on its remote, `topic`, which a worktree here may hold too. */
  readonly branch: string;
}

/** Where a change was seen: a worktree of this repository, or a remote branch. */
export type UnmergedPlace =
  | { readonly kind: 'worktree'; readonly path: string; readonly branch?: string }
  | BranchPlace;

/** What one other change shares with the asked one, each kind apart. */
export interface Sharing {
  readonly places: readonly UnmergedPlace[];
  /** Files both changed where no line is known to be changed by both, in code-unit order. */
  readonly files: readonly string[];
  /** Files both changed on a common line, with those lines in the asked change's base numbers. */
  readonly lines: ReadonlyMap<string, readonly LineRange[]>;
}

/**
 * Where two lists of ranges meet, merged and in order: the lines both hold, and
 * where two ranges only touch, the two touching lines — git's merge conflicts
 * on changes to adjacent lines as on the same ones.
 */
export function meeting(mine: readonly LineRange[], theirs: readonly LineRange[]): readonly LineRange[] {
  const held = [...theirs].sort((one, other) => one.start - other.start);
  // How far any range up to each reaches, so the search starts at the first that can meet the one asked for.
  let furthest = -Infinity;
  const reach = held.map(({ end }) => (furthest = Math.max(furthest, end)));
  const met: LineRange[] = [];
  for (const one of mine) {
    for (let at = firstAt(held.length, (row) => reach[row]! >= one.start - 1); at < held.length && held[at]!.start <= one.end + 1; at += 1) {
      const start = Math.max(one.start, held[at]!.start);
      const end = Math.min(one.end, held[at]!.end);
      if (start <= end) met.push({ start, end });
      else if (start === end + 1) met.push({ start: end, end: start });
    }
  }
  // bound: the ranges two changes of one file share
  return lineRuns(met).mergedRuns();
}

/** The readings of one change, those that share the same files and lines named together, in the order first read. */
export function together(readings: readonly Sharing[]): readonly Sharing[] {
  const first = new Map<string, Sharing>();
  const places = new Map<string, UnmergedPlace[]>();
  for (const one of readings) {
    const shared = JSON.stringify([one.files, [...one.lines]]);
    if (!first.has(shared)) first.set(shared, one);
    for (const place of one.places) append(places, shared, place);
  }
  return [...first].map(([shared, one]) => ({ ...one, places: places.get(shared) ?? [] }));
}

/**
 * What `mine` and another change share, given the other's files and, when they
 * were read, its lines in `mine`'s base numbers. A file with no line in common
 * is shared by name.
 */
export function sharingOf(mine: ReadonlyMap<string, readonly LineRange[]>, places: readonly UnmergedPlace[], theirs: ReadonlySet<string>, carried: ReadonlyMap<string, readonly LineRange[]> | undefined): Sharing | undefined {
  const both = [...mine.keys()].filter((file) => theirs.has(file)).sort();
  if (both.length === 0) return undefined;
  const lines = new Map<string, readonly LineRange[]>();
  const files: string[] = [];
  for (const file of both) {
    const own = mine.get(file)!;
    const other = carried?.get(file);
    const met = other === undefined ? [] : meeting(own, other);
    if (met.length > 0) lines.set(file, met);
    else files.push(file);
  }
  return { places, files, lines };
}
