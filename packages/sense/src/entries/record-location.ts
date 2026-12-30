/**
 * `@variance-authority/sense/record-location` — where a suite keeps its record in this
 * checkout, and the layers a run writes over it.
 */

// compass: variance-authority.reach

export {
  CACHE_CONFIG, cacheLayers, directoriesIn, layeredFiles, repositoryLayers, rootConfig, rootConfigOf, writesBase,
  type CacheLayers, type RootConfig,
} from '../test-selection/cache-layers.js';
export {
  markCarriedOwnStates, readOwnLayer, recordOwnCases, recordOwnRun, selectionTree, snapshotTree, type OwnLayer, type OwnState,
  type Snapshot,
} from '../test-selection/own-layer.js';
export { writeCoverageBytes } from '../test-selection/record-bytes.js';
export {
  cachedRecord, cachedSuite, copiedRecord, recordFileFor, testCoverageFile, type RecordLocationOptions,
} from '../test-selection/record-location.js';
