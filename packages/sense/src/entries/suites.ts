/**
 * `@variance-authority/sense/suites` — the suites a repository declares, and how their
 * files are placed: which shard, which order, which precision step.
 */

// compass: variance-authority.reach

export { decodeHandedSelection, encodeHandedSelection } from '../test-selection/handed-selection.js';
export { pool } from '../test-selection/pool.js';
export { PRECISION_STEPS, byRelations, type Precision } from '../test-selection/precision-steps.js';
export { runOrder, type OrderAsked, type RunOrder } from '../test-selection/run-order.js';
export { shardArgument, shardOf, type ShardAsked, type ShardPart } from '../test-selection/shard-placement.js';
export {
  kept, placed, selectedLines, type SuiteSelection, type SuiteTimes,
} from '../test-selection/suite-selection.js';
export {
  CARRIERS, SUITE_KINDS, SuitesError, beforeIn, beforeOf, declaredSuites, onlySuite, parseBefore, parseSuites, suitesIn,
  type Carrier, type DeclaredSuite, type SuiteKind,
} from '../test-selection/suites.js';
export { assumedOf, lastRunsOf, testPlaces, type CasesLastRan, type TestPlace } from '../test-selection/test-places.js';
export { enteredSelectionLines, recutSelection, selectRecorded, selectionJourneyConversion } from '../test-selection/recorded-selection.js';
export type { SelectionAnswered, SelectionAsked } from '../native-selection.js';
