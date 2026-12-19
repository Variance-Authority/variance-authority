/**
 * The files each unmerged change touches, by name, read by the native addon
 * (`native/src/change_names.rs`): every worktree's and every commit's at once,
 * while the caller lists the open pull requests. Git answers each read.
 */

// compass: variance-authority.reach

import { native, nativeRefusal } from './addon.js';

/** One change to read: the files on disk of the worktree at `at`, or the commit `head` read in the clone at `at`. */
export interface ChangeAsked {
  readonly at: string;
  readonly head: string;
  readonly worktree: boolean;
}

/** What git said of one change, by name. */
export interface ChangeNamed {
  /** Whether the clone holds the commit; a worktree's always is. */
  readonly held: boolean;
  /** Where it parts from the mainline; absent when they share no history or git could not say. */
  readonly base?: string | null;
  /** The tracked files whose bytes, mode or presence differ from `base`: a file whose stat alone moved is not one. */
  readonly files: readonly string[];
  /** A worktree's files git does not track and does not ignore. */
  readonly untracked: readonly string[];
  /** Whether git refused a read after the base, such as of an index it cannot read. */
  readonly unread: boolean;
}

/** One remote branch whose unmerged commits change the scope asked, and the files of the scope they change. */
export interface BranchTouching {
  /** The ref as git names it, such as `refs/remotes/origin/fix`. */
  readonly branch: string;
  readonly files: readonly string[];
}

/** The remote branches that touch a scope, and how many were left unread because their tip is older than the window. */
export interface BranchesTouching {
  readonly branches: readonly BranchTouching[];
  readonly stale: number;
}

/** The addon's reading of changes by name. */
export interface NativeChangeNames {
  readChangeNames(asked: readonly ChangeAsked[], mainline: string, within?: readonly string[], scoped?: boolean): { take(): readonly ChangeNamed[] };
  branchesTouching(root: string, mainline: string, since: number, scope: readonly string[]): BranchesTouching;
}


/**
 * Starts reading `asked` against `mainline`; `take` waits for the reads and
 * answers in the order asked. A worktree's untracked files are looked for
 * among `within` alone when it is given: only the folders on their paths are
 * walked. Its tracked files are read whole, unless `scoped`: then they are
 * read among `within` too, each a file or a folder.
 */
export function readChangeNames(asked: readonly ChangeAsked[], mainline: string, within?: ReadonlySet<string>, scoped = false): { take(): readonly ChangeNamed[] } {
  return addonOf().readChangeNames(asked, mainline, within === undefined ? undefined : [...within], scoped);
}

/**
 * The remote branches of the clone at `root` whose tip was committed at or after
 * `since`, in seconds since the epoch, and whose commits `mainline` does not hold
 * change a path of `scope`: one walk of the unmerged commits, limited to the scope's
 * paths. A branch older than the window is counted, never walked.
 */
export function branchesTouching(root: string, mainline: string, since: number, scope: readonly string[]): BranchesTouching {
  return addonOf().branchesTouching(root, mainline, since, scope);
}

function addonOf(): NativeChangeNames {
  const addon = native();
  if (addon === undefined) throw new Error(`other changes are read by the native addon, which did not load: ${nativeRefusal() ?? 'no reason given'}`);
  return addon;
}
