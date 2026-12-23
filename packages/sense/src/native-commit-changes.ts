/** The commits a revision range names and the paths each touched, as the addon's `commit_changes.rs` reads git's log. */

// compass: variance-authority.reach

import type { CommitChange } from './commit-changes.js';

export interface NativeCommitChanges {
  /** The commits `revisions` name that touched `paths`, or any path when none is given; throws git's reason. */
  commitChanges?(root: string, revisions: readonly string[], paths: readonly string[]): CommitChange[];
  /** For each of `files`, the commits on `to`'s first-parent line past `from` that changed it, newest first; throws git's reason. */
  commitsTouching?(root: string, from: string, to: string, files: readonly string[]): { commit: string; subject: string }[][];
}
