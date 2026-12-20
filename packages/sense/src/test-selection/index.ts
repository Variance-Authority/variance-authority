import { readFile } from 'node:fs/promises';
import type { FileRecord } from '@variance-authority/core/relate';
import type { BlockKind } from '../instrument/index.js';
import type { FilePhases } from './reported-time.js';
import { journeyDivergences, type JourneyDivergence, type JourneyDivergenceOptions, type JourneyRegion } from './divergence.js';
import { decodeTestCoverage, encodeTestCoverage } from './format.js';
import { writeCoverageBytes } from './record-location.js';
import { withCaseSections, type CaseSections } from './case-record.js';
import { NO_BASE } from './record-base.js';
import type { SourceAudience, SourceAudienceTest, SourcePoint, SourceRegion } from './at-source.js';
import type { ImporterReason } from './importers.js';
import type { ExecutionNarrowing, ExecutionNarrowingOptions, SelectionCause, SelectionReason } from './narrowing.js';

export { deviationOfTests, distanceByExecution, narrowByExecution, selectTestFiles } from './file-readers.js';

export {
  coveringTests,
  coveringTestsInFile,
  ranWhileLoading,
  stoppedBefore,
  type CoveringOptions,
  type CoveringTest,
  type ExecutionBlock,
  type ExecutionCrossing,
  type ExecutionIndex,
  type ExecutionModule,
  type ExecutionTest,
  type SourceTestRange,
} from './reverse.js';
export { coveringChange, unheldLines, type CoveringChange, type CoveringChangeOptions, type CoveringRegion } from './covering-change.js';
export { type SourceTestTarget } from './source-target.js';
export { overwrittenIn, overwrittenOn, type OverwrittenOn } from './overwritten.js';
export { anyStopped } from './stopped.js';
export { unenteredSaid, whyUnentered, type Unentered, type UnenteredSaid } from './unentered.js';
export { blocksOfTarget, functionsUnder, innermostAt, lineGrain, marksLoadTime, regionsUnder } from './source-target.js';
export { NAME_BOUNDARY, NameGrammarError, nameIndex, parseNameGrammar, structuralParent } from './name-grammar.js';
export type { AxisStep, GrammarAxis, NameGrammar, NameIndex, NamedAxis, StructuralLink, StructuralName } from './name-grammar.js';
export { caseHeard, heardSplit, heldText, heldValues, readSplit, readsOf, rowOf, saidAcross, saidRow, valued, type CaseHeard, type CasePrecondition, type Misuse, type Said } from './case-said.js';
export { changeInRecord, changeReadOf, hunksByFile, placeAcross, placeInText, placeInTexts, type ChangeRead, type HeldLines, type Hunk, type Placement, writtenOf } from './placed.js';
export { joinedRecord, outermostOf, reachOf, regionRecord, stateOf, type RangeState, type Reach, type ReachRecord, type ReachedRegion } from './range-state.js';
export { areaOf, GROW_KINDS, growArea, growCounts, regionCaseFiles, type GrowArea, type GrowAreaOf, type GrowAsk, type GrowCounts, type GrowKind, type GrowMove, type GrowPackage, type GrowReading, type GrowRegion, type GrowRole, type GrowTest, type RegionEffects, type Unobserved } from './grow-area.js';
export { leftOutIn, leftOutOf, regionEffects, type LeftOutLines, type RecordOfRows } from './region-effects.js';
export { readGrowValues, storySnapshotDigest, type CaseName, type FunctionStates, type FunctionValues } from './grow-values-read.js';
export { framesOf } from './grow-rows.js';
export { scopeAnswer, scopePlan, type ScopeAnswer, type ScopeFunction } from './grow-scope.js';
export {
  enteredBy, growCallers, growCloses,
  type CaseEnds, type CaseOver, type ClaimedCase, type GrowBase, type GrowCallers, type GrowClaim, type GrowRejection, type GrowUnbased, type GrowUnplaced, type GrowVerdict,
} from './grow-closes.js';
export { declaredBehindFiles } from './declared.js';
export { dependsReaders, narrowByJourneys, type JourneyRead, type JourneySelectionOptions } from './execution-select.js';
export { ignoredBy, unmeasuredOf, type Route, type Unmeasured } from './route.js';
export { changeOfDiff, changeOfFiles, changeOfPaths, ignoredChange, withWholeFiles, type Change } from './change.js';
export { narrowByChangeFromView, narrowByExecutionFromView } from './select.js';
export {
  dependsReachFromView,
  graphReachFromView,
  importersFromView,
  readRowlessFromView,
  routesFromView,
  testsDeclaringFromView,
  testsEnteringFromView,
  testsLoadingFromView,
  type OperationAnswer,
} from './operations.js';
export { byRelations, PRECISION_STEPS, type Precision } from './precision.js';
export { importReferences, type FileReferences } from './references.js';
export { readJourneyChange, type JourneyReading, type JourneyReadingOptions } from './journey-reading.js';
export { rankDistillCauses, readDistillRecords, type DistillRecords } from './distill-native.js';
export {
  type NativeDistillCause,
  type NativeDistillFile,
  type NativeDistillRegion,
  type NativeDistillScope,
} from '../native-distill.js';
export { motionModulesOf, projectJourneyFile, readScope, selectJourneyFile, type JourneyProjection } from './journey-native.js';
export type { NativeMotionModules, NativeMotionSide } from '../native-journey.js';
export { absentText, commitLines, formatCoveringChange, lostText, noneStood, stoodText, unknownHere, unreachedText, type ChangingCommit, type CoveringChangeHeading, type Unreached } from './covering-change-text.js';
export { EXECUTION_FORMAT, decodeExecutionIndex, decodeExecutionTests, encodeExecutionIndex, isEncodedExecutionIndex } from './execution-format.js';
export { combineRecords } from './record-combine.js';
export { type NativeCombinedRecord as CombinedRecord, type NativeCombinedShard as CombinedShard } from '../native-record.js';
export { finalizeJestJourneys, pendingJourneyDirectory, stitchJourneyArtifacts, type JourneyArtifactResult } from './jest-journey-artifact.js';
export { aroundText, shareOf } from './case-times.js';
export { encodeAsSetExecutionIndex, journeyGaps, openSetColumns, type JourneyGaps } from './execution-set-format.js';
export { limitAcross, type SetColumns, type StringTable, type TestColumns } from './execution-set-columns.js';
export type { BlockKind, ExecutionNarrowing, ExecutionNarrowingOptions, ImporterReason, SelectionCause, SelectionReason };
export { readingLines, withEveryReading } from './reading-lines.js';
export { type FileReading } from './reading.js';
export { atDistance, distanceRange, groupByDistance, remaining, type DistanceGroup } from './at-distance.js';
export { distanceFromView, nearestFirst, preconditionDistance, type Bearing, type DistanceOptions, type TestDistance } from './distance.js';
export { testsReaching, testsReachingFromView, testFilesLoadingFromView, distanceToSource, distancesToSources } from './at-source.js';
export type { SourceAudience, SourceAudienceTest, SourcePoint, SourceRegion };
// The file list a selection will ask about, and its hunks' text, so a caller names
// the paths the selector names, not a second parse that disagrees at the edges.
export { changedLines, type LineRange } from './diff-lines.js';
export { hunksOf } from './patch.js';
// The other half of that wiring, for the ordinary case of a git checkout. It
// ships because the check is opt-in: a caller that does not know to pass
// `sourceAt` gets `stale` empty, which reads exactly like frames that agree.
export { blobsAt, readBlobsAt, readTextsAt, textAtRecording, textsAt } from './recorded-text.js';
export { keptDigests, keptTexts, type KeptTexts } from './kept-texts.js';
// A landing of shards reads the install each shard's own landing kept, and
// `select --ran-at` splits a side's change by the same files.
export { readByInstall, shardsInstall, shardsTexts, type KeptInstall, type ShardRuns } from './kept-install.js';
export { describeMachine, shardsMachines, type Machine } from './machine.js';
// A text cut as a seam records it, so rows written by hand stand where a
// landing that cuts the text again puts them.
export { sourceCut } from './coverage-rows.js';
export { sessionsAgainst, sessionSources, type NamedSession, type SessionFunction, type SessionMap, type SessionRead, type SessionScript, type SessionSource, type SessionState, type SessionsAgainst, type SessionsFile, type SessionsFunction, type SessionVerdict, type SourceRead, type V8Function, type V8Range } from './session.js';
export { runsAsBefore, type RunsAsBefore } from './runs-as-before.js';
export { kept, placed, selectedLines, type SuiteSelection, type SuiteTimes } from './suite-selection.js';
export { changeHops, handHops, type ChangeHops } from './change-hops.js';
export { decodeHandedSelection, encodeHandedSelection, type HandedSelection } from './handed-reading.js';
export { askedSelection, handedReadingFile, landingTimes, orderingTimes } from './selection-environment.js';
export { jestCacheDirectory } from './jest-cache-directory.js';
export { runOrder, type OrderAsked, type RunOrder } from './run-order.js';
export { shardArgument, shardOf, type ShardAsked, type ShardPart } from './shard-placement.js';
export { eitherFace, indexFaces, type Face, type Faces, type ReachThrough } from './faces.js';
export type { JourneyDivergence, JourneyDivergenceOptions, JourneyRegion };
export { journeyDivergences };
export {
  CACHE_CONFIG,
  cacheLayers,
  cacheRootFor,
  directoriesIn,
  layeredFiles,
  repositoryLayers,
  rootConfig,
  rootConfigOf,
  writesBase,
  type CacheLayers, type RootConfig,
} from './cache-layers.js';
export {
  FETCHED_MAINLINE,
  fetchStores,
  keptBehind,
  pinnedMainlines,
  pinnedRecord,
  lastFetchedMainline,
  layFetchedMainline,
  mainlineHanded, mainlineReadRoot,
  readFetchedMainline,
  writeFetchedMainline,
  type FetchedMainline, type LastFetched,
} from './mainline-layer.js';
export { repinOwnLayer, type Repin, type RepinRefusal } from './milestone-repin.js';
export { markCarriedOwnStates, readOwnLayer, recordOwnCases, recordOwnRun, snapshotTree, type OwnLayer, type OwnState, type Snapshot } from './own-layer.js';
export { prepareRecord } from './replaced-record.js';
export {
  cachedRecord, cachedSuite,
  nearestRecord,
  type PassedOver,
  readableTestCoverage,
  recordFileFor,
  seedTestCoverage,
  type Seeded,
  testCoverageFile,
  writeCoverageBytes,
  type RecordLocationOptions,
  type RecordOrigin,
} from './record-location.js';
export {
  CARRIERS,
  SUITE_KINDS,
  SuitesError,
  beforeIn,
  beforeOf,
  declaredSuites,
  onlySuite,
  parseBefore,
  parseSuites,
  type Carrier,
  type DeclaredSuite,
  type SuiteKind,
} from './suites.js';
export { defaultInclude } from './instrumented-modules.js';
// The join's cut of a module from its id, for a reader that holds ids and no record.
export { deriveModules } from './captured-modules.js';
export { declaredEntrypoints, parseEntrypoints, EntrypointsError, type Entrypoints } from './entrypoints.js';
export { repositoryRoot } from './repository-root.js';
export {
  PRUNE_REASONS,
  applyPrune,
  bytesUnder,
  counted,
  machineOwners,
  planPrune,
  pruneSelection,
  mib,
  prunedLine,
  pruneWhenDue,
  PRUNE_EVERY_MS,
  STORY_AGE_MS,
  UNMARKED_AGE_MS,
  type KeptEntry,
  type PruneEntry,
  type PruneOwners,
  type PrunePlan,
  type PruneReason,
  type Pruned,
  type UnremovedEntry,
} from './prune.js';
// A run laid over the record at a path: the columns of the file it is about to
// write over, carried, with this run's rows on top.
export { foreignProbes, layeredCoverage } from './format-layer.js';
export { recordBase, recordDigestAt } from './record-base.js';
// A snapshot read where it lies, for a caller asking several questions of one
// file and not wanting the seventy megabytes the answers do not touch. The
// file-taking queries below are this plus a `finally`.
export { askCoverageFile, isTestCoverageFile, openCoverageFile, recordedCommit, type CoverageFile } from './coverage-file.js';
export { openTestCoverage, type TestCoverageView } from './format-view.js';
// What a landing of shards reads of the record they combined into, and the coverage it lands.
export { landedCoverage, recordedRun, type RecordedRun } from './fold-landing.js';
export { BLOCK_KINDS, NO_BLOB, NO_DURATION, PHASE_NAMES } from './format-layout.js';
export type { FilePhases } from './reported-time.js';
export { timeBeforeCases } from './file-cost.js';
export { pool } from './pool.js';
export { findModules, sharedPreconditions, testsGovernedBy } from './lookup.js';
// The runs that wrote the case index and the snapshot, and what they were laid over.
// The lock every writer of a record takes, for a caller that lands one.
export { busyIndex, withIndexLock, type IndexLock } from './index-lock.js';
export { landCases, textsOf, type CaseLanding, type LaidRun, type LandedShard, type ModuleTexts } from './case-landing.js';
export { casesRan, lastCaseRunOf, type LastCaseRun } from './case-last-run.js';
export { casesCutApart, type IndexedCut } from './case-index-cut.js';
export { followRows, followRowsIn } from './case-cuts.js';
export { editsBetween, regionTouched, type Edit, type TextNames } from './region-edit.js';
export { caseIndexOf, caseSectionsAt, caseSectionsOf, keepsCases, keepsEyes, recordOfCases, recordStorageAt, recordedAttemptsAt, recordedCases, recordedEyesAt, recordedEyesOf, sharedRecord, withCaseSections, withoutCoverage, type CaseSections, type RecordStorage } from './case-record.js';
export { collectedRecord } from './collected-record.js';
export { type EyesSection, type ObservedEyes, type RecordedEyes } from './eyes-record.js';
export { attemptsKept } from './attempts-kept.js';
export { type ObservedAttempt, type RecordedAttempt } from './attempts-record.js';
export { rawRecord } from './raw-record.js';
export { RecordWithoutCoverage } from './format-validation.js';
export { commitRunsAfter, commitRunsFile, heldCommitRuns, landRun, namedCommits, readCommitRuns, writeCommitRuns, type CommitRuns, type RecordedTests, type StandingEntry } from './commit-runs.js';
export { commitRunsIn } from './commit-runs-text.js';
export { restateRecord } from './record-restate.js';
export { readJobWrites, type JobWrites } from './job-record.js';
export { recordJob, started, type JobRun } from './job-recording.js';
export { recordCargo, type CargoRun } from './cargo-recording.js';
export { recordPython, type PythonRun } from './python-recording.js';
export { serveBase } from '../janus/serve-base.js';
export type { ExtremeRefusal, ExtremeRegion } from '../janus/extreme.js';
export { protectionOf, type Protection, type ProtectionAsk } from '../janus/protection.js';
export { keptStrength, type KeptBreak, type KeptStrength } from '../janus/kept.js';
export { EXTREME, type ExtremePolicy, type Stop } from '../janus/extreme-policy.js';
export { askPerStand, readingFrom, standChange, standDiff, standsAt, wholeEntry, withoutFiles, type Git, type Stand, type StandAnswer, type StandQuestion, type StandReading } from './stands.js';
export { assumedOf, lastRunsOf, testPlaces, type CasesLastRan, type TestPlace } from './test-places.js';
export { ago, whatLanded, type WhatLanded } from './landings.js';
export { baseEdgesOf, undone, type BaseEdges, type ChangedText } from './base-edges.js';
export { driftChange, type DriftChange, type DriftSide, type NotCompared } from './drift-change.js';
export { driftFromWalk, type Drift, type DriftRow, type LoadedModule } from './drift.js';
export { ranOver, readsTheSnapshot, type HeldNames, type NotHeld, type RanOver, type RanOverEvidence } from './place-text.js';
export { caseMotion, type CaseMotion, type CaseMotionOptions, type MismatchedRow, type MovedRegion, type RegionMotion, type RegionMotionKind, type TestFileMotion } from './case-motion.js';
export {
  countCoverage,
  countCoverageByFile,
  coverageChange,
  textAsks,
  type CountedSuite,
  type CoverageCount,
  type FileChange,
  type KindOverlap,
  type RegionRun,
  type RegionTally,
  type RegionText,
  type RunOver,
  type SuiteChange,
  type SuiteCount,
} from './coverage-count.js';
export { coverageAtDistance, testHops, type CoverageAtDistance, type TestHops } from './coverage-distance.js';
export { earnedCoverage, type EarnedCount, type EarnedCoverage } from './coverage-earned.js';
export { coverageFanIn, type FanIn, type FanInFile, type FanInKind } from './coverage-fan-in.js';
export { coverageByOwner, NEAR_HOPS, withoutTests, type OwnedFile } from './coverage-owner.js';

