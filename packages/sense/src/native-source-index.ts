/**
 * The source index's chain and the cache's parse store, as the addon writes
 * them: every append, seed, fill and prune goes through these, so the addon is
 * the only writer of either log.
 */

// compass: variance-authority.reach.source-index

import type { FileEdge } from '@variance-authority/core/relate';
import type { DaemonPlaces, GitState, TreeTold, TreeWatch, WatchmanMoved } from './index-daemon.js';
import type { OtherIndex } from './native-update.js';
import type { SourceTree } from './source-tree.js';

/** An edge a pattern in `file` gives a file it could load. */
export interface GlobImport extends FileEdge {
  readonly file: string;
}

export interface PrivateTree {
  readonly tree: string;
  readonly alternate: string;
  readonly scratch: string;
  readonly confirmed: boolean;
  readonly note?: string;
  readonly beside?: string;
}

export interface NativeSourceIndexes {
  /** A private tree owned by the caller until its diffs finish. */
  selectionTree(root: string, noGit: boolean): Promise<PrivateTree>;
  snapshotTree(root: string): PrivateTree;
  /** Git changes since HEAD, after the daemon has caught up. */
  daemonChanges?(index: string): Promise<import('./working-tree-changes.js').WorkingTreeChanges | null>;
  /** Wait off this thread for `variance daemon` to index every edit made before the call; `said` is why it did not, empty without a daemon. */
  daemonCaughtUp(index: string): Promise<{ readonly caughtUp?: boolean; readonly why?: string; readonly said?: string }>;
  /** The line that dates an answer; `unseen` is why its generation was not compared with the checkout, empty with no reason to give. */
  snapshotLine(at: string, compared: boolean, why: string | undefined): string;
  /** Where that daemon keeps its files. */
  daemonPlaces(index: string): DaemonPlaces;
  /** Hold what questions find that daemon by, waiting out a question that looks at it. */
  daemonRuns(index: string): { release(): void };
  /** How what git reads in the checkout at `root` looks now; `null` outside a repository (`native/src/git_inputs.rs`). */
  gitState(root: string): Promise<GitState | null>;
  /** Whether the index at `index` is read from any of `paths`, relative to `root`; true without them (`native/src/index_reads.rs`). */
  indexReads(root: string, index: string, paths: string[] | undefined): Promise<boolean>;
  /** Whether any of `paths`, relative to the top of the checkout at `root`, lies in a repository inside it or beyond a link (`native/src/worktree_moved.rs`). */
  beyondCheckout(root: string, paths: string[]): Promise<boolean>;
  /** Whether git ignores every one of `paths`, relative to `root`, and tracks none; false when git cannot say (`native/src/worktree_moved.rs`). */
  gitIgnoresAll(root: string, paths: string[]): Promise<boolean>;
  /** How each of `paths`, relative to `root`, looks on disk, a link as itself; `null` for one that is not there (`native/src/file_stamp.rs`). */
  fileStamps(root: string, paths: string[]): Promise<(string | null)[]>;
  /** What Watchman says moved below `root` since `since`; `null` where none watches all of it. Its socket is found once and kept beside `index`. */
  watchmanMoved(root: string, index: string, since: string | undefined): Promise<WatchmanMoved | null>;
  /** `watchmanMoved`, once Watchman has seen every change made before the call. */
  watchmanSettled(root: string, index: string, since: string): Promise<WatchmanMoved | null>;
  /** Tell what moves below `root` and which questions are left for `index`, in order. */
  watchTree(root: string, index: string, tell: (told: TreeTold) => void): Promise<TreeWatch>;
  /** Tell which questions are left for `index`. */
  watchQuestions(index: string, tell: (told: TreeTold) => void): Promise<TreeWatch>;
  /**
   * A source-index generation as bytes, from the JSON documents
   * `sourceIndexDocuments` writes of it. The only encoder of the format.
   */
  encodeSourceIndex(documents: string[]): Buffer;
  /**
   * Write a save's `layers` over the source-index chain at `path`, as the save
   * read it: the first `read.length` segments its manifest names, or the legacy
   * single-segment file when `legacy`. The addon decides what the next manifest
   * names (`native/src/append_index.rs`) and is the only writer of the chain.
   * Why the layers were not written, or `null` when they are.
   */
  appendSourceIndex(path: string, read: string[], legacy: boolean, layers: Uint8Array[]): string | null;
  /**
   * The source-index chain `segments` holds, oldest first, opened once
   * (`native/src/index_reader.rs`): the one reader of the format. The reader
   * holds the buffers rather than copying them, so none may change or be
   * transferred while it is open.
   */
  openSourceIndexReader(segments: Uint8Array[]): NativeSourceIndexReader;
  /** The parse stores of the checkout `root` is in, its own cache's first, then its primary checkout's, then the ones any of those started from; `null` where its cache layers cannot be found (`native/src/checkout_layers.rs`). */
  parseStorePaths(root: string): string[] | null;
  /** The source index named `name` every other checkout of the repository keeps for `root`, the primary first, with the parse store that checkout fills; none where its cache layers cannot be found (`native/src/checkout_layers.rs`). */
  indexesBeside(root: string, name: string): Promise<OtherIndex[]>;
  /** Drop what no chain in `chains` names from the parse store at `store`, past `graceMs`; how many parses went (`native/src/parse_store.rs`). */
  pruneParseStore(store: string, chains: string[], graceMs: number): number;
  /** The index turn at `path`, `holder` written beside it; `null` while another process holds it (`native/src/index_turn.rs`). */
  takeIndexTurn(path: string, holder: string): { release(): void } | null;
  /** The modules in the index at `index` whose `import.meta.glob` patterns could load one of `files`, in the tree or not; `null` when there is no index (`native/src/glob_importers.rs`). */
  globImporters(index: string, files: string[], codeExtensions: string[]): Promise<readonly GlobImport[] | null>;
  /** The source tree in `bytes`, as the workspace `workspace` below its root sees it (`native/src/source_query.rs`). */
  openSourceTree(bytes: Uint8Array, workspace: string): SourceTree;
  /** The source tree drawn from the source index at `index`; `null` when none was published (`native/src/source_query.rs`). */
  sourceTreeOf(root: string, index: string, tsconfig: string | boolean | null, code: string[]): Promise<SourceTree | null>;
}


/**
 * One opened chain. A question about keys or counts decodes no row; a row
 * crosses as JSON shaped as JavaScript holds it, and `null` is absent.
 */
export interface NativeSourceIndexReader {
  /** Let the segments go now, rather than when the reader is collected; every question after this throws. */
  close(): void;
  /** How many of the chain's oldest segments read; the rest are dropped. */
  kept(): number;
  /** The format version of the segment that stopped the read, when another release wrote it. */
  written(): number | null;
  /** The newest kept layer's configuration. */
  config(): string | null;
  /** Every directory and its digest, flattened: path, digest, path, … */
  directories(): string[];
  parseCount(): number;
  parseKeys(): string[];
  hasParse(key: string): boolean;
  parse(key: string): string | null;
  /** `[key, parse]` pairs from `start`, at most `count` of them, as one JSON array. */
  parses(start: number, count: number): string;
  recordCount(): number;
  recordFiles(): string[];
  hasRecord(file: string): boolean;
  record(file: string): string | null;
  /** `[file, record]` pairs from `start`, at most `count` of them, as one JSON array. */
  records(start: number, count: number): string;
}
