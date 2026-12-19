/**
 * What two changes share, decided from what was read of them: where their
 * line ranges meet, and which files they share by name alone. Nothing here
 * reads git; `unmerged-changes` reads the changes and asks this.
 */

// compass: variance-authority.reach

import type { LineRange } from './test-selection/diff-lines.js';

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
  const met = mine.flatMap((one) => theirs.flatMap((other) => {
    const start = Math.max(one.start, other.start);
    const end = Math.min(one.end, other.end);
    if (start <= end) return [{ start, end }];
    return start === end + 1 ? [{ start: end, end: start }] : [];
  }));
  return merged(met);
}

/** Ranges in order, those that overlap or touch made one. */
export function merged(ranges: readonly LineRange[]): readonly LineRange[] {
  const out: { start: number; end: number }[] = [];
  for (const range of [...ranges].sort((one, other) => one.start - other.start || one.end - other.end)) {
    const last = out.at(-1);
    if (last !== undefined && range.start <= last.end + 1) last.end = Math.max(last.end, range.end);
    else out.push({ ...range });
  }
  return out;
}

/** The readings of one change, those that share the same files and lines named together, in the order first read. */
export function together(readings: readonly Sharing[]): readonly Sharing[] {
  const out: Sharing[] = [];
  for (const one of readings) {
    const same = out.findIndex((seen) => sameShare(seen, one));
    if (same === -1) out.push(one);
    else out[same] = { ...out[same]!, places: [...out[same]!.places, ...one.places] };
  }
  return out;
}

function sameShare(one: Sharing, other: Sharing): boolean {
  const spans = (sharing: Sharing): string => JSON.stringify([sharing.files, [...sharing.lines]]);
  return spans(one) === spans(other);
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
