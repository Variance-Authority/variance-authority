/**
 * `@variance-authority/sense/drift` — modules a run loaded that the walk did not
 * expect, and entry points that were declared.
 */

// compass: variance-authority.reach

export { declaredBehindFiles } from '../test-selection/declared.js';
export { driftChange, type DriftChange, type DriftSide, type NotCompared } from '../test-selection/drift-change.js';
export { driftFromWalk, type Drift, type DriftRow, type LoadedModule } from '../test-selection/drift.js';
export {
  EntrypointsError, declaredEntrypoints, parseEntrypoints, type Entrypoints,
} from '../test-selection/entrypoints.js';
