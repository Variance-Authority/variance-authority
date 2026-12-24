/**
 * A file git does not track, read as the addition it is: a diff from nothing,
 * as `covering --since` and `ask concurrent` both read one.
 */

// compass: variance-authority.reach

import { native, nativeRefusal } from './addon.js';

/**
 * The diff from nothing of each of `files`, named from `root`, in the order
 * asked, under no git config. One git shows no diff of, such as a nested
 * repository or a file it cannot open, is its header alone, and `changedLines`
 * charges it by name.
 */
export function newFileDiffs(root: string, files: readonly string[]): readonly string[] {
  if (files.length === 0) return [];
  const addon = native();
  if (addon?.newFileDiffs === undefined) {
    throw new Error(`a new file's diff is read by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  }
  return addon.newFileDiffs(root, [...files]);
}
