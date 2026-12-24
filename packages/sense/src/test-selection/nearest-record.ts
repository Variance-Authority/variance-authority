/** Which record a checkout reads: its own, the mainline's as fetched, or the primary checkout's. */

// compass: variance-authority.reach

import { statSync } from 'node:fs';
import { layeredFiles, repositoryLayers } from './cache-layers.js';
import { lastFetchedMainline, mainlineHanded } from './mainline-layer.js';
import { cachedSuite, recordPath, type RecordLocationOptions } from './record-location.js';

/**
 * The nearest snapshot a checkout can read, without writing anything: its own
 * record, else the mainline's as last fetched on this machine, else, in a
 * worktree, the primary checkout's. That is the order a first run is laid in
 * (`seedTestCoverage`); the copy happens when that run lands.
 *
 * With no layer holding a file, the path is this checkout's own, so a caller
 * can name the file it could not read.
 */
export async function readableTestCoverage(
  root: string,
  options: RecordLocationOptions = {},
): Promise<string> {
  return nearestTestCoverage(root, options);
}

/**
 * {@link readableTestCoverage} for a caller that cannot wait, and the one rule
 * every reader finds a recording by.
 *
 * The cases a reader opens are the ones in this snapshot, never the nearest
 * layer's that has some: cases answer for the record they were laid in. A
 * record that keeps none has no recorded cases, and the layer under it is not
 * asked.
 */
export function nearestTestCoverage(root: string, options: RecordLocationOptions = {}): string {
  return nearestRecord(root, options).file;
}

/** Whose record answered: this checkout's, the mainline's as fetched, or the primary checkout's under a worktree. */
export type RecordOrigin = 'own' | 'mainline' | 'primary';

/** {@link nearestTestCoverage} for a reader that says whose record it read. With no layer holding one, this checkout's. */
export function nearestRecord(
  root: string,
  options: RecordLocationOptions = {},
): { readonly file: string; readonly origin: RecordOrigin } {
  const inside = recordPath(root, options.suite);
  const [own, ...under] = layeredFiles(repositoryLayers(root, options.cacheRoot), inside);
  const suite = cachedSuite(inside);
  const handed = mainlineHanded(root, suite, options.cacheRoot);
  if (!(options.beneath === true && handed) && present(own!)) return { file: own!, origin: 'own' };
  // The fetched record is the base only when the first run here would lay it:
  // one this build does not read is passed over, as seeding passes it over.
  const fetched = suite === undefined ? undefined : lastFetchedMainline(root, suite, options.cacheRoot, options.selected);
  if (fetched !== undefined) return { file: fetched.coverage, origin: 'mainline' };
  if (!handed) for (const file of under) if (present(file)) return { file, origin: 'primary' };
  return { file: own!, origin: 'own' };
}

/**
 * Whether a run whose own record is `file` reads the one it was handed instead:
 * one shard of a run, in a checkout another job's read was handed to. Every
 * shard and every wave of it then selects and places from one record, and
 * records alone over it ({@link recordsAlone}).
 */
export function readsHanded(sharded: boolean, root: string, file: string): boolean {
  return sharded && mainlineHanded(root, cachedSuite(file));
}

/** Whether `file` is there. Any failure but its absence is thrown. */
export function present(file: string): boolean {
  try {
    statSync(file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    return false;
  }
}
