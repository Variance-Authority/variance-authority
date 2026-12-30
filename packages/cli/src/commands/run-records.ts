// compass: variance-authority.reach
/** The records a CI run uploaded as artifacts, downloaded with the GitHub CLI. */

import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DeclaredSuite } from '@variance-authority/sense/suites';
import { ghFailed, type Gh } from './gh.js';

export interface RunArtifacts {
  readonly root: string;
  /** The run's id. */
  readonly id: string;
  /** `owner/repo`; the checkout's own repository when absent. */
  readonly repo?: string | undefined;
  /** The artifact names, as `gh run download --pattern` reads them. */
  readonly pattern: string;
  /** The option that asked, which a refusal names. */
  readonly flag: string;
  /** The suites whose records to take, or undefined for the one record of a project that declares none. */
  readonly declared: readonly DeclaredSuite[] | undefined;
}

/** The record files in the artifacts a run kept by the pattern, under a directory the caller removes, or why there is none. */
export async function recordsOfRun({ root, id, repo, pattern, flag, declared }: RunArtifacts, exec: Gh): Promise<{ readonly dir: string; readonly files: readonly string[] } | { readonly none: string }> {
  const dir = await mkdtemp(join(tmpdir(), 'variance-run-records-'));
  let none: string;
  try {
    try {
      await exec(['run', 'download', id, ...(repo === undefined ? [] : ['--repo', repo]), '--pattern', pattern, '--dir', dir], { cwd: root });
    } catch (error) {
      await rm(dir, { recursive: true, force: true });
      return { none: `run ${id} kept no artifact named ${pattern}: ${ghFailed(error, `gh run download ${id}`, flag)}` };
    }
    const { copiedRecord } = await import('@variance-authority/sense/record-location');
    // bound: the files of the artifacts one run uploaded, downloaded into this directory alone.
    const files = (await readdir(dir, { recursive: true })).map((path) => join(dir, path)).filter((path) => copiedRecord(path, declared));
    if (files.length > 0) return { dir, files };
    none = `run ${id} kept no record in its artifacts named ${pattern}`;
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
  await rm(dir, { recursive: true, force: true });
  return { none };
}
