/**
 * What two changes share, decided from what was read of them: where their
 * line ranges meet, and which files they share by name alone. Nothing here
 * reads git; `unmerged-changes` reads the changes and asks this.
 */

// compass: variance-authority.reach

import type { LineRange } from './test-selection/diff-lines.js';

/** Where a change was seen: a worktree of this repository, or an open pull request. */
export type UnmergedPlace =
  | { readonly kind: 'worktree'; readonly path: string; readonly branch?: string }
  | { readonly kind: 'pull-request'; readonly number: number; readonly branch: string };

/** Why a pull request was compared by the files its host lists. */
export type FilesOnly = 'head-not-held' | 'lines-unread';

/** What one other change shares with the asked one, each kind apart. */
export interface Sharing {
  readonly places: readonly UnmergedPlace[];
  /** Files both changed where no line is known to be changed by both, in code-unit order. */
  readonly files: readonly string[];
  /** Files both changed on a common line, with those lines in the asked change's base numbers. */
  readonly lines: ReadonlyMap<string, readonly LineRange[]>;
  /** Present when only the files of this change could be compared: its head is not in this clone, or git could not read its lines. */
  readonly filesOnly?: FilesOnly;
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

/** What one change shares by either of two readings of it: a worktree's, and its pull request's own commit. */
export function joined(one: Sharing | undefined, other: Sharing | undefined): Sharing | undefined {
  if (one === undefined || other === undefined) return one ?? other;
  const files = [...new Set([...one.files, ...one.lines.keys(), ...other.files, ...other.lines.keys()])].sort();
  const lines = new Map(files.flatMap((file) => {
    const ranges = [...(one.lines.get(file) ?? []), ...(other.lines.get(file) ?? [])];
    return ranges.length === 0 ? [] : [[file, merged(ranges)] as const];
  }));
  const filesOnly = other.filesOnly ?? one.filesOnly;
  return { places: one.places, files: files.filter((file) => !lines.has(file)), lines, ...(filesOnly === undefined ? {} : { filesOnly }) };
}

/**
 * What `mine` and another change share, given the other's files and, when they
 * were read, its lines in `mine`'s base numbers. A file with no line in common
 * is shared by name.
 */
export function sharingOf(mine: ReadonlyMap<string, readonly LineRange[]>, places: readonly UnmergedPlace[], theirs: ReadonlySet<string>, carried: ReadonlyMap<string, readonly LineRange[]> | undefined, filesOnly: FilesOnly | undefined): Sharing | undefined {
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
  return { places, files, lines, ...(filesOnly === undefined ? {} : { filesOnly }) };
}
