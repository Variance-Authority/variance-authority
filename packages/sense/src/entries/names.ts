/**
 * `@variance-authority/sense/names` — the names a repository declares: found,
 * classified, and who uses them.
 */

// compass: variance-authority.report.agent-surface

export { classifiedAreas, type AreasAsked, type ClassifiedAreas, type RankedArea } from '../classified-areas.js';
export { classifyNames, type ClassifiedNames } from '../classify-names.js';
export { conditionDefinitions, type ConditionDefinition, type ConditionDefinitions } from '../condition-definitions.js';
export {
  BINDING, askedNamesOf, declaredDescribedOf, declaredLooseOf, declaredOf, declaredTermsOf, nameTermsOf, type DeclaredName,
  type DeclaredNames, type DescribedFile,
} from '../declared-names.js';
export {
  dependencyStackNative, describedWordsNative, nearOfNative, phraseOfNative, queryDependencyLexiconNative,
  refreshDependencyLexiconNative, wordStemsNative,
} from '../dependency-lexicon.js';
export type { SourceSymbol, SourceSymbolKind, SourceSymbolReach, TextSpan } from '../harvest.js';
export {
  memberDeclarationsOf, membersOn, type ContainerMember, type MemberDeclarations, type MemberSite,
} from '../help-members.js';
export {
  aliasesOf, declarationExported, declarationsOf, encodeHelpStore, exportLine, importersOf, namesFilterOf,
  publishIndexHelp, readHelp, reusableHelpPublication, ripgrepNative, sourcePublicationIdentity, type Alias, type EncodedStore,
  type ExportedDeclaration, type Grepped, type HelpEncoded, type HelpEntry, type HelpPublish, type HelpReading,
  type HelpStore, type ImportAsked, type NameHit, type NamesFound, type PublishOpening, type PublishPackage,
  type StoreDeep, type StoreEntry, type StoreMeta, type StorePackage, type StoreUse,
} from '../help-reading.js';
export {
  joinWalkedHelp, readmeMention, type Mention, type NameUse, type PublishedName, type ReachedDeclaration,
  type WalkedHelp,
} from '../help-walked.js';
export {
  CODE_EXTENSIONS, LANGUAGES, READABLE, grainOf, languageOf, membersReadOf, readsMembers, type LanguageId,
} from '../language.js';
export {
  answerBarrels, answerGaps, answerSymbol, answerUses, dispatchNotes, routesReached, type BarrelsAsked, type NameAnswer,
  type NameAsked,
} from '../native-names.js';
export {
  joinedQuestionsRows, layerHelpStore, mergedQuestionsRows, openQuestionsStore, publishHelpStore, restampHelpStore,
  type JoinedQuestionsRows, type QuestionsStoreFile, type QuestionsStoreFiles,
} from '../questions-store-files.js';
