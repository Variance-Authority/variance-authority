/**
 * A diff between two texts nobody committed, from git.
 *
 * Git owns the hunk arithmetic every other reading of a change here takes, so a
 * change read against a text only the cache holds is written by the same
 * `diff`, over scratch files the addon writes (`text_diff.rs`), rather than by
 * a second implementation.
 */

import { native, nativeRefusal } from '../addon.js';
import { gitPath } from './diff-files.js';
import { changedLines, type LineRange } from './diff-lines.js';
import { hunksOf, type Hunk } from './patch.js';

/** The `-U0` hunks, headers and bodies, that turn `before` into `after`; empty when they are equal, absent when they differ and git wrote no line of it. */
export function diffTexts(before: string, after: string): string | undefined {
  return diffTextPairs([[before, after]])[0];
}

/**
 * The `-U0` hunks for each pair, as {@link diffTexts} gives them, from one git
 * process: a run asks for hundreds, and a process apiece cost more than the diffs.
 */
export function diffTextPairs(pairs: readonly (readonly [before: string, after: string])[]): (string | undefined)[] {
  const addon = native();
  if (addon?.diffTextPairs === undefined) throw notCompared();
  return addon
    .diffTextPairs(pairs.map(([before]) => before), pairs.map(([, after]) => after))
    .map((hunks) => hunks ?? undefined);
}

function notCompared(): Error {
  return new Error(`two texts are compared by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
}

/** A patch of one file, from its hunks. */
function patchOf(file: string, hunks: string): string {
  return `--- ${gitPath('a', file)}\n+++ ${gitPath('b', file)}\n${hunks}`;
}

/** A text of `file` that tests ran over, and the text the tree holds. */
export interface TextPair {
  readonly file: string;
  readonly ran: string;
  readonly tree: string;
}

/**
 * The change from the text each pair's tests ran over to the tree's, with the
 * file's `---` and `+++` lines: empty for the same text, and absent where git
 * wrote no hunks for two that differ, as for binary ones, or could not compare
 * them. A caller charges an absent one whole, never as no change.
 */
export function textChanges(pairs: readonly TextPair[]): readonly (string | undefined)[] {
  const moved = pairs.filter(({ ran, tree }) => ran !== tree);
  let hunks: readonly (string | undefined)[] = [];
  try {
    if (moved.length > 0) hunks = diffTextPairs(moved.map(({ ran, tree }) => [ran, tree] as const));
  } catch {
    // None was written, so every pair that differs is absent below.
  }
  const written = new Map(moved.map((pair, at) => {
    const change = hunks[at];
    return [pair, change === undefined ? undefined : patchOf(pair.file, change)];
  }));
  return pairs.map((pair) => (written.has(pair) ? written.get(pair) : ''));
}

/** One file's change, as `changedLines` and `hunksOf` read it. */
export interface Rebased {
  readonly ranges: readonly LineRange[];
  readonly hunks: readonly Hunk[];
}

/**
 * The change a diff makes to `file`, read from `recorded` instead of the text
 * the diff was written against.
 *
 * The diff's new side is its old side — `base`, the text at the commit, or
 * nothing for a file the commit does not hold — with its hunks applied. The
 * change from the recorded text to that is what the tests have not run. Absent
 * when the hunks do not apply to `base`, because the diff was written against
 * some other text and there is no new side to read, and when git wrote no
 * change between two texts that differ ({@link textChanges}). The caller
 * charges the module whole either way. The addon puts the steps together
 * (`text_diff.rs`), as its own selector does.
 */
export function rebasedChange(
  file: string,
  recorded: string,
  base: string | undefined,
  hunks: readonly Hunk[],
): Rebased | undefined {
  const addon = native();
  if (addon?.rebasedHunks === undefined) throw notCompared();
  const change = addon.rebasedHunks(
    recorded,
    base ?? '',
    hunks.map(({ at }) => at),
    hunks.map(({ count }) => count),
    hunks.map(({ lines }) => [...lines]),
  );
  if (change === null) return undefined;
  const patch = patchOf(file, change);
  return { ranges: changedLines(patch).get(file) ?? [], hunks: hunksOf(patch).get(file) ?? [] };
}
