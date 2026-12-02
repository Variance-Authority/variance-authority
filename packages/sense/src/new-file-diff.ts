/**
 * A file git does not track, read as the addition it is: a diff from nothing,
 * as `covering --since` and `ask concurrent` both read one.
 */

// compass: variance-authority.reach

import { DIFF_UNDECORATED } from './git-plain.js';

/** Git's arguments, after `GIT_PLAIN`, that show the new `file` whole from `/dev/null`, under the diff options `side` adds. */
export const newFileDiff = (file: string, side: readonly string[]): readonly string[] => ['diff', '--no-index', ...DIFF_UNDECORATED, ...side, '--', '/dev/null', file];

/**
 * The diff a run of `newFileDiff` printed though it failed: `--no-index` exits 1
 * when the sides differ, which a new file's always do. Any other failure is
 * undefined, a file with no diff to read, and its caller decides what that means.
 */
export function newFileShown(error: unknown): string | undefined {
  const failed = error as { readonly status?: unknown; readonly code?: unknown; readonly stdout?: unknown };
  // `execFileSync` names the exit status `status`; a promisified `execFile`, `code`.
  const exit = failed.status ?? failed.code;
  return exit === 1 && typeof failed.stdout === 'string' ? failed.stdout : undefined;
}
