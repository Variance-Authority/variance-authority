// compass: variance-authority.reach
/** The records a CI run uploaded as artifacts, downloaded with the GitHub CLI. */

import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { downloadRun, type Gh, type GhAsked } from './gh.js';

export interface RunArtifacts extends GhAsked {
  /** The run's id. */
  readonly id: string;
  /** The artifact names, as `gh run download --pattern` reads them. */
  readonly pattern: string;
}

/** The record files in the artifacts a run kept by the pattern, under a directory the caller removes, or why there is none. */
export async function recordsOfRun({ root, id, repo, pattern, flag }: RunArtifacts, exec: Gh): Promise<{ readonly dir: string; readonly files: readonly string[] } | { readonly none: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'variance-run-records-'));
  let none: string;
  try {
    const failed = await downloadRun({ root, repo, flag }, id, { pattern }, dir, exec);
    if (failed !== undefined) {
      await rm(dir, { recursive: true, force: true });
      return { none: `run ${id} kept no artifact named ${pattern}: ${failed}` };
    }
    const { cachedSuite } = await import('@variance-authority/sense/record-location');
    // bound: the files of the artifacts one run uploaded, downloaded into this directory alone.
    const files = (await readdir(dir, { recursive: true })).map((path) => join(dir, path)).filter((path) => cachedSuite(path) !== undefined);
    if (files.length > 0) return { dir, files };
    none = `run ${id} kept no record in its artifacts named ${pattern}`;
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
  await rm(dir, { recursive: true, force: true });
  return { none };
}
