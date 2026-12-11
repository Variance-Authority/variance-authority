/**
 * What the native scanner's orientation calls take and answer: the packages a
 * handful of files belong to, the names that pass between those packages and
 * every other one, and the recorded cases that ran each file.
 *
 * Declared apart from `native.ts` for the reason `native-journey.ts` is: the
 * scanner's contract is long, and each family of calls is read on its own.
 * `native/src/package_graph.rs` and `native/src/journey_query.rs` say how the
 * numbers are made.
 */

/**
 * One name another package takes. Its share is of every use the package
 * exporting it gets from outside, so it says what part of that package the
 * name is, whichever side it is printed on.
 */
export interface NativeOrientShare {
  readonly name: string;
  readonly share: number;
  /** The uses behind `share`, and the total they are over. */
  readonly uses: number;
  readonly of: number;
}

/** One other package on one side of an asked package, largest share first. */
export interface NativeOrientFlow {
  /** The other package; absent for files no named manifest sits above. */
  readonly package?: string | null;
  readonly directory?: string | null;
  /** Of the side's uses. */
  readonly share: number;
  /** The uses behind `share`. */
  readonly uses: number;
  readonly names: readonly NativeOrientShare[];
  /** Names past the limit. */
  readonly moreNames: number;
}

/** One side of an asked package: what it takes, or what is taken from it. */
export interface NativeOrientFlows {
  readonly rows: readonly NativeOrientFlow[];
  /** Packages past the limit, and their share together. */
  readonly more: number;
  readonly moreShare: number;
  /** One unit is one file importing one name across the package's edge. */
  readonly units: number;
  /** Importing files on this side whose parse the index does not hold, so their names are in no total. */
  readonly unread: number;
}

/** One package an asked file is in: what it imports from other packages, and what they import from it. */
export interface NativeOrientPackage {
  readonly package: string;
  /** The manifest's directory from the root; empty for the root's own manifest. */
  readonly directory: string;
  /** How many of its files the index holds a record for; with none, neither side was read. */
  readonly indexed: number;
  readonly takes: NativeOrientFlows;
  readonly taken: NativeOrientFlows;
}

/**
 * The package graph around a handful of asked files, folded from one source
 * index: which package each file is in, and for each of those packages the
 * names that cross its edge in both directions, as shares of that side.
 *
 * The state of the index is part of the answer, because a share read from an
 * index with stale or unread records is a share of what was read, and the
 * reader has to be told how much that is.
 */
export interface NativeOrientation {
  /**
   * Each asked file's package, in the order asked; both fields absent when none.
   * `indexed` says whether the index holds a record for the file, which is what
   * makes it a start point a question with `--from` can walk imports from.
   */
  readonly owners: readonly {
    readonly package?: string | null;
    readonly directory?: string | null;
    readonly indexed: boolean;
  }[];
  /** The distinct packages of the asked files, in the order first asked. */
  readonly packages: readonly NativeOrientPackage[];
  /** Records the folded index holds. */
  readonly records: number;
  /** Records whose file is gone or whose text changed since the index was published. */
  readonly stale: number;
  /**
   * Records the answer reads — into or out of an asked package, or into a
   * package one takes from — whose parse the index does not hold, so their
   * names are not counted.
   */
  readonly unread: number;
  /** Segments past the first one that failed its digest. */
  readonly dropped: number;
}

/** One external request read from a source-index parse, along a local import path from an asked file. */
export interface NativeExternalSite {
  readonly file: string;
  readonly line: number;
  readonly specifier: string;
  readonly kind: string;
  readonly names: readonly string[];
  readonly distance: number;
}

/** One package requested by source reached from an asked file. */
export interface NativeExternalDependency {
  readonly package: string;
  readonly imports: number;
  readonly files: number;
  readonly sites: readonly NativeExternalSite[];
  readonly moreSites: number;
  readonly declaredIn: readonly string[];
}

/** External requests and the limits of what the published index could answer. */
export interface NativeExternalOrientation {
  readonly dependencies: readonly NativeExternalDependency[];
  readonly more: number;
  readonly reached: number;
  readonly unread: number;
  readonly stale: number;
  readonly missing: readonly string[];
  readonly declaredOnly: readonly string[];
  readonly moreDeclaredOnly: number;
  readonly dropped: number;
}

