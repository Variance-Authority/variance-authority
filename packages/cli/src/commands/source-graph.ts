/**
 * What reads the tree: the component index, and the file graph over it.
 *
 * Kept out of [`resources.ts`](./resources.ts) by that file's own rule. The
 * things it resolves may not change a verdict — a store swapped for another
 * decides the same thing, a decoder is held to byte-identical RGBA, a cache in
 * the wrong place costs a re-render. These two can and do: without the graph the
 * selector falls back to declarations, and what a run *observes* changes. So the
 * environment is allowed a say over there and none at all here: both are read
 * by `sense`, a dependency imported like any other.
 */

import { existsSync, readdirSync, type Dirent } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { SourceIndex } from '@variance-authority/core/attribute';
import type { FileRecord, Relations } from '@variance-authority/core/relate';
import {
  publishedNames,
  publishedSources,
  SourceIndexUnpublished,
  sourcesWithin,
  updateSourceIndex,
  withDeletedMatches,
} from '@variance-authority/sense/published';
import { runGraphOf, taintFile } from '@variance-authority/sense/taint';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { isCI } from 'ci-info';
import { messageOf } from '../config-values.js';
import { OperatorError } from '../exit.js';
import { indexOf } from './affected.js';
import { installedDepends } from './installed.js';
import { fetchFromMainline } from './source-index-share.js';

/**
 * The component index, from the directories the config names.
 *
 * The same walk the shipped collectors do, for the same reason: the module reader
 * in `sense` decides how a file becomes an index ([`indexOf`](./affected.ts)),
 * and this decides which files. Selection needs it *before* anything is
 * collected, so it cannot borrow the collector's.
 */
export async function scanSourceDirs(
  root: string,
  dirs: readonly string[],
): Promise<SourceIndex> {
  const contents = new Map<string, string>();
  for (const file of sourceFiles(root, dirs)) contents.set(relative(root, file), await readFile(file, 'utf8'));
  return indexOf(contents);
}

/**
 * The files `scanSourceDirs` reads, as absolute paths: whatever is on disk
 * under `dirs`, git-ignored or not, so a build identity can digest exactly the
 * bytes the scan saw.
 */
export function sourceFiles(root: string, dirs: readonly string[]): readonly string[] {
  return dirs.flatMap((dir) => walkSource(isAbsolute(dir) ? dir : join(root, dir)));
}

/**
 * The file graph, from the same directories the component index walks.
 *
 * The graph is read, never built here. One step publishes the checkout's
 * source index — `variance index` — and every reader reads that generation, so a
 * run that selects pays for the diff once, not once per reader. Where the index
 * is missing, CI refuses and names the step the pipeline lacks, and a
 * workstation builds it once and says so on stderr. CI is the runner's own
 * answer, read through `ci-info`, the package Jest asks.
 * `--no-git` changes where that local build reads each file's bytes — the
 * working tree rather than Git's object store — and nothing about what is read:
 * Git still names every file and its blob, so the index is the same one.
 *
 * The install is joined here too, and it is the same graph rather than a second
 * one. A file that imports `@mui/material` has an edge to a node named
 * `@mui/material`, the lockfile says which packages that one rests on, and a
 * transitive bump — `jsdom`, three levels under something a test imports —
 * reaches our code by the same backwards walk an edited file does
 * ([`installed.ts`](./installed.ts)).
 */
export async function relationsFor(
  root: string,
  dirs: readonly string[],
  taints: readonly string[] = [],
  before: readonly string[] = [],
  noGit = false,
  changed: readonly string[] = [],
): Promise<Relations> {
  return (await sourceGraphFor(root, dirs, taints, before, noGit, changed)).relations;
}

/** The graph {@link relationsFor} reads, and the files the index read source in to build it: a node the graph holds is not one, since an import of a file nothing reads is a node too. */
export interface SourceGraph {
  readonly relations: Relations;
  readonly sources: ReadonlySet<string>;
  /** The name the index gives the text each file it holds holds now ({@link indexNames}). */
  readonly names: IndexNames;
}

/** The source index's name for the text each file it holds holds now: its git blob name. A file it does not hold has none. */
export interface IndexNames {
  get(file: string): string | undefined;
}

/** The name `records`, the source index, gives the text each file it holds holds now; a file it holds no name for is in none. */
function indexNames(records: readonly FileRecord[]): IndexNames {
  return new Map(records.flatMap((record) => record.digest === undefined ? [] : [[record.file, record.digest] as const]));
}

/**
 * Bring the source index at `root` up to the checkout, paying only for what
 * differs, for a reader that names the checkout's texts or measures its hops.
 * `packs` false reads no installed package, as `variance index --no-git`
 * does. Why it could not, said on stderr; nothing when it did.
 */
