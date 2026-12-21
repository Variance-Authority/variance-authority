/**
 * `@variance-authority/sense/raw-record` — a record unpacked for a reader without
 * zstd, and combined records as the addon returns them.
 */

// compass: variance-authority.reach

export type { NativeCombinedRecord as CombinedRecord, NativeCombinedShard as CombinedShard } from '../native-record.js';
export { rawRecord } from '../test-selection/raw-record.js';