/** One asked file's row in a recording. */
export interface NativeCasesEntered {
  readonly file: string;
  /** Recorded cases that entered any region of the file; absent when the recording has no row for it. */
  readonly cases?: number | null;
  /**
   * Whether a region of the file ran while its module evaluated. The recording
   * credits that to no case; the cases whose files import the module ran it,
   * and `loaders` counts them. Absent with no row.
   */
  readonly loaded?: boolean | null;
  /**
   * How many of `cases` are there because their test file imports this one,
   * over the source index. Absent when the file did not run while its module
   * evaluated, and when it did but the index could not name its importers, so
   * `cases` is then only the cases that entered it.
   */
  readonly loaders?: number | null;
  /** The first of those cases, in code-unit order of test file and then name. */
  readonly titles: readonly { readonly file: string; readonly name: string }[];
  /** Recorded cases the file declares, when it is a test file the recording ran; absent when it declares none. */
  readonly declared?: number | null;
  /** The first of their names, in code-unit order. */
  readonly declaredNames: readonly string[];
}

/** One package's place in the dependency layers of a kept code map. */
export interface NativeOrientPackageLayer {
  /** The innermost area whose page lists it; absent for a package only the top page lists. */
  readonly area?: { readonly id: string; readonly name: string } | null;
  readonly package: string;
  readonly directory: string;
  /** One more than the highest layer among the packages it takes; one that takes nothing is layer 1. */
  readonly layer: number;
  /** The packages it imports from, in code-unit order. */
  readonly takes: readonly string[];
  /**
   * Effective lines over every sized file its entries load, its own
   * included, through every edge but a type-only one. A lower bound when
   * `unsizedFiles` is above 0.
   */
  readonly lines: number;
  /** Effective lines in the files of its own that its entries load. */
  readonly own: number;
  /** Files summed into `lines`. */
  readonly files: number;
  /** Files and unresolved requests the closure reached and could not size. */
  readonly unsizedFiles: number;
  /**
   * Its manifest's `exports`, `main`, `module` and `bin` name none of its
   * files, so what it ships starts at the files its own code never imports.
   */
  readonly undeclared: boolean;
}

/** The files the code map read as shipped: every counted file not on the tests' side. */
export interface NativeOrientShipped {
  /** Whether the lists were read from the index as it stands now. */
  readonly current: boolean;
  /** In code-unit order. */
  readonly files: readonly string[];
  /**
   * The files on the tests' side that a story or an example shows, in code-unit
   * order; absent from a list kept before they were read, which is not current.
   */
  readonly catalogued?: readonly string[];
}

/** The patterns the root config's `entrypoints` declares under one directory, as the fold reads them. */
export interface NativeOrientEntrypoint {
  readonly directory: string;
  readonly patterns: readonly string[];
}

/** A root the roles walk from: `OrientRoot` in the addon. */
export interface NativeOrientRoot {
  /** The package's name, or `directory: pattern` for one `entrypoints` declares. */
  readonly name: string;
  /** Who declared it, or `graph` for one computed from what its package never imports. */
  readonly from: 'manifest' | 'config' | 'graph';
  /** The files it starts at. */
  readonly starts: number;
  /** The files asked about that it reaches, itself included. */
  readonly files: number;
}

/** What each counted file is for, read from the code map's state: `orient_roles` in the addon. */
export interface NativeOrientRoles {
  /** Whether the roles were derived from the index as it stands now. */
  readonly current: boolean;
  /** The counted files under the directory asked. */
  readonly files: number;
  readonly counts: readonly { readonly role: NativeOrientRole; readonly files: number }[];
  /** The roots that reach a file under the directory asked, most files first. */
  readonly roots: readonly NativeOrientRoot[];
  /** Every loose end under the directory asked. */
  readonly loose: number;
  /** The loose ends of the page asked, in code-unit order of path. */
  readonly looseEnds: readonly { readonly path: string; readonly folder: string; readonly importers: readonly string[] }[];
  /** Each file asked about; `role` absent for one the map does not count. */
  readonly asked: readonly { readonly path: string; readonly role?: NativeOrientRole | null; readonly roots: readonly string[] }[];
}

/** What a counted file is for. */
export type NativeOrientRole = 'production' | 'test' | 'support' | 'loose end';

