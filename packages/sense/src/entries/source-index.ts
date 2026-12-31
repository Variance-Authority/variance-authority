/**
 * `@variance-authority/sense/source-index` — the source index: reading a repository's
 * files into records, and copying, sharing and locking what was read.
 *
 * [`core/relate`](https://github.com/Variance-Authority/variance-authority/tree/main/packages/core/src/relate)
 * holds the graph and answers the questions; it performs no I/O (ADR-0006). This
 * is the half that opens files. A repository that already computes its graph —
 * `nx`, `turbo`, a bundler's own — hands that fold its own `FileRecord`s instead,
 * and every question downstream is answered identically.
 *
 * ## The one rule
 *
 * A file whose outgoing edges cannot all be enumerated says so: its record
 * names the reason, and a report on the scan names the file. An edge dropped in
 * silence does not produce a smaller answer, it produces a **wrong** one that
 * nobody can see. Nothing is widened for the edge it could not read, because
 * the recorded run sees the module load whatever expression named it, and that
 * is who answers for the edge.
 */

// compass: variance-authority.reach

export { memoryParseCache, type ParseCache, type Parsed, type SourceSize } from '../cache.js';
export { seedPaths } from '../files.js';
export { daemonCaughtUp, daemonPlaces, daemonRuns, filesSeen, gitState, indexReads, ruledFolder, snapshotLine, watchmanMoved, watchmanSettled, watchQuestions, watchTree, type DaemonPlaces, type GitState, type Question, type TreeTold, type TreeWatch, type WatchmanMoved } from '../index-daemon.js';
export { makeCacheFolder } from '../cache-folder.js';
export { holdFile, inIndexTurn, indexTurnPath, type HeldFile, type IndexTurnHolder } from '../index-turn.js';
export { processAlive } from '../process-alive.js';
export { readySourceIndex } from '../ready-index.js';
export { decidesResolution, treeShapeOf, type TreeShape } from '../reuse.js';
export {
  SOURCE_INDEX_PIECE, carriedSourceIndex, fetchedSourceIndexPath, placeSourceIndex, sourceIndexChain,
  sourceIndexLayered, sourceIndexWrittenIn, type CarriedSourceIndex, type SourceIndexChain, type SourceIndexLayered,
} from '../source-index-copy.js';
export type { SourceIndexState } from '../source-index-file.js';
export { SOURCE_INDEX_VERSION } from '../source-index-format.js';
export { readSourceRecords, sourceIndexPath } from '../source-index.js';
export {
  openSourceTree, sourceTreeOf, type AreaLines, type CountedScopes, type FileSize, type ListedScope, type ScopeCount,
  type ScopeToList, type ScopedGrep, type ScopesToCount, type SizeSum, type SourceLink, type SourceTree,
  type SourceWalk,
} from '../source-tree.js';
export { gitDigests } from '../tree.js';
