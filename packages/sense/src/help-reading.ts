/**
 * The Help value's reading of the source index, held by the addon.
 *
 * On a large repository the value is mostly its export list — every export of
 * every file — and handing that list across as objects cost more than
 * everything done with it. So the reading keeps the list, and the path graph,
 * on the addon's side: JavaScript takes the uses it joins against the
 * documented surface, compares the list by its digest, and asks the reading to
 * publish. The search is encoded by the same code for a value JavaScript
 * already holds, which hands its list across once.
 */

// compass: variance-authority.report.agent-surface

import type { CheckoutLook } from './native-checkout.js';
import { native, nativeRefusal } from './addon.js';
import { onQuestionIndex, type OpenedIndex } from './help-question.js';
import type { NativeAsked, NativeImporters, NativeIndexedUsage } from './native-orient.js';
import type { ClassifiedAreas } from './classified-areas.js';
import type { ClassifiedNames } from './classify-names.js';
import type { DeclaredNames, NameTerms } from './declared-names.js';
import type { FileDeclarations } from './orient.js';
import { sourceIndexPath } from './source-index.js';
import type { NameAnswer, NameAsked } from './native-names.js';
import type { Mention, WalkedHelp } from './help-walked.js';
import { mocking, type SourceWalk } from './source-tree.js';
import type { JoinedQuestionsRows } from './questions-store-files.js';

/** One name the export list holds, as the store's encoder takes it. */
export type NamedExport = NativeIndexedUsage['exported'][number];

/** One place a name is used, its `through` laid flat: `Use`, and `Taken`'s `name` for an import by path. */
export interface StoreUse {
  readonly by: string;
  readonly at: string;
  readonly line: number;
  readonly type: boolean;
  readonly kind: string;
  readonly local?: string;
  /** `dynamic` or `namespace`; absent for a named import, and the three after it are then unread. */
  readonly through?: string;
  readonly throughLine: number;
  readonly throughDefault: boolean;
  readonly whole: boolean;
  readonly name?: string;
}

/**
 * `Entry`, with its uses as {@link StoreUse}, short of who uses it and how
 * often: a reader counts those off the sites.
 */
export interface StoreEntry {
  readonly name: string;
  readonly kind: string;
  readonly at: string;
  readonly declared: string;
  readonly line: number;
  readonly signature?: string;
  readonly doc?: string;
  readonly sites: readonly StoreUse[];
  readonly throughDefault: readonly StoreUse[];
  readonly mention?: { readonly at: string; readonly line: number; readonly text: string };
}

/** `Documented`, each opening with the specifier a search line prints for it. */
export interface StorePackage {
  readonly name: string;
  readonly entry: boolean;
  readonly openings: readonly {
    readonly subpath: string;
    readonly source: string;
    readonly spec: string;
    readonly entries: readonly StoreEntry[];
    readonly whole: readonly StoreUse[];
  }[];
}

/** `Deep`, with its names as {@link StoreUse}. */
export interface StoreDeep {
  readonly specifier: string;
  readonly by: string;
  readonly at: string;
  readonly line: number;
  readonly to?: string;
  readonly names: readonly StoreUse[];
}

/** A Help value but its export list, laid out as the store's encoder takes it. */
export interface HelpStore {
  readonly packages: readonly StorePackage[];
  readonly deep: readonly StoreDeep[];
  readonly byPath: readonly StoreDeep[];
  readonly unfollowed: readonly StoreDeep[];
  readonly unreadable: readonly string[];
}

/** The generation a store carries in its head, so it cannot describe another checkout. */
export interface StoreMeta {
  readonly root: string;
  readonly graphRoot: string;
  readonly graphDigest: string;
  readonly generatedAt: string;
  /** When the read behind the value began, before any of it was read. */
  readonly readStartedAt: string;
  readonly indexDigest?: string;
  readonly packagesDigest?: string;
}

/** A store's rows and its head, and the digest of the export list it was encoded from. */
export interface EncodedStore {
  readonly bytes: Uint8Array;
  readonly head: Uint8Array;
  readonly exported: string;
}

/** One opening the workspace publishes: its `<package> .<subpath>` key, and the repo-relative file its entry is read from. */
export interface HelpEntry {
  readonly key: string;
  readonly file: string;
}

/** One opening a package publishes: its subpath, its file relative to the value's root, and the specifier a search line prints for it. */
export interface PublishOpening {
  readonly subpath: string;
  readonly source: string;
  readonly spec: string;
}

