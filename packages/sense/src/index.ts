/**
 * `@variance-authority/sense` — the file graph, read off a disk.
 *
 * [`core/relate`](https://github.com/Variance-Authority/variance-authority/tree/main/packages/core/src/relate) holds the structure and answers the
 * questions; it performs no I/O and depends on nothing (ADR-0006). This is the
 * half that opens files: an `oxc` parse for the module record, a resolver for
 * turning a specifier into a path, and a walk that follows what it finds.
 *
 * It is separate because it is the expensive, replaceable half. A repository that
 * already computes this — `nx`, `turbo`, a bundler's own graph — can produce
 * `FileRecord`s from that instead, hand them to the same fold, and every question
 * downstream is answered identically.
 *
 * ## The one rule
 *
 * A file whose outgoing edges cannot all be enumerated says so: its record
 * names the reason, and a report on the scan names the file. An edge dropped in
 * silence does not produce a smaller answer, it produces a **wrong** one that
 * nobody can see. The graph does not stand in for the edge it could not read —
 * nothing is widened for it — because the recorded run sees the module load
 * whatever expression named it, and that is who answers for the edge.
 */

// compass: variance-authority.reach

export { refreshDependencyLexiconNative, queryDependencyLexiconNative, dependencyStackNative, describedWordsNative, nearOfNative, phraseOfNative, wordStemsNative } from './dependency-lexicon.js';

/**
 * Which languages this build reads, and every extension a scan will open.
 *
 * Published because *what was read* is a fact callers act on: a tool handed a
 * changed path has to know whether the graph was ever going to hold it, and the
 * alternative is a caller carrying its own extension list that drifts from this
 * one the first time a language is added.
 */
export { CODE_EXTENSIONS, LANGUAGES, READABLE, languageOf, grainOf, membersReadOf, readsMembers, type LanguageId } from './language.js';

/**
 * One module's component index, read off its tree: where each component it
 * declares is declared, for attribution to name `file:line`.
 */
export { indexDeclarations } from './declarations.js';

export {
  memoryParseCache,
  type Parsed,
  type ParseCache,
  type SourceSize,
} from './cache.js';
export type { SourceSymbol, SourceSymbolKind, SourceSymbolReach, TextSpan } from './harvest.js';

export {
  decidesResolution,
  treeShapeOf,
  type TreeShape,
} from './reuse.js';

export {
  readSourceRecords,
  sourceIndexPath,
} from './source-index.js';

export {
  publishedSources,
  readPublishedSources,
  sourcesWithin,
  updateSourceIndex,
  SourceIndexUnpublished,
  type IndexedFile,
  type PublishedSources,
  type PublishedSourcesOptions,
  type SourceFetch,
  type SourceFetched,
  type SourceUpdate,
  type SourceUpdateOptions,
} from './published.js';
export {
  carriedSourceIndex,
  type CarriedSourceIndex,
  fetchedSourceIndexPath,
  placeSourceIndex,
  SOURCE_INDEX_PIECE,
  sourceIndexChain,
  sourceIndexLayered,
  sourceIndexWrittenIn,
  type SourceIndexChain,
  type SourceIndexLayered,
} from './source-index-copy.js';
export { processAlive } from './process-alive.js';
export { publishedNames, readPublishedNames, type PublishedNames } from './published-names.js';
export { publishedTree, type PublishedTree } from './published-tree.js';
export { placesOf, stepped, type Progress } from './progress.js';
export { readySourceIndex } from './ready-index.js';
export { inIndexTurn, indexTurnPath, type IndexTurnHolder } from './index-turn.js';
export type { SourceIndexState } from './source-index-file.js';
export {
  joinedQuestionsRows,
  layerHelpStore,
  mergedQuestionsRows,
  openQuestionsStore,
  publishHelpStore,
  restampHelpStore,
  type JoinedQuestionsRows,
  type QuestionsStoreFile,
  type QuestionsStoreFiles,
} from './questions-store-files.js';
export { SOURCE_INDEX_VERSION } from './source-index-format.js';