/**
 * The lines of the source a region was written on, inclusive — or neither.
 *
 * A transform is free to write text nobody wrote: esbuild lowers a decorator by
 * prepending the helpers it calls, and the map it hands back gives them no
 * origin. Their regions are real — the build runs them and the probes count
 * them — but they are nowhere in the file a diff is written against. Absent is
 * the honest record: a line would be a place the region was never written,
 * and the narrowest phantom there decides what an edit to it selects.
 */
export type WrittenLines =
  | { readonly startLine: number; readonly endLine: number }
  | { readonly startLine?: never; readonly endLine?: never };

/**
 * One region of a module's row: where the region sits among its module's
 * regions, the source lines it was written on, if any, and the test files that
 * entered it.
 */
export type CoverageBlock = CoverageRegion & WrittenLines;

interface CoverageRegion {
  readonly ordinal: number;
  readonly kind: BlockKind;
  /** Ordinal of the enclosing arrival region; absent only on the module root. */
  readonly owner?: number;
  /** Identity of this region's source after child-region bodies are excluded. */
  readonly digest: string;
  readonly name: string;
  readonly path: string;
  /** False for a synthesized control-flow region with no source of its own. */
  readonly source: boolean;
  readonly testFiles: readonly string[];
  /**
   * The test files this region had already been entered for before their first
   * test ran: a consequence of loading the module, not of anything a test did.
   * A function here is a side effect of import, and a suite whose order can
   * change is a suite that will see it at different times. Absent when no file
   * had: every producer records the fact, so an empty list and no list say the
   * same thing.
   */
  readonly loadedBy?: readonly string[];
}

