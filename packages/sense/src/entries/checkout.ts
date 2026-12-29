/**
 * `@variance-authority/sense/checkout` — a checkout's texts, commits and working tree,
 * as git holds them.
 */

// compass: variance-authority.reach

export {
  openWorkspace, readTexts, type CheckoutText, type WorkspaceCheckout, type WorkspaceMember,
} from '../checkout-texts.js';
export {
  commitsTouching, firstParentChanges, firstParentChangesBetween, recentFixes, type CommitChange, type CommitChanges,
} from '../commit-changes.js';
export {
  GIT_PLAIN, changedAndNew, changedFiles, diffLines, diffNames, gitRead, gitReading, untrackedFiles,
} from '../git-plain.js';
export type { CheckoutLook, WorkspacePackage } from '../native-checkout.js';
export { newFileDiffs } from '../new-file-diff.js';
export { isTestName, isTestPath } from '../test-path.js';
export { daemonChanges, stageableChanges, statChanges, workingTreeChanges, type WorkingTreeChanges } from '../working-tree-changes.js';
export { physical } from '../physical.js';
