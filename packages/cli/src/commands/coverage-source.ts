// compass: variance-authority.reach.crossings
/**
 * The source `variance coverage` counts over, including the files no suite recorded.
 *
 * A record holds only the modules some suite loaded, so a ratio over the records
 * alone can be 100% over an application half of whose files never ran. The
 * addon's source tree lists every file in scope with the size its parse stored
 * ([`source_query_scope_listing.rs`](https://github.com/Variance-Authority/variance-authority/blob/main/packages/sense/native/src/source_query_scope_listing.rs)),
 * so the files no suite recorded are listed with their lines and the regions the
 * instrument would cut, and the ratio is printed over those regions too.
 *
 * *Recorded*, not *loaded*: a seam can load a module it leaves uninstrumented —
 * this repository's own probe runtime is one ([`tools/page-side.mjs`](https://github.com/Variance-Authority/variance-authority/blob/main/tools/page-side.mjs)) —
 * and the record cannot tell that module from one nothing imported.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isCI } from 'ci-info';
import {
  askCoverageFile,
  declaredEntrypoints,
  sharedPreconditions,
  type ExecutionIndex,
  type RunOver,
} from '@variance-authority/sense/test-selection';
import type { FileSize, ListedScope, SizeSum, SourceTree } from '@variance-authority/sense';
import type { FileRecord } from '@variance-authority/core/relate';
import { messageOf } from '../config-values.js';
import { OperatorError } from '../exit.js';
import { readExecutionFor, readExecutionIndex } from './execution-input.js';
import { fetchFromMainline } from './source-index-share.js';

/** Files in scope that no suite recorded, added up, and each one. */
export interface Unloaded {
  readonly files: number;
  readonly lines: number;
  readonly bytes: number;
  /** Regions the instrument would cut from them. */
  readonly regions: number;
  /** Of `files`, those whose parse had a diagnostic, so no region count. */
  readonly uncut: number;
  /** Per directory, most regions first. */
  readonly directories: readonly { readonly directory: string; readonly files: number; readonly lines: number; readonly regions: number }[];
  /** Sorted by path. */
  readonly list: readonly FileSize[];
}

/** The source in scope, as the index holds it: each file listed, or, for a directory's count, the files only added up. */
export interface CoverageSource<Sum extends SizeSum = Unloaded> {
  /** The directory `--from` named. Absent for every file the index holds. */
  readonly from?: string;
  readonly seeds: ListedScope['seeds'];
  /** Declared entry-point patterns that matched no file. */
  readonly unmatched?: readonly string[];
  /** Product source files in scope: not tests, not configs, not declarations. */
  readonly files: number;
  /** Files in scope no suite recorded and the harness loads. Absent when no record names a harness. */
  readonly before?: Sum;
  readonly unloaded: Sum;
  /** Regions run in scope: the ones a suite ran, and every region before reach. */
  readonly ran: number;
  /** Regions in scope: the ones the suites loaded, before reach, and in files nothing recorded. */
  readonly regions: number;
  /** The regions a suite ran, parted by the text they ran over; before reach is in none of the parts. Absent when no suite was asked. */
  readonly over?: RunOver;
}

/** A directory's count: its files added up and not listed, so a count of every package carries no file across from the addon. */
export type EntrySource = CoverageSource<SizeSum>;

/** The directories to count each on its own, and the tree that counts them in one pass. */
export interface ListedEntries {
  readonly root: string;
  readonly tree: SourceTree;
  /** Each package, or each directory with declared entry points, with its declared patterns. */
  readonly directories: readonly { readonly directory: string; readonly patterns?: readonly string[] }[];
}

/** A directory with declared entry points that the index holds nothing under. */
export interface MissedEntry {
  readonly from: string;
  readonly missed: string;
}

/** One part of the repository and the sizes of its product source. */
export interface Scoped {
  /** The files `--from` reaches. Absent without `--from`: every record is in scope. */
  readonly scope?: ReadonlySet<string>;
  readonly from?: string;
  readonly seeds: ListedScope['seeds'];
  readonly unmatched?: readonly string[];
  /** Every product source file in scope, with its size. */
  readonly sizes: readonly FileSize[];
}