/** One module of a suite's record: its text's digest and the blocks it was cut into, each with the test files that entered it. */
export interface CoverageModule {
  readonly file: string;
  /**
   * Digest of the module's text as it is on disk: the text whose lines the
   * blocks are coordinates in, and what a later run compares against to know
   * whether those coordinates still hold.
   */
  readonly sourceDigest: string;
  /**
   * The git blob name of that same text, as the source index names a file: a
   * reader asks the index whether the tree still holds the text the blocks were
   * cut from. Absent where the row was recorded without one.
   */
  readonly sourceBlob?: string;
  /** False records module-level unknown evidence; consumers widen without consulting its blocks. */
  readonly instrumented: boolean;
  readonly blocks: readonly CoverageBlock[];
}

/** One named input whose identity is a precondition of a test observation. */
export interface CoveragePrecondition {
  /** A repository path or caller-owned domain name. */
  readonly name: string;
  readonly digest: string;
}

/** What one whole test-file observation can honestly claim. */
export interface CoverageTest {
  readonly file: string;
  /** False means this generation is an upper-bound contribution and cannot justify exclusion. */
  readonly complete: boolean;
  /** Test source, mocks, hooks, setup, configuration, and supplied knowledge. */
  readonly preconditions: readonly CoveragePrecondition[];
  /**
   * Milliseconds the runner reported for the file: Vitest's file result, Jest's
   * `perfStats.runtime`, Rstest's file duration. Nothing here times a test.
   * Absent when the runner reported none, and a snapshot stores it to the whole
   * millisecond.
   */
  readonly duration?: number;
  /**
   * Where the file's time went, phase by phase, as the runner timed it.
   * Absent when it reported none of them.
   */
  readonly phases?: FilePhases;
  /**
   * When the runner started the file, in milliseconds since the epoch: the
   * earliest start of its attempts, which is where a timeline places it.
   * Absent when the runner gave none; a snapshot stores it to the whole
   * millisecond.
   */
  readonly start?: number;
  /**
   * The worker lane the runner ran the file on, counted from 0: the lane of
   * the attempt `start` names. Absent when the runner gave none.
   */
  readonly lane?: number;
}