export async function indexUpToCheckout(root: string, ci = isCI, packs = true): Promise<string | undefined> {
  // A published index may be another commit's, so CI updates it too; one CI
  // never published is not built here, and the reader refuses it.
  if (ci && !(await isPublished(root))) return undefined;
  const path = sourceIndexPath(resolve(root));
  let refused: string | undefined;
  try {
    refused = (await updateSourceIndex(root, { fetch: fetchFromMainline, ...(packs ? {} : { packs: false }) })).refused;
  } catch (error) {
    refused = messageOf(error);
  }
  if (refused === undefined) return undefined;
  // Never refused: the index is read as it stands, and the caller weighs that.
  const reason = `the source index at ${path} could not be updated to the checkout: ${refused}`;
  process.stderr.write(`variance: ${reason}; reading it as it stands.\n`);
  return reason;
}

/** Whether CI published a whole source index at `root`, read off none of its rows. */
async function isPublished(root: string): Promise<boolean> {
  try {
    await publishedNames(root, [], { ci: true, step: 'variance index', announce: () => {} });
    return true;
  } catch (error) {
    if (error instanceof SourceIndexUnpublished) return false;
    throw error;
  }
}

/**
 * The source index's names for the texts `files` hold on disk now, read off its
 * rows of those files alone ({@link publishedNames}), brought up to the checkout
 * first ({@link indexUpToCheckout}); or why they have no names: the update
 * failed, or CI published no index. A file the index holds no name for is in
 * none.
 */
export async function checkoutNames(root: string, files: readonly string[], ci = isCI): Promise<IndexNames | { readonly missed: string }> {
  const notUpdated = await indexUpToCheckout(root, ci);
  if (notUpdated !== undefined) return { missed: notUpdated };
  try {
    return (await publishedNames(root, files, { ci, step: 'variance index', announce: (line) => process.stderr.write(`variance: ${line}\n`), fetch: fetchFromMainline })).names;
  } catch (error) {
    if (error instanceof SourceIndexUnpublished) return { missed: error.message };
    throw error;
  }
}

/**
 * {@link relationsFor}, with the files the source index read, from the one read
 * of it. A `changed` file that is gone keeps the edges the patterns matching it
 * gave it.
 */
export async function sourceGraphFor(
  root: string,
  dirs: readonly string[],
  taints: readonly string[] = [],
  before: readonly string[] = [],
  noGit = false,
  changed: readonly string[] = [],
): Promise<SourceGraph> {
  const read = await publishedWithin(root, dirs, before, noGit);
  const records = await withDeletedMatches(read.path, read.records, changed.filter((file) => !existsSync(join(root, file))));

  // The mocks are read unasked, as every reader of the checkout's graph reads
  // them; a table named in the config is answered here too, and what it adds
  // is never saved.
  const tables = await Promise.all(taints.map((file) => taintFile(join(root, file))));

  // Read from the lockfile at this revision, never from `package.json`: a range
  // is a request and the lockfile is the answer to it. Empty when there is no
  // install to read, which loses the transitive half of a package bump and
  // never the direct half — and the diff that would have needed it refuses on
  // the same unreadable file rather than narrowing.
  const depends = await installedDepends(root);

  return {
    relations: await runGraphOf(records, { root, cache: read.cache, taints: tables, depends, uses: read.uses }),
    sources: new Set(read.records.map((record) => record.file)),
    names: indexNames(read.all),
  };
}

/**
 * The published records this caller's scope reaches.
 *
 * The index holds the whole checkout; the scope is the part a scan seeded from
 * `dirs` would have reached. The harness is seeded as exact paths: it lives
 * outside every directory anybody would point a component scan at, and what it
 * loads is the part of a run nothing imports and every test rests on.
 */
async function publishedWithin(
  root: string,
  dirs: readonly string[],
  before: readonly string[],
  noGit: boolean,
) {
  let published;
  try {
    published = await publishedSources(root, {
      ci: isCI,
      step: noGit ? 'variance index --no-git' : 'variance index',
      announce: (line) => process.stderr.write(`variance: ${line}\n`),
      ...(noGit ? { packs: false } : {}),
      fetch: fetchFromMainline,
    });
  } catch (error) {
    // A pipeline without the step is the operator's to fix, and the refusal
    // already names the step; printed as a defect, it would send them to file
    // a bug instead.
    if (error instanceof SourceIndexUnpublished) throw new OperatorError(error.message, { cause: error });
    throw error;
  }
  return {
    path: published.path,
    records: sourcesWithin(published.records, root, dirs, before),
    all: published.records,
    cache: published.cache,
    uses: published.uses,
  };
}

const SOURCE_EXTENSIONS = ['.tsx', '.jsx', '.ts', '.js'];
const SOURCE_EXCLUDE = ['node_modules', '.test.', '.spec.', '.stories.', 'dist/'];

/** The source files under `dir`, appended to `found`, which the walk passes down and returns. */
function walkSource(dir: string, found: string[] = []): readonly string[] {
  let entries: readonly Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    // A configured directory that does not exist contributes nothing rather than
    // failing the run: the refusal that matters is an empty *index*, and the
    // selector states that itself.
    return found;
  }

  for (const entry of entries) {
    const path = join(dir, entry.name);
    if (SOURCE_EXCLUDE.some((skip) => path.includes(skip))) continue;
    if (entry.isDirectory()) walkSource(path, found);
    else if (SOURCE_EXTENSIONS.some((extension) => entry.name.endsWith(extension))) found.push(path);
  }

  return found;
}