/** One package the manifests publish, its openings in the order their entries were given to the reading. */
export interface PublishPackage {
  readonly name: string;
  readonly entry: boolean;
  readonly openings: readonly PublishOpening[];
}

/** What `HelpReading.publish` joins the reading with, and stamps the store with. */
export interface HelpPublish {
  readonly root: string;
  readonly graphRoot: string;
  readonly generatedAt: string;
  /** When the read behind the value began, before any of it was read. */
  readonly readStartedAt: string;
  /** Full-byte source manifest digest; absent for a value no published index describes. */
  readonly indexDigest?: string;
  /** Writer-proven identity used to reuse payloads while retaining raw-manifest provenance. */
  readonly sourceIdentity?: string;
  /** What the package manifests the value was joined against state, as the store keeps it. */
  readonly packagesDigest: string;
  /** The directory every recorded path is relative to, under which READMEs are read. */
  readonly readmeRoot: string;
  /** The manifests that did not read; the files the reading could not are added after them. */
  readonly unreadable: readonly string[];
  readonly packages: readonly PublishPackage[];
  /** The digest of the tree the caller publishes, when the reading drew none. */
  readonly graphDigest?: string;
  /**
   * What reading the manifests saw on disk — a text read, what is at a path, a directory's names, where a path
   * resolves — kept beside the READMEs, so a keep asks the disk the same rather than read the manifests.
   */
  readonly observed?: readonly CheckoutLook[];
  /** Where the store will be published: a small change since the rows standing there is encoded as a layer over them. */
  readonly over?: string;
}

/** The store's rows and head, and the tree's bytes when the reading drew it, under its digest. */
export interface HelpEncoded {
  readonly store: Uint8Array;
  readonly head: Uint8Array;
  readonly tree?: Uint8Array | null;
  readonly graphDigest: string;
  /** When `store` is a layer rather than rows: the digest of the rows at `over` it lies over, which `layerHelpStore` takes. */
  readonly base?: string | null;
}

/** The chain's answer for a Help value; nothing it holds crosses into JavaScript. */
export interface HelpReading {
  /**
   * The store's bytes and the tree's, once: the openings joined with the names
   * each hands out, their uses and what a README says of them, and encoded.
   * Throws with the first export whose declaration the reading cannot say: a
   * name nothing in its file binds, or one the file it leads to does not hand out.
   */
  publish(options: HelpPublish): Promise<HelpEncoded>;
}

/** One declaration of a member, `on` the interface, type alias or class that holds it. */
export interface MemberSite {
  readonly at: string;
  readonly line: number;
  /** The package of the file, or empty when no package holds it. */
  readonly by: string;
  readonly kind: 'source' | 'story' | 'test';
  /** The container's name, or `a type literal` or `a class` when it has none. */
  readonly on: string;
  /** The declared line, trimmed; absent when the record kept none. */
  readonly text?: string;
  /** The doc comment above the declaration, cut to its words; absent when it has none. */
  readonly doc?: string;
  /**
   * Every line that uses the member through a value whose type is written as
   * the container, by file in code units, then by line; absent for a
   * container with no name, which no line can write.
   */
  readonly uses?: readonly MemberUseSite[];
  /** The files that import its container and whose use lines are not read, in code units; empty when every importer's are. */
  readonly unread: readonly string[];
}

/** The declarations of a member by one name, and the extensions of the files the index holds. */
export interface MemberDeclarations {
  readonly sites: readonly MemberSite[];
  readonly extensions: readonly string[];
}

/** One member a container declares: its name, its line, and that line's text. */
export interface ContainerMember {
  readonly name: string;
  readonly line: number;
  /** The line as the read the index recorded saw it, its line end dropped; absent when the index kept none. */
  readonly text?: string | null;
}

/**
 * The declaration an export binds: the file that declares it, the name it has
 * there, its line and kind, and its head and doc comment as the index cuts
 * them, when the parser kept them.
 */
export interface ExportedDeclaration {
  readonly at: string;
  readonly name: string;
  readonly line: number;
  /** As the parser harvested it: `function`, `const`, … */
  readonly kind: string;
  readonly signature?: string | null;
  readonly doc?: string | null;
}

/** One line that uses a member, and how. */
export interface MemberUseSite {
  readonly at: string;
  readonly line: number;
  /** The package of the file, or empty when no package holds it. */
  readonly by: string;
  readonly kind: 'source' | 'story' | 'test';
  readonly how: 'destructure' | 'implement' | 'read' | 'write';
}

