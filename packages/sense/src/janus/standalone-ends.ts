// compass: variance-authority.reach
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import standalone from '../test-selection/standalone-ends.cjs';
import { observedAttempt, recordedAttempt } from '../test-selection/attempts-record.js';
import type { RunEnd } from './extreme-policy.js';

const endedIn = (cache: string): string => join(cache, 'standalone-ends');

type FailureRow = Parameters<ReturnType<typeof standalone.failureWriter>>[0];

/** Give a standalone break a private directory for early outcomes. Jest writes its terminal failures here. */
export function standaloneEndEnv(cache: string): Record<string, string> {
  return { [standalone.ENDS_VARIABLE]: endedIn(cache) };
}

/** The finished outcomes a stopped runner managed to write, by exact test name. */
export async function stoppedEnds(cache: string, root: string, file: string): Promise<ReadonlyMap<string, RunEnd | undefined>> {
  const directory = endedIn(cache);
  const streams = await readdir(directory).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const found = new Map<string, RunEnd | undefined>();
  for (const stream of streams) {
    const text = await readFile(join(directory, stream), 'utf8');
    // A kill can interrupt an append. Only complete lines count.
    for (const line of text.split('\n').slice(0, -1)) {
      const row = JSON.parse(line) as FailureRow;
      if (row.file !== join(root, file)) continue;
      const attempt = observedAttempt(row.invocation, 'failed', row.failure);
      const last = recordedAttempt(row.name, attempt, root);
      found.set(row.name, found.has(row.name) ? undefined : { stopped: true, entered: false, last, asked: file });
    }
  }
  return found;
}
