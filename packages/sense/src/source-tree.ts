/**
 * The source tree a path question opens, held by the addon.
 *
 * The addon writes the tree; it is the one that reads it. A question hands it
 * the start point and the direction, the walk runs there over every file and
 * import, and what comes back is the answer: the files reached, their
 * distances, the chain of a file asked. Nothing the size of the tree is built
 * on this side, which on a workspace of hundreds of thousands of files is what
 * a path question could not afford.
 */

// compass: variance-authority.reach.source-index

import { native, nativeRefusal } from './addon.js';
import { CODE_EXTENSIONS } from './language.js';
import type { NativeScanner } from './native.js';
import type { ResolveOptions } from './resolve.js';
import { sourceIndexPath } from './source-index.js';
import { withDeclaredTsconfig } from './typescript.js';

/** One file on a chain, and the kind of import it takes towards the seed; absent on the seed. */
export interface SourceLink {
  readonly file: string;
  readonly kind?: string | null;
}

/** A walk over a {@link SourceTree}; every path it takes and gives is below the graph root. */
export interface SourceWalk {
  /** Every file reached, in code-unit order. */
  files(): string[];
  /** The distance of each of {@link SourceWalk.files}, in its order. */
  depths(): number[];
  /** Cross-package imports between reached files, with package ids in the order of the supplied packages. */
  projectPackages(packages: readonly { directory: string; name: string; area?: string }[]): {
    readonly packages: readonly {
      readonly id: number;
      /** Dependency layer in the projected graph. */
      readonly layer: number;
      readonly takes: readonly number[];
      /** Targets with only type imports among the reached edges. */
      readonly typeOnlyTakes: readonly number[];
    }[];
    /** Spans of the reached packages, grouped by the Map's existing areas. */
    readonly areas: readonly {
      readonly id: string;
      readonly packages: number;
      readonly low: number;
      readonly high: number;
      readonly median: number;
    }[];
    /** Positions of packages owning at least one starting file. */
    readonly startPackages: readonly number[];
    readonly seeds: number;
    readonly files: number;
    readonly unresolved: number;
    readonly unowned: number;
  };
  /** One shortest chain from `file` back to a seed: `file` first, the seed last. */
  chain(file: string): SourceLink[];
}

/**
 * One scoped grep question: the pattern, the start points it walks from and to,
 * the page of rendered matches wanted, and the words a shell asks with. An
 * answer too wide for a page nobody said is its paths and their counts, and one
 * of nothing, of one start point and no page said, is that of the
 * nearest folder around the start point with a match. The native workspace answers it, so the CLI and the MCP tool
 * share one walk and one renderer.
 */
export interface ScopedGrep {
  readonly query: string;
  readonly from: string[];
  readonly to: string[];
  readonly limit?: number;
  readonly offset?: number;
  /** The words a question starts with in a shell; a wire host has none. */
  readonly shell?: string;
}

/**
 * The lines a scoped grep prints from the area it was asked about, uncapped:
 * each as its file, from the graph root, and its line, and one complaint per
 * file that could not be read.
 */
export interface AreaLines {
  readonly file: string[];
  readonly line: number[];
  readonly errors: string[];
}

/**
 * The tree as one workspace sees it. Its own files are said from it; a seed
 * is its file when it holds one at that path, else the graph's.
 */
export interface SourceTree {
  scopedGrep(request: ScopedGrep & { readonly root: string; readonly graphRoot: string }): string;
  /** The lines {@link SourceTree.scopedGrep} prints from the area asked about, read as it reads them; none where it answers from a folder around the start. */
  scopedGrepLines(request: Pick<ScopedGrep, 'query' | 'from' | 'to'> & { readonly root: string; readonly graphRoot: string }): AreaLines;
  /** The complete source-index publication it was drawn from, where available. */
  readonly indexDigest?: string | null;
  /** How many files the workspace holds. */
  readonly size: number;
  has(file: string): boolean;
  /** The workspace's files from the `from`th, at most `limit` of them. */
  paths(from: number, limit: number): string[];
  /** The workspace's files a start point names: `width` is `file`, `under` or `own`. */
  entries(said: string, width: string): string[];
  /** Those of `files`, below the graph root, whose imports could not all be read, sorted. */
  unknownAmong(files: string[]): string[];
  /** Every workspace file whose imports could not all be read, below the graph root. */
  unknownFiles(): string[];
  /** Every file reachable from `seeds` along the imports, or against them. */
  walk(seeds: string[], against: boolean): SourceWalk;
  /** Every file a run of which loads one of `seeds`: the walk against the imports, past every type's. */
  loaders(seeds: string[]): SourceWalk;
  /** Project the import walk from indexed files owned by the declared members. */
  projectWorkspace(
    packages: Parameters<SourceWalk['projectPackages']>[0],
    members: readonly string[],
  ): ReturnType<SourceWalk['projectPackages']>;
  /** How many files import each of `paths` directly, each importer once; zero for a path the tree does not hold. */
  importers(paths: string[]): number[];
  /** Every directory's own scope and the scope it reaches, counted in one pass. */
  packageScopes(asked: ScopesToCount): CountedScopes;
  /** One scope file by file, walked as {@link packageScopes} walks each directory: every file, or what the directories reach together. */
  listScope(asked: ScopeToList): ListedScope;
  /** Which of `files` the harness reaches, walked from `harness` as {@link packageScopes} walks it; null when the tree holds no harness entry. */
  harnessReaches(harness: string[], files: string[]): boolean[] | null;
  /** The name the index's newest record gives the text of `file`, its git blob name where git named it; null where it holds none. */
  name(file: string): string | null;
  /** Whether the index the tree was drawn from was read whole, or only up to a bad segment; null where it was drawn from none. */
  indexState(): 'published' | 'damaged' | null;
  /** Each package directory but the root's that holds a file the index at `index` holds, by the code map beside it or else the nearest manifest above each, in code-unit order; null where the tree was drawn from no index. */
  packageDirectories(root: string, index: string): string[] | null;
}