export { firstParentChanges, firstParentChangesBetween, recentFixes, type CommitChange, type CommitChanges } from './commit-changes.js';
export { landedChanges, unheldBy, type LandedChanges, type LandedCut, type LandedRegion, type LandedRemoval, type LandedUnpaired } from './landed-changes.js';
export { changedAndNew, changedFiles, DIFF_UNDECORATED, GIT_PLAIN, gitRead, gitReading, untrackedFiles } from './git-plain.js';
export { newFileDiff, newFileShown } from './new-file-diff.js';
export { unmergedTouching, type TouchingChange, type TouchingPlace, type TouchingWork } from './unmerged-touching.js';
export { holdsCommit, unmergedChanges, unmergedWork, type ListedPullRequest, type PlannedPlace, type UnmergedChange, type UnmergedChanges, type UnmergedWork } from './unmerged-changes.js';
export type { FilesOnly, ProposalPlace, ProposalWords, Sharing, UnmergedPlace } from './unmerged-sharing.js';
export { classifyNames, type ClassifiedNames } from './classify-names.js';
export { classifiedAreas, type AreasAsked, type ClassifiedAreas, type RankedArea } from './classified-areas.js';
export { packageOwner, packagesHolding, pathKinds, type HoldingPackage, type PathKind, type PathKinds, type SourceTrees } from './package-owner.js';
export { isTestPath } from './test-path.js';
export { matchesGlob, scopeDirectory } from './source-scope.js';