/** A role a doc declares that the graph contradicts: `check_declared_roles` in the addon. */
export interface NativeDeclaredRoleFinding {
  /**
   * `contradiction`: one doc declares both roles. `test-only-shipped`: a
   * shipped file runs a `@testOnly` name. `production-unshipped`: a
   * `@production` name is in a file only tests reach.
   */
  readonly kind: 'contradiction' | 'test-only-shipped' | 'production-unshipped';
  /** The declaring file, or for a test-only use the shipped file using it. */
  readonly file: string;
  readonly line: number;
  readonly name: string;
  /** Where a used test-only name is declared. */
  readonly declared?: string | null;
  readonly declaredLine: number;
}

/** The declared roles in an index, checked against the shipped list kept beside it. */
export interface NativeDeclaredRoleCheck {
  /** How many exports a doc declares a role for. */
  readonly declared: number;
  /**
   * Whether a shipped list is kept beside the index and was read from it as it
   * stands now; without one, only a doc contradicting itself was checked.
   */
  readonly current: boolean;
  /** In code-unit order of file, then line. */
  readonly findings: readonly NativeDeclaredRoleFinding[];
}

/** Every package's layer from the map kept beside an index. */
export interface NativeOrientLayers {
  /** The source-index manifest this map was folded from; absent in an older addon. */
  readonly indexDigest?: string;
  /** Whether the map was folded from the index as it stands now. */
  readonly current: boolean;
  /** Absent when there was nothing to fold, and `unmade` says why. */
  readonly packages?: readonly NativeOrientPackageLayer[] | null;
  readonly unmade?: string | null;
}

/** The code map as folded, or as kept when nothing it is folded from moved. */
export interface NativeOrientMapMade {
  readonly packages: number;
  readonly areas: number;
  /** How many areas deep the deepest package sits. */
  readonly levels: number;
  /** Dependency layers: 1 takes nothing, and each layer takes only from those below it. */
  readonly layers: number;
  /**
   * Counted files whose requests could not be read against their parse. Their
   * edges are on the map; the names they take are not, and a request the index
   * left unresolved is not answered by its bare specifier.
   */
  readonly unread: number;
}

/** What preparing the code map made of the checkout. */
export interface NativeOrientMapPrepared {
  /** Absent when no map was folded, and `unmade` says why. */
  readonly map?: NativeOrientMapMade | null;
  /** Why no map was folded, as a clause: `the root's is the only named manifest`, `no manifest names a package`, or `the source index holds no file records`. */
  readonly unmade?: string | null;
  /** Git could not list the checkout: the files are the ones the index holds, and the manifests the ones found beside them. */
  readonly walked: boolean;
  /** Git listed the checkout but could not say which files are generated or vendored, so none were set aside. */
  readonly unmarked: boolean;
  /** No scan's listing was carried to the map, so git listed the checkout again for it. */
  readonly relisted: boolean;
  /** Every file and manifest the map reads holds what its fold read, so it was kept and nothing was folded: the index moved, if at all, only in files that read as they did. */
  readonly kept: boolean;
  /** When the map was updated from the files and manifests that moved, the packages whose table was derived again; absent when it was kept or folded whole. */
  readonly derived?: number | null;
  /** When the map was updated, the pages that came out other than they were. */
  readonly changed?: number | null;
  /** When the map was updated, the files beside the index written again, joined: of `map`, `shipped list`, `state`, `basis` and `head`, in that order. The map is one file, so a page that changed rewrites it whole. */
  readonly rewritten?: string | null;
  /** When an update from what moved was refused and the map folded whole, why, as a clause: `a .gitattributes moved`. */
  readonly refused?: string | null;
  /** The line `variance index` prints for this map. */
  readonly line: string;
}

/** A package or an area on one row, and how many importing files the share counts. */
export interface NativeOrientMapShare {
  readonly name: string;
  readonly files: number;
}

/** One area on a page of the code map. */
export interface NativeOrientMapRow {
  /** `1`, `4.1`: its place among its siblings, largest first, under its parent's. */
  readonly id: string;
  readonly name: string;
  readonly packages: number;
  /** Source files, not the tests' side. */
  readonly files: number;
  readonly low: number;
  readonly high: number;
  readonly median: number;
  /** Files outside the area importing into it, and the packages the first of them land on. */
  readonly incoming: number;
  readonly front: readonly NativeOrientMapShare[];
  /** Packages past the front. */
  readonly more: number;
  /** Files of the area importing out of it, and the two areas most of them land in. */
  readonly outgoing: number;
  readonly uses: readonly NativeOrientMapShare[];
}

