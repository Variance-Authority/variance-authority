/**
 * `@variance-authority/sense/packages` — package boundaries: who owns a path, cycles,
 * tiers, layers and the rules on imports.
 */

// compass: variance-authority.reach.relations

export { ConventionsError, parseConventions } from '../conventions.js';
export { layerMoves, type LayerCause, type LayerHeld, type LayerMoves, type LayerPresence } from '../layer-moves.js';
export { loadedAsText, loadedUnprobed, modulePath } from '../module-path.js';
export {
  cycleMoves, packageCycles, type CycleGone, type CycleMoves, type CycleNow, type PackageImport,
} from '../package-cycles.js';
export { packageOwner, pathKinds, type PathKind, type PathKinds, type SourceTrees } from '../package-owner.js';
export { restrictedChains, type ChainViolation } from '../restrictions-transitive.js';
export {
  cappedLayers, cappedTiers, chainBetween, relationBetween, restrictedImports, type CapViolation, type Decision,
  type LayerCap, type RelationRule, type RuleFile, type TierCap, type TierCapFinding, type TierCapReport,
  type Violation,
} from '../restrictions.js';
export { matchesGlob, scopeDirectory } from '../source-scope.js';
export { tierMoves, type TierCause, type TierMoves } from '../tier-moves.js';
export { TiersError, declaredTiers, parseTiers, tierLabel, tierOf, type TierPlace, type Tiers } from '../tiers.js';
