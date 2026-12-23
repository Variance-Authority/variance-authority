/**
 * `@variance-authority/sense/grow-area` — where a suite can grow: the regions of an
 * area and what no case observes there.
 */

// compass: variance-authority.reach

export {
  GROW_KINDS, areaOf, growArea, growCounts, regionCaseFiles, type GrowArea, type GrowAreaOf, type GrowAsk,
  type GrowCounts, type GrowKind, type GrowMove, type GrowPackage, type GrowReading, type GrowRegion, type GrowRole,
  type GrowTest, type GrowUnsettled, type RegionEffects, type Unobserved,
} from '../test-selection/grow-area.js';
export { framesOf } from '../test-selection/grow-rows.js';
export { scopeAnswer, scopePlan, type ScopeAnswer, type ScopeFunction } from '../test-selection/grow-scope.js';
export {
  leftOutIn, leftOutOf, meetsLeftOut, regionEffects, type LeftOutLines, type RecordOfRows,
} from '../test-selection/region-effects.js';