/**
 * The execution journal as a whole: every test the recording held, every module
 * it instrumented, and for each region of a module the tests that entered it.
 *
 * One presence bit per region and test is the entire record; what a run reads
 * off it — where two subjects parted, which subjects a diff reaches, the places
 * each subject entered — is derived from these lists and never written back.
 */
export interface TestCoverage {
  readonly version: 3;
  /** Probe recipe that produced every block and crossing in this snapshot. */
  readonly instrumentation: string;
  /**
   * The commit this snapshot was recorded at — its position in time and space,
   * and the ref a caller diffs against to learn what has changed since.
   *
   * Absent when the recording happened outside a checkout. An index that cannot
   * say where it is cannot be diffed against, so a caller holding one has no
   * grounds to narrow anything and runs the suite it would have run anyway.
   */
  readonly commit?: string;
  readonly tests: readonly CoverageTest[];
  readonly modules: readonly CoverageModule[];
}

export interface CodeExtent {
  readonly files: number;
  readonly loc: number;
}

export interface TestDeviation {
  readonly testFile: string;
  /**
   * Absent when the test, or a file its closure imports, is missing from Sense.
   * A file whose imports could not all be read counts with the edges it has.
   */
  readonly baseline?: CodeExtent;
  readonly slice: CodeExtent;
  readonly sensitivity?: number;
  readonly deviation?: number;
  readonly unknown?: readonly string[];
}

