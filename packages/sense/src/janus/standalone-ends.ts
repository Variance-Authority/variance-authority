// compass: variance-authority.reach
import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { physical } from '../physical.js';
import caseBreaks from '../test-selection/case-breaks.cjs';
import standalone from '../test-selection/standalone-ends.cjs';
import { observedAttempt, recordedAttempt } from '../test-selection/attempts-record.js';
import type { RunEnd } from './extreme-policy.js';

const endedIn = (cache: string): string => join(cache, 'standalone-ends');

type FailureRow = Parameters<ReturnType<typeof standalone.failureWriter>>[0];

/** Give a standalone break a private directory for early outcomes, where the Jest seam writes terminal failures. */
export function standaloneEndEnv(cache: string): Record<string, string> {
  return { [standalone.ENDS_VARIABLE]: endedIn(cache) };
}

/**
 * The finished outcomes a stopped runner managed to write, by exact test name.
 * They do not say whose text a test ran over. The same tests passed with
 * nothing broken, so in a run `alone` only that run's text can have stopped one;
 * beside other runs, one of theirs may have.
 */
export async function stoppedEnds(cache: string, root: string, file: string, alone: boolean): Promise<ReadonlyMap<string, RunEnd | undefined>> {
  const directory = endedIn(cache);
  const streams = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  // Jest names a test file by its real path, as the plan of a shared run does (`repeated.ts`).
  const real = physical(resolve(root, file));
  const found = new Map<string, RunEnd | undefined>();
  for (const stream of streams) {
    for (const row of caseBreaks.linesOf<FailureRow>(await readFile(join(directory, stream), 'utf8'))) {
      if (physical(row.file) !== real) continue;
      const attempt = observedAttempt(row.invocation, 'failed', row.failure);
      const last = recordedAttempt(row.name, attempt, root);
      found.set(row.name, found.has(row.name) ? undefined : { stopped: true, entered: false, over: alone, last, asked: file });
    }
  }
  return found;
}
