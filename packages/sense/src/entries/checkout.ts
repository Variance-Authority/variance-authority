/**
 * `@variance-authority/sense/checkout` — a checkout's texts, commits and working tree,
 * as git holds them.
 */

// compass: variance-authority.reach

export {
  openWorkspace, readTexts, type CheckoutText, type WorkspaceCheckout, type WorkspaceMember,
} from '../checkout-texts.js';
export {
  firstParentChanges, firstParentChangesBetween, recentFixes, type CommitChange, type CommitChanges,
} from '../commit-changes.js';
export {
  DIFF_UNDECORATED, GIT_PLAIN, changedAndNew, changedFiles, gitRead, gitReading, untrackedFiles,
} from '../git-plain.js';
export type { CheckoutLook, WorkspaceOfferings, WorkspacePackage, WorkspaceTargets } from '../native-checkout.js';
export { newFileDiff, newFileShown } from '../new-file-diff.js';
export { isTestPath } from '../test-path.js';
export { workingTreeChanges, type WorkingTreeChanges } from '../working-tree-changes.js';
export { physical } from '../physical.js';
