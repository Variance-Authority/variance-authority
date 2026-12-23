/**
 * A diff between two texts nobody committed, from git.
 *
 * Git owns the hunk arithmetic every other reading of a change here takes, so a
 * change read against a text only the cache holds is written by the same
 * `diff`, over scratch files the addon writes (`text_diff.rs`), rather than by
 * a second implementation.
 */

import { native, nativeRefusal } from '../addon.js';
import { changedLines, type LineRange } from './diff-lines.js';
import { applied, hunksOf, type Hunk } from './patch.js';

/** The `-U0` hunks, headers and bodies, that turn `before` into `after`; empty when they are equal. */
export function diffTexts(before: string, after: string): string {
  return diffTextPairs([[before, after]])[0]!;
}

/**
 * The `-U0` hunks for each pair, as {@link diffTexts} gives them, from one git
 * process: a run asks for hundreds, and a process apiece cost more than the diffs.
 */
export function diffTextPairs(pairs: readonly (readonly [before: string, after: string])[]): string[] {
  const addon = native();
  if (addon?.diffTextPairs === undefined) {
    throw new Error(`two texts are compared by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  }
  return addon.diffTextPairs(pairs.map(([before]) => before), pairs.map(([, after]) => after));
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
 * some other text and there is no new side to read, and when git could not diff
 * the two texts. The caller charges the module whole either way.
 */
export function rebasedChange(
  file: string,
  recorded: string,
  base: string | undefined,
  hunks: readonly Hunk[],
): Rebased | undefined {
  const after = applied(base ?? '', hunks)?.after;
  if (after === undefined) return undefined;
  let body: string;
  try {
    body = diffTexts(recorded, after);
  } catch {
    return undefined;
  }
  if (body === '') return { ranges: [], hunks: [] };
  const diff = `--- a/${file}\n+++ b/${file}\n${body}`;
  return { ranges: changedLines(diff).get(file) ?? [], hunks: hunksOf(diff).get(file) ?? [] };
}