/** The tree the source index draws, and the directories it counts, or why the index could not say. */
export type TreeReading =
  | {
      readonly tree: SourceTree;
      /** What the index holds, for the names of what it records and the package graph. */
      readonly records: readonly FileRecord[];
      /** Each package, or each directory with declared entry points, when `--from` named none. */
      readonly entries?: ListedEntries;
      /** With `--packages`: the package that holds a file, among every listed package, one of nothing but tests too. */
      readonly ownerOf?: (file: string) => string;
    }
  | { readonly missed: string };

/** The files in scope and their sizes, or why the index could not say. */
export type SourceReading = (Scoped & Exclude<TreeReading, { readonly missed: string }>) | { readonly missed: string };

/**
 * Read the published source index and the directories it counts: each the root
 * config declares entry points for, or with `packages` every package, each over
 * its own files and over everything it reaches. Nothing is listed file by file.
 */
export async function readTree(root: string, packages: boolean, from?: string): Promise<TreeReading> {
  const sense = await import('@variance-authority/sense');
  let published;
  try {
    published = await sense.publishedSources(root, {
      ci: isCI,
      step: 'variance index',
      announce: (line) => process.stderr.write(`variance: ${line}\n`),
      fetch: fetchFromMainline,
    });
  } catch (error) {
    if (!(error instanceof sense.SourceIndexUnpublished)) throw error;
    if (packages) throw new OperatorError(`\`--packages\` is counted over the source tree, and ${error.message}`, { cause: error });
    // The ratio over what the suites loaded is still true without the index.
    return { missed: error.message };
  }
  // One tree lists the scope and counts every directory, so the walk is the same in both.
  let tree: SourceTree;
  try {
    tree = await treeOf(sense, root, published.path);
  } catch (error) {
    if (packages) throw new OperatorError(`\`--packages\` is counted over the source tree, and ${messageOf(error)}`, { cause: error });
    // The ratio over what the suites loaded is still true without the tree.
    return { missed: messageOf(error) };
  }
  const dirs = packages ? packageDirectories(sense, root, published.records) : from === undefined ? declaredDirectories(root) : [];
  return {
    tree,
    records: published.records,
    ...(dirs.length === 0 ? {} : { entries: { root, tree, directories: entriesOf(root, dirs) } }),
    ...(packages ? { ownerOf: sense.packageOwner(dirs) } : {}),
  };
}

/**
 * Read the source index and the scope `from` names in it: what its declared
 * entry points reach, or every file under it. Without `from`, what the declared
 * directories reach together, one line per application; with none declared,
 * every file. Each product source file in scope is listed with its size.
 */
export async function readSource(root: string, from: string | undefined, packages = false): Promise<SourceReading> {
  const sense = await import('@variance-authority/sense');
  let dir: string | undefined;
  try {
    dir = from === undefined ? undefined : sense.scopeDirectory(from);
  } catch (error) {
    throw new OperatorError(messageOf(error), { cause: error });
  }
  const reading = await readTree(root, packages, dir);
  if ('missed' in reading) return reading;
  const declared = dir === undefined ? declaredDirectories(root) : [];
  // A declared directory the index holds nothing under is left out of the union, as its own row says.
  const listed = reading.tree.listScope({ root, directories: entriesOf(root, dir === undefined ? declared : [dir]) });
  if (dir !== undefined && listed.missed.length > 0) throw new OperatorError(listed.missed[0]!);
  return {
    ...reading,
    ...(listed.files == null ? {} : { scope: new Set(listed.files) }),
    ...(dir === undefined || dir === '' ? {} : { from: dir }),
    seeds: listed.seeds,
    ...(listed.unmatched.length === 0 ? {} : { unmatched: listed.unmatched }),
    sizes: listed.sizes.map(({ file, bytes, lines, blocks, exports }) => ({
      file, bytes, lines, ...(blocks == null ? {} : { blocks }), ...(exports == null ? {} : { exports }),
    })),
  };
}