export interface VariationDeviation {
  /** Union of every test baseline. Absent if any baseline is indeterminate. */
  readonly baseline?: CodeExtent;
  /** Union of source lines entered by at least one test file. */
  readonly coverage: CodeExtent;
  readonly coverageRatio?: number;
  /** Arithmetic mean of per-test sensitivity. */
  readonly sensitivity?: number;
  readonly tests: readonly TestDeviation[];
}

export interface DeviationOptions {
  readonly root: string;
  /** Base Sense records including the test files and their product dependencies. */
  readonly records: readonly FileRecord[];
}

/**
 * Read one persisted coverage snapshot as the logical model above.
 *
 * The other two readers here answer a question and decode only what the answer
 * needed. This one decodes the whole snapshot, because the caller is asking
 * about the regions themselves — which blocks a module has, which of them a run
 * entered, and which test files entered them — rather than about a selection or
 * a ratio derived from them. That is the only way to ask it: the snapshot is a
 * binary artifact, and a consumer who cannot decode it cannot see the evidence
 * its own runs produced, only the two summaries this module chose to compute.
 *
 * It is the counterpart to {@link writeTestCoverage}.
 */
export async function readTestCoverage(file: string): Promise<TestCoverage> {
  return decodeTestCoverage(await readFile(file));
}

