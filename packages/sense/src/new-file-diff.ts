/**
 * A file git does not track, read as the addition it is: a diff from nothing,
 * as `covering --since` and `ask concurrent` both read one.
 */

// compass: variance-authority.reach

import { DIFF_LINES } from './git-plain.js';

/** Git's arguments, after `GIT_PLAIN` and under {@link unconfigured}, that show the new `file` whole from `/dev/null`. */
export const newFileDiff = (file: string): readonly string[] => ['diff', '--no-index', ...DIFF_LINES, '--', '/dev/null', file];

/**
 * This process's environment with no git config in it: not the operator's, the
 * machine's, the repository's or the one a parent git passed down. No plumbing
 * compares two files outside a tree, so `--no-index` is `git diff`, which
 * follows every `diff.*` setting it can read. `unconfigured` in `git.rs` is the
 * addon's.
 */
export const unconfigured = (): NodeJS.ProcessEnv => ({
  ...process.env,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_PARAMETERS: undefined,
  GIT_CONFIG_COUNT: undefined,
  GIT_DIR: '/dev/null',
});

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