/** Each directory the root config declares entry points for, sorted. */
function declaredDirectories(root: string): readonly string[] {
  const entrypoints = declaredEntrypoints(root);
  return entrypoints === undefined ? [] : [...entrypoints.keys()].sort();
}

/** Each directory to scope, with the entry-point patterns the root config declares for it. */
function entriesOf(root: string, directories: readonly string[]): { directory: string; patterns?: readonly string[] }[] {
  const entrypoints = declaredEntrypoints(root);
  return directories.map((directory) => {
    const patterns = entrypoints?.get(directory);
    return patterns === undefined ? { directory } : { directory, patterns };
  });
}

/** The tree the source index at `index` draws: the addon's, so nothing lists or counts a scope without it. */
async function treeOf(sense: typeof import('@variance-authority/sense'), root: string, index: string): Promise<SourceTree> {
  const tree = await sense.sourceTreeOf(root, index);
  if (tree === null) throw new Error(`no source index is published at ${index}`);
  return tree;
}

/**
 * Every package directory the package graph puts a file the index holds in,
 * but the root's, and within the root manifest's `workspaces` when it has them.
 */
function packageDirectories(sense: typeof import('@variance-authority/sense'), root: string, records: readonly FileRecord[]): readonly string[] {
  const around = sense.packagesAround(root, records.map((record) => record.file), { rows: 0, names: 0 });
  if (around.orientation === undefined) throw new OperatorError(`\`--packages\` reads the package graph, and no source index is published at ${around.index}`);
  const workspaces = workspacesOf(root);
  const dirs = new Set(around.orientation.owners.map((owner) => owner.directory ?? '')
    .filter((dir) => dir !== '' && (workspaces === undefined || workspaces.some((pattern) => sense.matchesGlob(pattern, dir)))));
  return [...dirs].sort();
}

