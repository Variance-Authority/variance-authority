/**
 * `@variance-authority/sense/mainline` — the mainline's record: which one is nearest,
 * how it is fetched, seeded and pinned, and the install it was made under.
 */

// compass: variance-authority.reach

export { baseEdgesOf, undone, type BaseEdges, type ChangedText } from '../test-selection/base-edges.js';
export {
  readByInstall, shardsInstall, shardsTexts, type KeptInstall, type ShardRuns,
} from '../test-selection/kept-install.js';
export {
  FETCHED_MAINLINE, fetchStores, keptBehind, lastFetchedMainline, layFetchedMainline, mainlineHanded,
  mainlineReadRoot, pinnedMainlines, pinnedRecord, readFetchedMainline, writeFetchedMainline, type FetchedMainline,
  type LastFetched,
} from '../test-selection/mainline-layer.js';
export { nearestRecord, readableTestCoverage, readsHanded, type RecordOrigin } from '../test-selection/nearest-record.js';
export { prepareRecord } from '../test-selection/replaced-record.js';
export { seedTestCoverage, type PassedOver, type Seeded } from '../test-selection/seed-record.js';