export {
  packagesAround,
  dependenciesAround,
  orientAround,
  recordedCases,
  type AskedLine,
  type FileDeclaration,
  type FileDeclarations,
  type LineHeld,
  type LineHolder,
  type OrientLimits,
  type PackagesAround,
  type RecordedCases,
} from './orient.js';
export {
  type NativeCasesEntered as CasesEntered,
  type NativeOrientation as Orientation,
  type NativeExternalOrientation as ExternalOrientation,
  type NativeOrientFlow as OrientFlow,
  type NativeOrientFlows as OrientFlows,
  type NativeOrientPackage as OrientPackage,
  type NativeOrientShare as OrientShare,
} from './native-orient.js';
export { recordedCaseNames, recordedNames, type RecordedCaseName, type RecordedCaseNames } from './recorded-case-names.js';
export {
  fileCases,
  fileTimes,
  machinesBeside,
  machinesIn,
  recordedDurations,
  recordedPaths,
  recordedTimes,
  type MachineDurations,
  type MachinesBeside,
  type RecordedCaseDurations,
  type RecordedDurations,
  type TimedTestCase,
  type TimedTestFile,
} from './recorded-durations.js';
export { recordedTrace, type RecordedTrace, type TracedCase, type TracedFile, type TracedPhase } from './recorded-trace.js';
export { UNREPORTED, failedAttempt, recordedAttempts, recordedEnds, retriedIn, unpassedAttempt, type RecordedAttempts, type RanBothWays, type RecordedEnds, type RetriedCase } from './recorded-attempts.js';
export { recordedFailures, type RecordedFailure } from './recorded-failures.js';
export { recordedChecks, type RecordedChecks } from './recorded-checks.js';
export type { ChecksScope } from './test-selection/checks-record.js';
export { type DurationScope, type ScopeCounts } from './recorded-scope.js';
export { type RecordOrigin } from './test-selection/record-location.js';
export { cycleMoves, packageCycles, type CycleGone, type CycleMoves, type CycleNow, type PackageImport } from './package-cycles.js';
export { layerMoves, type LayerCause, type LayerHeld, type LayerMoves, type LayerPresence } from './layer-moves.js';
export { tierMoves, type TierCause, type TierMoves } from './tier-moves.js';
export { declaredTiers, parseTiers, tierLabel, tierOf, TiersError, type TierPlace, type Tiers } from './tiers.js';
export { parseTypescript, TypescriptError } from './typescript.js';
export { ConventionsError, parseConventions } from './conventions.js';
export { tsconfigUse, type TsconfigUse } from './typescript-use.js';
export {
  cappedLayers,
  cappedTiers,
  chainBetween,
  relationBetween,
  restrictedImports,
  type CapViolation,
  type Decision,
  type LayerCap,
  type RelationRule,
  type RuleFile,
  type TierCap,
  type TierCapFinding,
  type TierCapReport,
  type Violation,
} from './restrictions.js';
export { restrictedChains, type ChainViolation } from './restrictions-transitive.js';
export {
  codeMapPage,
  codeRoles,
  declaredRoles,
  fileCycles,
  layersMoving,
  layersWithout,
  packageLayers,
  nearestDirectories,
  packageFolders,
  prepareCodeMap,
  shippedFiles,
  type CodeMapRead,
  type FileCyclesAsk,
  type LayersWithoutAsk,
  type PreparedCodeMap,
  type RolesAsk,
} from './code-map.js';
export {
  type NativeOrientPackageLayer as PackageLayer,
  type NativeOrientLayers as PackageLayers,
  type NativeOrientMapAnswer as CodeMapAnswer,
  type NativeOrientMapMade as CodeMapMade,
  type NativeOrientMapPage as CodeMapPage,
  type NativeOrientMapPrepared as CodeMapPrepared,
  type NativeOrientMapRow as CodeMapRow,
  type NativeOrientMapShare as CodeMapShare,
  type NativeDeclaredRoleCheck as DeclaredRoleCheck,
  type NativeDeclaredRoleFinding as DeclaredRoleFinding,
  type NativeOrientShipped as ShippedFiles,
} from './native-orient.js';
export type { NativeOrientFileCycle as FileCycle, NativeOrientFileCycles as FileCycles } from './native-orient-cycles.js';
export type { NativeOrientCut as ImportCut, NativeOrientCutCycle as CutCycle, NativeOrientMoving as LayersMoving, NativeOrientWithout as LayersWithout } from './native-orient-without.js';
export type { NativeOrientRole as CodeRole, NativeOrientRoles as CodeRoles, NativeOrientRoute as CodeRoute, NativeOrientRoot as CodeRoot } from './native-orient-roles.js';
export { loadedUnprobed, modulePath } from './module-path.js';
export { checkoutListing, checkoutPath, commonDirectory, existedAt, existingAt, filesNamed, type CheckoutListing, type CheckoutPath } from './checkout-path.js';
export { passedAt, type PassedAt } from './passed-at.js';
export {
  caseBody,
  forksBetween,
  journeysAmong,
  casesReached,
  journeysAround,
  journeyMap,
  journeyMaps,
  journeysPath,
  linesThen,
  pathsThrough,
  prepareJourneys,
  testCompositions,
  testFileEntered,
  testGroups,
  testsRan,
  type SuiteJourneyMap,
  type JourneysAround,
  type PreparedJourneys,
  type SuiteTestComposition,
  type SuiteTestRan,
} from './journeys.js';
export {
  type NativeForksBetween as ForksBetween,
  type NativeJourneyBlock as JourneyBlock,
  type NativeJourneyCase as JourneyCase,
  type NativeJourneyEnd as JourneyEnd,
  type NativeJourneyFork as JourneyFork,
  type NativeJourneyFunction as JourneyFunction,
  type NativeJourneyMap as JourneyMap,
  type NativeJourneyMapBranch as JourneyMapBranch,
  type NativeJourneyMapFunction as JourneyMapFunction,
  type NativeJourneyMapPlace as JourneyMapPlace,
  type NativeJourneyPath as JourneyPath,
  type NativeJourneyPiece as JourneyPiece,
  type NativeJourneySide as JourneySide,
  type NativePathsThrough as PathsThrough,
  type NativeJourneysAmong as JourneysAmong,
  type NativeJourneysAnswer as JourneysAnswer,
  type NativeJourneysAsk as JourneysAsk,
  type NativeJourneysBlock as JourneysBlock,
  type NativeJourneysCall as JourneysCall,
  type NativeJourneysFile as JourneysFile,
  type NativeJourneysFlow as JourneysFlow,
  type NativeJourneysFlows as JourneysFlows,
  type NativeJourneysPlace as JourneysPlace,
  type NativeJourneysPlaced as JourneysPlaced,
  type NativeJourneysPrepared as JourneysPrepared,
  type NativeJourneysRegion as JourneysRegion,
  type NativeLinesThen as LinesThen,
  type NativeRanModule as RanModule,
  type NativeRanRegion as RanRegion,
  type NativeTestComposition as TestComposition,
  type NativeTestRan as TestRan,
} from './native-journeys.js';
export {
  type NativeJourneyPart as JourneyPart,
  type NativeCasesReached as CasesReached,
  type NativeTestFileEntered as TestFileEntered,
  type NativeTestGroup as TestGroup,
  type NativeTestGroups as TestGroups,
} from './native-test-groups.js';