// TODO: a pnpm repository names its workspaces in `pnpm-workspace.yaml`, which
// is not read here, so every package the graph finds is counted.
function workspacesOf(root: string): readonly string[] | undefined {
  let manifest: unknown;
  try {
    manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  } catch {
    return undefined;
  }
  const declared = (manifest as { workspaces?: unknown } | null)?.workspaces;
  const list = Array.isArray(declared) ? declared : (declared as { packages?: unknown } | undefined)?.packages;
  return Array.isArray(list) ? list.filter((item): item is string => typeof item === 'string').map((item) => item.replace(/^\.\//u, '').replace(/\/$/u, '')) : undefined;
}

/**
 * What every test in the recording rests on, or nothing when the recording
 * cannot be opened: the count over the case index stands without it, and the
 * files the harness loads are then listed with the files nothing loaded.
 */
function restsOn(file: string): readonly string[] {
  try {
    return askCoverageFile(file, sharedPreconditions);
  } catch {
    return [];
  }
}

/** The files every test of some recording rests on, over every one of `recordings`. */
export function harnessOf(recordings: readonly string[]): readonly string[] {
  return [...new Set(recordings.flatMap(restsOn))].sort();
}

/**
 * The source in scope, less every file some counted record loaded, with what
 * the harness reaches told apart from what nothing loaded: its regions count as
 * run, and the ratio says what share of the run they are. `count` is the count
 * over the same records, narrowed to the same scope.
 *
 * `harness` is what every test rests on — the runner's config and the local
 * modules it imports — and what those reach is before reach
 * ([`before.ts`](https://github.com/Variance-Authority/variance-authority/blob/main/packages/core/src/relate/before.ts)):
 * it ran under every test, and no test's record holds a region of it. The tree
 * walks it as it walks every package, so both agree on every import.
 */
export function coverageSource(
  reading: Scoped & { readonly tree: SourceTree },
  indexes: readonly ExecutionIndex[],
  count: { readonly run: number; readonly regions: number; readonly over?: RunOver },
  harness: readonly string[],
): CoverageSource {
  const loaded = new Set(indexes.flatMap((index) => index.modules.map((module) => module.file)));
  const unrecorded = reading.sizes.filter((size) => !loaded.has(size.file));
  const reached = harness.length === 0 ? null : reading.tree.harnessReaches([...harness], unrecorded.map((size) => size.file));
  const before = reached == null ? undefined : summed(unrecorded.filter((_, at) => reached[at]));
  const unloaded = summed(unrecorded.filter((_, at) => reached?.[at] !== true));
  return {
    ...(reading.from === undefined ? {} : { from: reading.from }),
    seeds: reading.seeds,
    ...(reading.unmatched === undefined ? {} : { unmatched: reading.unmatched }),
    files: reading.sizes.length,
    ...sourceCounted(count, before, unloaded),
    ...(count.over === undefined ? {} : { over: { this: count.over.this, older: count.over.older, notKnown: count.over.notKnown } }),
  };
}

/**
 * What a scope ran and holds, from what its suites ran and what none recorded:
 * the harness ran what it reaches, and what nothing loaded counts as not run.
 * The one formula for the top-level source and every package's.
 */
export function sourceCounted<Sum extends SizeSum>(
  count: { readonly run: number; readonly regions: number },
  before: Sum | undefined,
  unloaded: Sum,
): { readonly before?: Sum; readonly unloaded: Sum; readonly ran: number; readonly regions: number } {
  const beforeRegions = before?.regions ?? 0;
  return {
    ...(before === undefined ? {} : { before }),
    unloaded,
    ran: count.run + beforeRegions,
    regions: count.regions + beforeRegions + unloaded.regions,
  };
}

/**
 * The case index at `file` with only the modules `scope` holds, and the name of
 * every module the index records, in scope or not.
 *
 * A scope is read by the addon's projection of its modules, every region of
 * each, so no crossing outside it becomes an object; a record of hundreds of
 * millions of crossings otherwise fills the heap before anything is counted.
 * Without a scope every module is counted, and the index is decoded whole; so
 * is a spelling the addon does not read, as `readExecutionFor` says, and
 * `within` keeps the scope's modules of it.
 */
export async function readWithin(
  file: string,
  scope: ReadonlySet<string> | undefined,
): Promise<{ readonly index: ExecutionIndex; readonly files: readonly string[] }> {
  if (scope === undefined) {
    const index = await readExecutionIndex(file);
    return { index, files: index.modules.map((module) => module.file) };
  }
  const read = await readExecutionFor(file, new Map([...scope].map((module) => [module, []])));
  return { ...read, index: within(read.index, scope) };
}

/** The index with only the modules `scope` holds. Unchanged when there is no scope. */
export function within(index: ExecutionIndex, scope: ReadonlySet<string> | undefined): ExecutionIndex {
  return scope === undefined ? index : { ...index, modules: index.modules.filter((module) => scope.has(module.file)) };
}

function summed(list: readonly FileSize[]): Unloaded {
  const directories = new Map<string, { directory: string; files: number; lines: number; regions: number }>();
  let lines = 0;
  let bytes = 0;
  let regions = 0;
  let uncut = 0;
  for (const size of list) {
    lines += size.lines;
    bytes += size.bytes;
    if (size.blocks === undefined) uncut += 1;
    else regions += size.blocks;
    const directory = size.file.includes('/') ? size.file.slice(0, size.file.lastIndexOf('/')) : '.';
    let row = directories.get(directory);
    if (row === undefined) directories.set(directory, (row = { directory, files: 0, lines: 0, regions: 0 }));
    row.files += 1;
    row.lines += size.lines;
    row.regions += size.blocks ?? 0;
  }
  return {
    files: list.length,
    lines,
    bytes,
    regions,
    uncut,
    directories: [...directories.values()].sort((a, b) =>
      b.regions - a.regions || (a.directory < b.directory ? -1 : a.directory > b.directory ? 1 : 0)),
    list: [...list].sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0)),
  };
}