/** One page of the code map: the top of the checkout, or one area. */
export interface NativeOrientMapPage {
  /** Empty for the top page. */
  readonly id: string;
  readonly name: string;
  readonly packages: number;
  readonly files: number;
  readonly low: number;
  readonly high: number;
  /** Packages on this page that none of its areas took. */
  readonly alone: number;
  readonly rows: readonly NativeOrientMapRow[];
  /** The packages no area inside this one took, listed after the rows: all of them in an area with no areas inside it. */
  readonly list: readonly string[];
}

/**
 * One page of the code map, as the addon read it back: the page asked for, the
 * dependency layers of the whole map, and whether the map was folded from the
 * source index as it stands now.
 */
export interface NativeOrientMapAnswer {
  /** Whether the map was folded from the source index as it stands now. */
  readonly current: boolean;
  /** Absent when there was nothing to fold, and `unmade` says why. */
  readonly layers?: number | null;
  /** Absent when the map has no area by the id asked. */
  readonly page?: NativeOrientMapPage | null;
  /** Why no map was folded from this index, as a clause `NativeOrientMapPrepared.unmade` names. */
  readonly unmade?: string | null;
}

/** The code-map call on a git listing the addon holds. */
export interface NativeOrientMapListing {
  /**
   * Fold the source index at `index` into the code map, carrying this listing rather than asking git again,
   * resolving under the `tsconfig` the scan did; `null` when there is no index.
   * `workspaces` is whether the root declares workspaces, which keeps it off the map.
   */
  prepareOrientMap?(root: string, index: string, workspaces: boolean, tsconfig?: string | false, entrypoints?: readonly NativeOrientEntrypoint[]): Promise<NativeOrientMapPrepared | null>;
}

/** The addon's code-map calls, kept apart from the scanner's other calls. */
export interface NativeOrientMaps {
  /**
   * Fold the source index at `index` into the code map kept beside it, with no
   * scan's listing to carry: git lists the checkout for the map. `scanned` is a
   * scan that ran and git could not list, so none is asked for. `null` when
   * there is no index. `workspaces` is whether the root declares workspaces, which
   * keeps it off the map. `tsconfig` is the one the scan that built the index resolved under;
   * `entrypoints` what the root config declares, where the roots no manifest offers start.
   */
  prepareOrientMap?(
    root: string,
    index: string,
    scanned: boolean | null | undefined,
    workspaces: boolean,
    tsconfig?: string | false,
    entrypoints?: readonly NativeOrientEntrypoint[],
  ): Promise<NativeOrientMapPrepared | null>;
  /** One page of the code map kept beside the index at `index`, the top one without `area`; `null` when none is kept, or one of a format this reader does not know. */
  orientMapPage?(index: string, area?: string | null): NativeOrientMapAnswer | null;
  orientLayers?(index: string): NativeOrientLayers | null;
  /** The shipped files kept beside the index at `index`; `null` when none are kept. */
  orientShipped?(index: string): NativeOrientShipped | null;
  /** The roles of the files under `from` kept beside the index at `index`, with the loose ends from `offset`, `limit` of them; `null` when none are kept. */
  orientRoles?(index: string, from: string | null, files: readonly string[] | null, limit: number, offset: number): NativeOrientRoles | null;
  /** The declared roles in the index at `index`, checked against the shipped files kept beside it; `null` when either is missing. */
  checkDeclaredRoles?(index: string): Promise<NativeDeclaredRoleCheck | null>;
}

