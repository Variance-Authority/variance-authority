// compass: variance-authority.report
/** The unmerged changes of a repository, as a page carries them, and how many of them edit each package. */

import { codeUnitOrder } from '@variance-authority/core/segment';

/** One change that is not merged. */
export interface ConcurrentChange {
  /** Every place it was seen in, as a person names them: a worktree, and the pull request open for it. */
  readonly places: readonly string[];
  /** The files it edits in each package of the map, by the package's directory as the map spells it. */
  readonly files: Readonly<Record<string, readonly string[]>>;
}

/** The unmerged changes read, or why none were. */
export type ViewConcurrent =
  | { readonly unread: string }
  | {
      /** When they were read, as an ISO moment. */
      readonly at: string;
      /** The ref each was compared with, as a person names it, such as `origin/main`. */
      readonly mainline: string;
      readonly changes: readonly ConcurrentChange[];
      /** How many files they edit are in no package of the map. */
      readonly outside: number;
      /** A sentence for each place not read, or read in part. */
      readonly missed: readonly string[];
      /** Present when only the changes touching this checkout's were read: how many folders that change was read by, the window in days a remote branch's tip falls in, and how many fell before it. */
      readonly touching?: { readonly scope: number; readonly days: number; readonly stale: number };
    };

/** What was read in one sentence, above the picture. */
export function concurrentSaid(concurrent: ViewConcurrent): string {
  if ('unread' in concurrent) return `not read: ${concurrent.unread}`;
  const { at, mainline, changes, outside, touching } = concurrent;
  const inside = changes.filter(({ files }) => Object.keys(files).length > 0).length;
  if (touching !== undefined) {
    const others = changes.length - 1;
    return `${others} other unmerged ${others === 1 ? 'change edits' : 'changes edit'} a package this checkout edits, each read from where it left ${mainline}, at ${at.slice(0, 16).replace('T', ' ')} UTC, and the remote branches as last fetched; ${touching.stale} ${touching.stale === 1 ? 'branch' : 'branches'} last committed over ${touching.days} days ago ${touching.stale === 1 ? 'was' : 'were'} not read${outside === 0 ? '' : `; ${outside} ${outside === 1 ? 'file they edit is' : 'files they edit are'} in no package of this map`}`;
  }
  return `${changes.length} unmerged ${changes.length === 1 ? 'change' : 'changes'}, each read from where it left ${mainline}, at ${at.slice(0, 16).replace('T', ' ')} UTC; ${inside} of them ${inside === 1 ? 'edits' : 'edit'} a package here${outside === 0 ? '' : `; ${outside} ${outside === 1 ? 'file they edit is' : 'files they edit are'} in no package of this map`}`;
}

/** Why none can be drawn; nothing where one can. */
export function concurrentAbsent(concurrent: ViewConcurrent): string | undefined {
  if ('unread' in concurrent) return concurrent.unread;
  return concurrent.changes.some(({ files }) => Object.keys(files).length > 0) ? undefined : 'no unmerged change that was read edits a package here';
}

/** How many of them edit each package, by directory; a package none edits has none. */
export function concurrentCounts(concurrent: ViewConcurrent): Readonly<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const { files } of 'unread' in concurrent ? [] : concurrent.changes) for (const directory of Object.keys(files)) counts[directory] = (counts[directory] ?? 0) + 1;
  return counts;
}

/** Those that edit the package in `directory`, the most files of it first, each with the files of it that change edits. */
export function concurrentIn(concurrent: ViewConcurrent, directory: string): readonly { readonly said: string; readonly files: readonly string[] }[] {
  return ('unread' in concurrent ? [] : concurrent.changes)
    .flatMap(({ places, files }) => (files[directory] === undefined ? [] : [{ said: places.join(', '), files: [...files[directory]].sort(codeUnitOrder) }]))
    .sort((a, b) => b.files.length - a.files.length || codeUnitOrder(a.said, b.said));
}