export { gitDigests } from './tree.js';
export { seedPaths } from './files.js';
export { workingTreeChanges, type WorkingTreeChanges } from './working-tree-changes.js';
export {
  BINDING,
  declaredDescribedOf,
  declaredLooseOf,
  declaredOf,
  declaredTermsOf,
  nameTermsOf,
  type DeclaredName,
  type DeclaredNames,
  type DescribedFile,
} from './declared-names.js';
export {
  aliasesOf,
  declarationExported,
  declarationsOf,
  exportLine,
  encodeHelpStore,
  importersOf,
  namesFilterOf,
  readHelp,
  sourcePublicationIdentity,
  reusableHelpPublication,
  ripgrepNative,
  type Alias,
  type EncodedStore,
  type ExportedDeclaration,
  type Grepped,
  type HelpEncoded,
  type HelpPublish,
  type HelpEntry,
  type HelpReading,
  type ImportAsked,
  type NameHit,
  type NamesFound,
  type PublishOpening,
  type PublishPackage,
  type HelpStore,
  type StoreDeep,
  type StoreEntry,
  type StoreMeta,
  type StorePackage,
  type StoreUse,
} from './help-reading.js';
export { memberDeclarationsOf, membersOn, type ContainerMember, type MemberDeclarations, type MemberSite } from './help-members.js';
export { answerGaps, answerSymbol, answerUses, dispatchNotes, routesReached, type NameAnswer, type NameAsked } from './native-names.js';
export {
  openSourceTree,
  sourceTreeOf,
  type AreaLines,
  type CountedScopes,
  type FileSize,
  type ListedScope,
  type ScopeCount,
  type ScopedGrep,
  type ScopesToCount,
  type ScopeToList,
  type SizeSum,
  type SourceLink,
  type SourceTree,
  type SourceWalk,
} from './source-tree.js';
export {
  joinWalkedHelp,
  readmeMention,
  type Mention,
  type NameUse,
  type PublishedName,
  type ReachedDeclaration,
  type WalkedHelp,
} from './help-walked.js';

export {
  taintFile,
  taintRecords,
  taintTable,
  type ImportDiff,
  type Tainted,
  type Taint,
  type TaintOptions,
  type TaintSubject,
  type TaintTable,
} from './taint/index.js';
export { moduleCallsTaint, type ModuleCallsTaintOptions } from './taint/calls.js';
export { mayMock, mockTaint, type MockTaintOptions } from './taint/mocks.js';
export { runGraphOf, type RunGraphOptions } from './taint/graph.js';
export { shadowReach, type ShadowReach } from './taint/reach.js';
export { auditTaints, type TaintAuditOptions, type TaintDeviation, type TaintDeviationKind } from './taint/audit.js';
export { rarityNative, saturationNative } from './rarity.js';

export { asOneQuestion, questionIdentity } from './help-question.js';
export { physical } from './physical.js';
export { openWorkspace, readTexts, type CheckoutText, type WorkspaceCheckout, type WorkspaceMember } from './checkout-texts.js';
export type { CheckoutLook } from './native-checkout.js';
export { conditionDefinitions, type ConditionDefinition, type ConditionDefinitions } from './condition-definitions.js';
