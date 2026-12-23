/**
 * `@variance-authority/sense/taint` — which importers a changed export reaches.
 */

// compass: variance-authority.reach

export { auditTaints, type TaintAuditOptions, type TaintDeviation, type TaintDeviationKind } from '../taint/audit.js';
export { moduleCallsTaint, type ModuleCallsTaintOptions } from '../taint/calls.js';
export { runGraphOf, type RunGraphOptions } from '../taint/graph.js';
export {
  taintFile, taintRecords, taintTable, type ImportDiff, type Node, type Taint, type TaintOptions,
  type TaintSubject, type TaintTable, type Tainted,
} from '../taint/index.js';
export { mayMock, mockTaint, type MockTaintOptions } from '../taint/mocks.js';
export { shadowReach, type ShadowReach } from '../taint/reach.js';