/** One import that binds a local name to an export of another name. */
export interface Alias {
  /** The importing file, and the line of its import statement. */
  readonly at: string;
  readonly line: number;
  /** The package of the importing file, or empty when no package holds it. */
  readonly by: string;
  readonly kind: 'source' | 'story' | 'test';
  /** The export name the binding takes, `default` for a default import. */
  readonly imported: string;
  /** The specifier as the importing file wrote it. */
  readonly specifier: string;
  /** The file the index resolved the specifier to, when it resolved. */
  readonly to?: string | null;
  readonly type: boolean;
}

export interface NativeHelp {
  /** The chain at `index`, read and checked once, for the readers below to share. */
  openIndex?(index: string): OpenedIndex;
  readHelp?(root: string, index: string, entries: HelpEntry[], published: string[], unentered: string[], declared: string[], drawn: boolean, tsconfig: string | boolean | null, code: string[]): Promise<HelpReading | null>;
  encodeHelpStore?(store: HelpStore, exported: NamedExport[], meta: StoreMeta | null): EncodedStore;
  publishHelpStore?(at: string, rows: Uint8Array, head: Uint8Array): string;
  restampHelpStore?(at: string, rows: string, generatedAt: string): Uint8Array | null;
  layerHelpStore?(at: string, base: string, layer: Uint8Array, head: Uint8Array): boolean;
  mergedHelpRows?(rows: Uint8Array, layer: Uint8Array): Uint8Array;
  joinedHelpRows?(rows: Uint8Array): JoinedQuestionsRows;
  sourcePublicationIdentity?(manifest: Uint8Array): string | null;
  reusableHelpPublication?(root: string, graphRoot: string, index: string, sourceIndex: string, manifest: string, source: string, packages: string): Promise<string | null>;
  joinWalkedHelp?(walked: WalkedHelp): Uint8Array;
  readmeMention?(root: string, at: string, name: string): Mention | null;
  importersOf?(root: string, index: OpenedIndex, asked: NativeAsked[][]): NativeImporters | null;
  namesFilterOf?(index: OpenedIndex, imports: ImportAsked[], declares: string[], readable: string[]): NamesFound | null;
  dispatchNotesOf?(index: OpenedIndex, file: string, shell: string | null): string[] | null;
  memberDeclarationsOf?(root: string, index: OpenedIndex, name: string): MemberDeclarations | null;
  membersOnOf?(index: OpenedIndex, file: string, on: string): ContainerMember[] | null;
  fileDeclarationsOf?(index: OpenedIndex, files: string[], budget: number): FileDeclarations[] | null;
  declarationExportedOf?(index: OpenedIndex, file: string, name: string): { readonly declaration?: ExportedDeclaration | null } | null;
  exportLineOf?(index: OpenedIndex, file: string, line: number): string | null;
  aliasesOf?(root: string, index: OpenedIndex, local: string): Alias[] | null;
  declaredOf?(root: string, index: OpenedIndex, query: string, containing: boolean, files: string[] | null): DeclaredNames | null;
  declaredDescribedOf?(root: string, index: OpenedIndex, query: string, stems: string[], files: string[] | null): DeclaredNames | null;
  declaredTermsOf?(index: OpenedIndex, files: string[] | null): string[] | null;
  nameTerms?(names: string[]): NameTerms;
  declaredLooseOf?(root: string, index: OpenedIndex, groups: string[][], files: string[] | null): DeclaredNames | null;
  classifyNames?(words: string[], cap: number, index: string, within: string): ClassifiedNames;
  classifyAreas?(root: string, query: string, terms: number[][], store: Uint8Array | null, index: string, within: string, scoped: boolean, from: SourceWalk | null, to: SourceWalk | null): ClassifiedAreas;
  answerSymbol?(root: string, index: OpenedIndex, store: Uint8Array, asked: NameAsked, layer: Uint8Array | null): NameAnswer | null;
  answerUses?(root: string, index: OpenedIndex, store: Uint8Array, asked: NameAsked, layer: Uint8Array | null): NameAnswer | null;
  answerGaps?(store: Uint8Array, layer: Uint8Array | null): string;
  /** ripgrep's matching lines of `files` under `root`, as columns; throws `ripgrep refused the pattern: …` for an invalid one. */
  ripgrep?(root: string, pattern: string, files: string[]): Grepped;
}

/** Every matching line, a column per field, and one complaint per file that could not be read. */
export interface Grepped {
  /** The position in the asked list of each hit's file. */
  readonly file: number[];
  readonly line: number[];
  readonly text: string[];
  readonly errors: string[];
}