/** {@link readTestCoverage} for bytes already in hand, so a caller reading one record reads it once. */
export { decodeTestCoverage };

/** A run's coverage as the bytes of a record laid over nothing: the counterpart to {@link decodeTestCoverage}. */
export { encodeTestCoverage };

/**
 * Write one snapshot where readers will find it, whole or not at all.
 *
 * The counterpart to {@link readTestCoverage}: every seam that encodes a
 * snapshot from cases — the Vitest reporter, a journal transport draining a driven
 * page — lands its result through here; bytes already encoded, as a combine
 * writes, land through `writeCoverageBytes`. It is a rename
 * over a temporary file in the same directory, so a reader that opens the path
 * sees the previous snapshot or this one and never the bytes between; a
 * selector reading a half-written file would not fail, it would narrow on a
 * truncated record, and that is the one outcome a writer of this file must make
 * impossible.
 *
 * It does not lay. A caller landing a run over what was already recorded lays
 * it with {@link layeredCoverage} and writes the bytes; a caller installing a
 * baseline fetched from elsewhere writes it as it came. Which of those is wanted
 * is the caller's knowledge, and a writer that laid on its own would make the
 * second one impossible.
 *
 * `cases` are the case sections the record carries; none when not given. The
 * record names the one its run started from as `cases.base`, and as none when
 * not given, since what it writes was laid over nothing (`record-base.ts`).
 */
export async function writeTestCoverage(file: string, coverage: TestCoverage, cases: CaseSections = {}): Promise<void> {
  await writeCoverageBytes(file, withCaseSections(encodeTestCoverage(coverage), { base: Buffer.from(NO_BASE), ...cases }));
}

/**
 * Read the snapshot and answer which modules its observers crossed differently.
 *
 * The file reader beside {@link journeyDivergences}, which takes the decoded
 * snapshot. Callers that already hold one — a run that just wrote it — should
 * use that rather than paying for a second decode.
 */
export async function journeysApart(
  file: string,
  options: JourneyDivergenceOptions = {},
): Promise<readonly JourneyDivergence[]> {
  return journeyDivergences(await readTestCoverage(file), options);
}
