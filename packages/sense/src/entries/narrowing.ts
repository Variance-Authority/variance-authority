/**
 * `@variance-authority/sense/narrowing` — the reasons a selection narrows by:
 * importers, routes, distance and references.
 */

// compass: variance-authority.reach

export {
  atDistance, distanceRange, groupByDistance, overdueMeasuredTests, remaining, type DistanceGroup,
} from '../test-selection/at-distance.js';
export {
  distanceFromView, nearestFirst, preconditionDistance, type Bearing, type DistanceOptions, type TestDistance,
} from '../test-selection/distance.js';
export { chooseByImports, unrecordedByImports } from '../test-selection/import-choice.js';
export type { ImporterReason } from '../test-selection/importers.js';
export type {
  ExecutionNarrowing, ExecutionNarrowingOptions, SelectionCause, SelectionReason,
} from '../test-selection/narrowing.js';
export { importReferences, type FileReferences } from '../test-selection/references.js';
export { ignoredBy, unmeasuredOf, type Route, type Unmeasured } from '../test-selection/route.js';