/** What {@link SourceTree.listScope} lists. */
export interface ScopeToList {
  /** The checkout, absolute: a file under a `dist` or `node_modules` it sits in is no product source. */
  readonly root: string;
  /** None lists every file; several list the union of what each reaches. */
  readonly directories: readonly { readonly directory: string; readonly patterns?: readonly string[] }[];
}

/** One product source file's size, as its parse stored it. */
export interface FileSize {
  readonly file: string;
  readonly bytes: number;
  /** Lines holding code: not blank, not only a comment. */
  readonly lines: number;
  /** Regions the instrument would cut. Absent when the parse had a diagnostic. */
  readonly blocks?: number;
  /** Absent when the parse was never asked what the file exports. */
  readonly exports?: number;
}

/** One scope, file by file. */
export interface ListedScope {
  /** What the walk started from. */
  readonly seeds: 'everything' | 'directory' | 'entrypoints';
  /** Declared patterns that matched no file, over every directory asked. */
  readonly unmatched: readonly string[];
  /** Why each directory the index holds nothing under was left out. */
  readonly missed: readonly string[];
  /** Every file the directories reach, in code-unit order; absent for every file. */
  readonly files?: readonly string[] | null;
  /** The product source files in scope that carry a size, in code-unit order. */
  readonly sizes: readonly FileSize[];
}

/** What {@link SourceTree.packageScopes} counts over: the directories, and the sets the records name. */
export interface ScopesToCount {
  /** The checkout, absolute: a file under a `dist` or `node_modules` it sits in is no product source. */
  readonly root: string;
  /** Each directory, with its declared entry-point patterns, or none to seed it from every file under it. */
  readonly packages: readonly { readonly directory: string; readonly patterns?: readonly string[] }[];
  /** What every test rests on besides what it instrumented — the runner's config, its setup, directories of them — walked here as before reach. */
  readonly harness: readonly string[];
  /** The files a suite runs as tests, which no directory's source holds. */
  readonly tests: readonly string[];
  /** The files a suite recorded, tests left out, each with its count in the four columns, by position. */
  readonly recorded: readonly string[];
  readonly regions: readonly number[];
  readonly run: readonly number[];
  readonly older: readonly number[];
  readonly notKnown: readonly number[];
}

/** Product source files added up. */
export interface SizeSum {
  readonly files: number;
  readonly lines: number;
  readonly bytes: number;
  /** Regions the instrument would cut. */
  readonly regions: number;
  /** Files whose parse had a diagnostic, so no region count. */
  readonly uncut: number;
}

/** One scope counted: its product source, and the recorded files' columns added over it. */
export interface ScopeCount {
  /** Product source files with a size, test files included. */
  readonly held: number;
  /** Of `held`, those no suite runs as a test. */
  readonly files: number;
  /** Product source no suite recorded that the harness reaches. */
  readonly before: SizeSum;
  /** Product source no suite recorded and the harness does not reach. */
  readonly unloaded: SizeSum;
  readonly regions: number;
  readonly run: number;
  readonly older: number;
  readonly notKnown: number;
}

/** What {@link SourceTree.packageScopes} answers. */
export interface CountedScopes {
  /** One per directory asked, in its order. */
  readonly packages: readonly {
    readonly directory: string;
    readonly seeds: 'entrypoints' | 'directory';
    readonly unmatched?: readonly string[] | null;
    /** Why the directory has no count. */
    readonly missed?: string | null;
    readonly own?: ScopeCount | null;
    readonly uses?: ScopeCount | null;
  }[];
  /** One per recorded file: whether the directory that owns it reaches it from its own seeds. */
  readonly ownedInScope: readonly boolean[];
  /** Whether the tree holds any harness entry; when none, nothing is before reach. */
  readonly harnessRead: boolean;
}

/** The tree in `bytes`, as a workspace `workspace` below its root sees it; `''` for the root. */
export function openSourceTree(bytes: Uint8Array, workspace = ''): SourceTree {
  return addon().openSourceTree(bytes, workspace);
}

/** The tree drawn from the source index at `index`, the graph `variance covering --since` cuts by; `null` when none was published. */
export function sourceTreeOf(root: string, index: string = sourceIndexPath(root)): Promise<SourceTree | null> {
  return addon().sourceTreeOf(root, index, ...mocking(root));
}

/** How a test's loads beside its mocks resolve: the `tsconfig` the repository declares, and the extensions read as code. */
export function mocking(root: string): [string | boolean | null, string[]] {
  const { tsconfig } = withDeclaredTsconfig<ResolveOptions>(root, {});
  return [tsconfig ?? null, [...CODE_EXTENSIONS]];
}

function addon(): NativeScanner {
  const loaded = native();
  if (loaded === undefined) throw new Error(`the source tree is read by the native addon, which did not load: ${nativeRefusal()}`);
  return loaded;
}
