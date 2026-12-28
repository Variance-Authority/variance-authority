/**
 * A diff between two texts nobody committed, from git.
 *
 * Git owns the hunk arithmetic every other reading of a change here takes, so a
 * change between two texts the caller holds is written by the same `diff`, over
 * scratch files the addon writes (`text_diff.rs`), rather than by a second
 * implementation.
 */

import { native, nativeRefusal } from '../addon.js';
import { gitPath } from './diff-files.js';

/**
 * The `-U0` hunks, headers and bodies, for each pair: empty where the two are equal, and `null` where
 * they differ and git wrote no line of it, as for binary ones. From one git
 * process: a run asks for hundreds, and a process apiece cost more than the diffs.
 */
export function diffTextPairs(pairs: readonly (readonly [before: string, after: string])[]): (string | null)[] {
  const addon = native();
  if (addon?.diffTextPairs === undefined) throw notCompared();
  return addon.diffTextPairs(pairs.map(([before]) => before), pairs.map(([, after]) => after));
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
  const addon = native();
  if (addon?.textPairChanges === undefined) throw notCompared();
  const hunks = addon.textPairChanges(pairs.map(({ ran }) => ran), pairs.map(({ tree }) => tree));
  return pairs.map(({ file }, at) => {
    const change = hunks[at] ?? undefined;
    return change ? patchOf(file, change) : change;
  });
}
