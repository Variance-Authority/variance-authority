/**
 * `@variance-authority/sense/covering` — the tests that stand on a change or a place
 * in the source, and the text that says so.
 */

// compass: variance-authority.reach

export {
  distanceToSource, distancesToSources, testFilesLoadingFromView, testsReaching, testsReachingFromView,
  type SourceAudience, type SourceAudienceTest, type SourcePoint, type SourceRegion,
} from '../test-selection/at-source.js';
export {
  absentText, commitLines, formatCoveringChange, lostText, noneStood, stoodText, unknownHere, unreachedText,
  type ChangingCommit, type CoveringChangeHeading, type Unreached,
} from '../test-selection/covering-change-text.js';
export {
  coveringChange, unheldLines, type CoveringChange, type CoveringChangeOptions, type CoveringRegion,
} from '../test-selection/covering-change.js';
export { keptDigests, keptTexts, type KeptTexts } from '../test-selection/kept-texts.js';
