/**
 * Where a checkout's execution record lives.
 *
 * A repository that declares no suites keeps one record, `coverage.bin`, at the
 * top of its layer. A repository that declares them keeps one per suite, under
 * `suites/<name>/`, and everything derived from a record's path — its case
 * index, its runs log — lands beside it and so is the suite's too. The name
 * table and the source index stay at the top of the layer: they describe the
 * checkout, not a run.
 */

// compass: variance-authority.reach

import { basename, dirname, relative, resolve, sep } from 'node:path';
import { repositoryLayers } from './cache-layers.js';
import { mainlineReadRoot } from './mainline-layer.js';
import { declaredSuite } from './suites.js';

export interface RecordLocationOptions {
  /**
   * The declared suite whose record this is. Required among several, the only
   * one when one is declared, and refused when none is.
   */
  readonly suite?: string | undefined;
  /** The cache directory, when the caller already knows it. */
  readonly cacheRoot?: string | undefined;
  /** The name of the mainline this reader worked out, which `lastFetchedMainline` judges a fetched record by; `null` when it could not read the selection. */
  readonly selected?: string | null | undefined;
  /**
   * Pass over this checkout's own layer where a read was handed here: one
   * shard of a run reads the record it was handed, never what it or an earlier
   * wave of it ran, so every shard and every wave select from the same record.
   * An `own` answer then means no layer under it holds one. A checkout handed
   * nothing reads its own record first, the one its shards were planned by.
   */
  readonly beneath?: boolean | undefined;
}

/**
 * The record's path inside a layer, checked against the declaration.
 *
 * Throws for a suite the root config does not declare, and for no suite among
 * several declared: see {@link declaredSuite}.
 */
export function recordPath(root: string, suite?: string): string {
  const declared = declaredSuite(root, suite);

  return declared === undefined ? 'coverage.bin' : `suites/${declared.name}/coverage.bin`;
}

/**
 * Where this checkout keeps its snapshot.
 *
 * The checkout's own directory, which in the primary checkout is the
 * repository's and in a worktree is a layer above it — see {@link repositoryLayers}.
 * It is the write target either way: nothing writes to a layer it does not own.
 *
 * A worktree's is empty until its first run seeds it (`seed-record.ts`).
 */
export function testCoverageFile(root: string, options: RecordLocationOptions = {}): string {
  return resolve(repositoryLayers(root, options.cacheRoot).top, recordPath(root, options.suite));
}

/**
 * The record a seam writes: the file its caller named, or the declared suite's.
 *
 * A caller that names `coverageFile` owns that file, and it is not a layer of
 * anything or checked against the declaration. Naming a suite as well is
 * refused rather than one of the two being dropped: both say where the run
 * records, and a run that honoured one would record where the caller did not
 * look.
 */
export function recordFileFor(
  root: string,
  from: string,
  options: { readonly coverageFile?: string | undefined; readonly suite?: string | undefined },
): string {
  if (options.coverageFile === undefined) return testCoverageFile(root, { suite: options.suite });
  if (options.suite !== undefined) {
    throw new Error(
      `the suite "${options.suite}" and the file ${options.coverageFile} both say where this run records; name one`,
    );
  }

  return resolve(from, options.coverageFile);
}

/**
 * Where `file` sits in this checkout's layer, when it is the checkout's cached
 * record. Nothing for any other path: a caller that named its own file owns it,
 * and it is not a layer of anything.
 */
export function cachedRecord(file: string, root: string, cacheRoot?: string): string | undefined {
  const inside = relative(repositoryLayers(root, cacheRoot).top, file).split(sep).join('/');
  return inside === 'coverage.bin' || /^suites\/[^/]+\/coverage\.bin$/u.test(inside) ? inside : undefined;
}

/**
 * Whether `file` is where a checkout that declares `suites` keeps a record, by
 * its path inside a layer or a copied cache: one a declared suite, or the one of
 * no suite where none is declared. A mainline record a fetch keeps in the same
 * cache is neither.
 */
export function isRecordFile(file: string, suites: readonly { readonly name: string }[] | undefined): boolean {
  const suite = cachedSuite(file);
  if (suites !== undefined) return suites.some(({ name }) => name === suite);
  return suite === undefined && basename(file) === 'coverage.bin' && !isFetchedRecord(file);
}

/** Whether `file` is in a commit's directory under a {@link mainlineReadRoot}. */
function isFetchedRecord(file: string): boolean {
  const readRoot = dirname(dirname(resolve(file)));
  return readRoot.endsWith(mainlineReadRoot(sep, basename(readRoot)));
}

/** The suite whose run wrote `file`, inside a layer or a copied cache (a CI artifact): none for the one record. */
export function cachedSuite(file: string): string | undefined {
  return /(?:^|\/)suites\/([^/]+)\/coverage\.bin$/u.exec(file.split(sep).join('/'))?.[1];
}