/**
 * Every line of `files`, relative to `root`, that ripgrep's pattern matches, in
 * the order the files were asked. The search is ripgrep's own crates, linked
 * into the addon, so no `rg` is run.
 */
export function ripgrepNative(root: string, pattern: string, files: readonly string[]): Grepped {
  return entry('ripgrep')(root, pattern, [...files]);
}

/** The addon's `name`, or a refusal that says why the scanner cannot answer. */
export function entry<Name extends keyof NativeHelp>(name: Name): NonNullable<NativeHelp[Name]> {
  const scanner = native() as (NativeHelp & object) | undefined;
  const call = scanner?.[name];
  if (scanner === undefined || call === undefined) {
    throw new Error(`the Help value is read by the native scanner, and ${nativeRefusal() ?? `the scanner that loaded has no \`${name}\`; build it again`}`);
  }
  return (call as (...args: never[]) => unknown).bind(scanner) as NonNullable<NativeHelp[Name]>;
}

/** `read` over the index at `index` as the running question holds it, or as a question of its own. */
export function onIndex<T>(index: string, read: (opened: OpenedIndex) => T): T {
  return onQuestionIndex(index, () => entry('openIndex')(index), read);
}

/**
 * The reading of the index at `index` for the openings in `entries`, the
 * imports into the packages in `targets.published` that no entry opens, the
 * packages in `targets.unentered`, which declare no entry, and the specifiers
 * in `targets.declared`, which a manifest names whether or not the reading
 * could follow them; `null` when none was published. Entry keys and
 * `targets.declared` are `<package> .<subpath>` keys. Unless `drawn` is
 * `false`, for a caller that publishes a graph of its own, the reading draws
 * the graph too, carrying what each test loads for real beside its mocks,
 * resolved under the `tsconfig` the repository declares, as `mockTaint` joins them.
 */
export function readHelp(
  root: string,
  entries: readonly HelpEntry[],
  targets: { readonly published: Iterable<string>; readonly unentered: Iterable<string>; readonly declared: Iterable<string> },
  index: string = sourceIndexPath(root),
  drawn = true,
): Promise<HelpReading | null> {
  return entry('readHelp')(root, index, [...entries], [...targets.published], [...targets.unentered], [...targets.declared], drawn, ...mocking(root));
}

/** The store of `store` and `exported`, stamped with `meta` when it is published, and the digest of `exported`. */
export function encodeHelpStore(store: HelpStore, exported: readonly NamedExport[], meta?: StoreMeta): EncodedStore {
  return entry('encodeHelpStore')(store, [...exported], meta ?? null);
}

/** Identity of the source facts the manifest bytes `manifest` name, retained when a writer proves only metadata changed. */
export function sourcePublicationIdentity(manifest: Uint8Array): string | undefined {
  return entry('sourcePublicationIdentity')(manifest) ?? undefined;
}

/** Keep a proven equivalent publication and rebind its source-manifest provenance when needed. */
export async function reusableHelpPublication(root: string, graphRoot: string, index: string, sourceIndex: string, manifest: string, source: string, packages: string): Promise<string | undefined> {
  return await entry('reusableHelpPublication')(root, graphRoot, index, sourceIndex, manifest, source, packages) ?? undefined;
}

/**
 * Every import, by any file the index at `index` holds, of each asked name out
 * of the file asked with it, each group followed as one question and answered
 * in `groups`: `importers_of` in `native/src/help_publish.rs` says how.
 * `undefined` when no index was published; throws when it does not read.
 */
export function importersOf(
  root: string,
  asked: readonly (readonly NativeAsked[])[],
  index: string = sourceIndexPath(root),
): NativeImporters | undefined {
  return onIndex(index, (opened) => entry('importersOf')(root, opened, asked.map((group) => [...group]))) ?? undefined;
}

/** One `imports` set `discover` asks of the names: a module, and the name imported from it when one is asked. */
export interface ImportAsked {
  readonly spec: string;
  readonly name?: string;
}

/** One line that puts a file in a name set: an import says what and from where, a declaration its name. */
export interface NameHit {
  readonly file: string;
  readonly line: number;
  readonly name?: string;
  readonly from?: string;
  readonly local?: string;
  readonly through?: string;
}

/** Each asked set's lines, in the order asked, and the readable files whose names the index does not hold. */
export interface NamesFound {
  readonly imports: readonly (readonly NameHit[])[];
  readonly declares: readonly { readonly hits: readonly NameHit[]; readonly refused?: string }[];
  readonly unread: readonly string[];
}

/**
 * The files of the index at `index` that answer each of `discover`'s name sets
 * — `imports`, then `declares`, each a case-insensitive pattern — read in one
 * pass on the addon's side, so no file's names are built here; and the files
 * with an extension in `readable` whose names it does not hold. `undefined`
 * when there is no index.
 */
export function namesFilterOf(
  index: string,
  imports: readonly ImportAsked[],
  declares: readonly string[],
  readable: readonly string[],
): NamesFound | undefined {
  return onIndex(index, (opened) => entry('namesFilterOf')(opened, [...imports], [...declares], [...readable])) ?? undefined;
}

/**
 * Every declaration of a member named `name` the index at `index` records: a
 * property or method signature, a class method, property or accessor, or a
 * constructor parameter property, each on its interface, type alias or class.
 * The scan records them with each file's parse, for the languages
 * `readsMembers` names, so beside them are the distinct extensions of the
 * files the index holds, dot included, in code units, which `languageOf`
 * names. Ordered by file in code units, then by line; `undefined` when no
 * index was published. Throws when the index does not read.
 */
export function memberDeclarationsOf(root: string, name: string, index: string = sourceIndexPath(root)): MemberDeclarations | undefined {
  return onIndex(index, (opened) => entry('memberDeclarationsOf')(root, opened, name)) ?? undefined;
}

/**
 * Every member the interface, type alias or class named `on` declares in
 * `file`, repo-relative, by line, as the newest parse the index at `index`
 * holds of the file records them: a property or method signature, a class
 * method, property or accessor, or a constructor parameter property. A member
 * of a type literal inside the container is the literal's. `undefined` when no
 * index was published; throws when the index does not read.
 */
export function membersOn(root: string, file: string, on: string, index: string = sourceIndexPath(root)): readonly ContainerMember[] | undefined {
  return onIndex(index, (opened) => entry('membersOnOf')(opened, file, on)) ?? undefined;
}

/**
 * What each of `files` the source index holds declares at its top level, in the
 * order asked, each within `declarationLines` lines, from the chain the running
 * question opened: no listing of the tree is taken, so a checkout git cannot
 * list is answered, and no package or dependency walk is made. A file the index
 * does not hold is left out. `undefined` when no index was published; throws
 * when the index does not read.
 */
export function declarationsOf(root: string, files: readonly string[], declarationLines: number, index: string = sourceIndexPath(root)): readonly FileDeclarations[] | undefined {
  return onIndex(index, (opened) => entry('fileDeclarationsOf')(opened, [...files], declarationLines)) ?? undefined;
}

/**
 * The declaration the export `name` of `file`, repo-relative, binds: the
 * file's own, under its own name or another, or the one it passes on through
 * every `export … from` and every import a file exports again between
 * them, renamed or not and type-only or not, and through an `export *` when no
 * named export passes the name, as ECMAScript resolves an export: a file's own
 * export list first, then a named `export … from`, then its stars, none of
 * which passes `default`. `null` when the walk ends short of a declaration:
 * at a namespace (`export * as`, `import * as`), at a request that resolved
 * to no file of the checkout, at a file with no export list in the index that
 * does not declare the name, back at a file it passed through, or at stars that reach different declarations.
 * `undefined` when no index was published; throws when the index does not
 * read.
 */
export function declarationExported(root: string, file: string, name: string, index: string = sourceIndexPath(root)): ExportedDeclaration | null | undefined {
  const read = onIndex(index, (opened) => entry('declarationExportedOf')(opened, file, name));
  return read === null ? undefined : (read.declaration ?? null);
}

/**
 * The text of the line `line` of `file`, repo-relative, when the newest parse
 * the index at `index` holds of the file records an export on it: the line as
 * that read saw it, its line end dropped. `undefined` when it records none
 * there, kept no text of it, or no index was published. Throws when the index
 * does not read.
 */
export function exportLine(root: string, file: string, line: number, index: string = sourceIndexPath(root)): string | undefined {
  return onIndex(index, (opened) => entry('exportLineOf')(opened, file, line)) ?? undefined;
}

/**
 * Every import the index at `index` holds that binds `local` to an export of
 * another name — `import { stringReader as openStrings }` for `openStrings` —
 * ordered by the importing file in code units, then by line; `undefined` when
 * no index was published. The binding the parse recorded is what ties the two
 * names. A namespace import and a binding an `export … from` writes are left
 * out. Throws when the index does not read.
 */
export function aliasesOf(root: string, local: string, index: string = sourceIndexPath(root)): readonly Alias[] | undefined {
  return onIndex(index, (opened) => entry('aliasesOf')(root, opened, local)) ?? undefined;
}