/** The addon's dependency-lexicon calls, kept apart from the scanner's other calls. */
export interface NativeDependencyLexicon {
  /** Refresh all installed third-party public declarations on the Rust side, resolving under `tsconfig` as the scan did. */
  refreshDependencyLexicon(root: string, index: string, path: string, sites: string, tsconfig?: string | false): Promise<{
    readonly path: string; readonly sites: string; readonly packages: number; readonly entrypoints: number;
    readonly reused: number; readonly unavailable: number; readonly unresolved?: number;
    /** The source files whose requests this refresh recorded. */
    readonly appended: number;
    /** The requests file was written whole, because its base or the names a request is internal to moved. */
    readonly rebuilt: boolean;
    /** The edited manifests whose stamps the catalogue was written again with, every row kept; 0 when none was. */
    readonly restamped: number;
    /** What became of the catalogue: left alone, kept as it was, kept under new stamps, or made again. */
    readonly outcome: 'unchanged' | 'kept' | 'restamped' | 'made';
    /** The line `variance index` prints for this refresh, saying what became of the catalogue. */
    readonly line: string;
  }>;
  queryDependencyLexicon(path: string, sites: string, query: string, files: string[] | null,
    exact: boolean, packageName: string | null, limit: number): string | null;
  dependencyStack(path: string, sites: string, files: string[], offset: number, limit: number): string | null;
  /** A question's distinct stems as `[stem, word]`, split the way package descriptions are. */
  describedWords(query: string): [string, string][];
  /** Per text, how many of the adjacent stem pairs of `query` it writes at the distance the question puts them. */
  nearOf(query: string, texts: string[]): number[];
  /** Per text, the first paragraph writing the whole of `query`'s stems in order; null when none does. */
  phraseOf(query: string, texts: string[]): (number | null)[];
  /** Each word's stem, in order. */
  wordStems(words: string[]): string[];
}

/** What the published index records of imports and exports, read by `readHelp`. */
export interface NativeIndexedUsage {
  exported: { name: string; at: string; by: string; line: number; type: boolean; kind: 'story' | 'test' | 'source'; doc?: string }[];
  /** Imports of a file past every specifier its package declares. */
  deep: NativeByPath[];
  /** Imports of a file of a package that declares no entry. */
  byPath: NativeByPath[];
  /** Imports of a specifier a published manifest declares, which the reading could not follow to a source file. */
  unfollowed: NativeByPath[];
  unreadable: string[];
  names: NativeNameUse[];
}

/** One name taken through an import, keyed by the requested `<package> <subpath>`. */
export interface NativeNameUse {
  key: string;
  name: string;
  /** The name the importing file binds it to, or passes it on as, when its binding renames it with `as`. */
  local?: string | null;
  by: string;
  at: string;
  line: number;
  type: boolean;
  kind: 'story' | 'test' | 'source';
  through?: 'dynamic' | 'namespace' | null;
  throughLine: number;
  /** Read off the module's `default`, which under interop is a CommonJS module's `module.exports`. */
  throughDefault: boolean;
  /** The module goes, whole, somewhere the reader does not follow: the line may read the name. */
  whole: boolean;
  /**
   * The lines of the importing file that use what the import binds, in line
   * order; absent where they were not read: a member read, which binds
   * nothing, and the usage the Help value records.
   */
  lines?: number[] | null;
}

/** Who imports each name asked out of the file asked with it, told apart by the group asked. */
export interface NativeImporters {
  /** Each group asked, in the order asked, with what it would answer alone. */
  groups: NativeGroup[];
  /** Every line of a file asked about that uses the name it declares, by file in code units, then by line. */
  inFile: NativeInFile[];
}

/** One file asked who imports a name out of it, and the name it exports it under. */
export interface NativeAsked {
  file: string;
  name: string;
}

/** What one group asked answers alone. */
export interface NativeGroup {
  /** Ordered by the importing file in code units, then by line. */
  uses: NativeNameUse[];
  /** Every file that passes one of its names on, in code-unit order; none of the group's own files. */
  through: string[];
  /**
   * Every namespace a file passes one of its names on inside, by file in code
   * units, then by name: `export * as shout` passes `greet` as `shout.greet`,
   * `name` `shout` and `members` `['greet']`, the last member the name itself.
   */
  namespaces: NativeNamespace[];
}

/** A namespace one file passes a name on inside, under the name it exports it as. */
export interface NativeNamespace {
  at: string;
  name: string;
  members: string[];
}

/** One line of a file that uses a name the file declares at its top level. */
export interface NativeInFile {
  at: string;
  line: number;
  by: string;
  kind: 'story' | 'test' | 'source';
}

/** An import of a file rather than an entry, with the file it resolved to when the index recorded one. */
export interface NativeByPath {
  specifier: string;
  by: string;
  at: string;
  line: number;
  to?: string | null;
  names: NativeNameUse[];
}
