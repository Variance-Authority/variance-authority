/**
 * Which of a worker's specs each started Node program belongs to.
 *
 * A Playwright worker runs many specs in one process, and only a test's own
 * fixtures say which is running. What is started between two specs' tests may be
 * the first one's `afterAll` or the second one's `beforeAll`, or its top level, so
 * it is both's.
 */

import { resolve } from 'node:path';
import { startedWatch, type ObservedSubject } from '@variance-authority/sense/journal';

type Started = NonNullable<ReturnType<typeof startedWatch.drain>>;

// A spec imports this package before its own first line runs. The runner's main
// process, which loads every spec and runs none, has no worker index.
if (process.env['TEST_WORKER_INDEX'] !== undefined) startedWatch.install('worker');

export interface StartedBySpec {
  /** Say that a test of `owner` begins, or ended: what was started since the last call is its. */
  readonly reach: (owner: string) => void;
  /** Each subject with what its spec started, once the worker ran its last. */
  readonly on: (subjects: readonly ObservedSubject[]) => readonly ObservedSubject[];
}

export function startedBySpec(root: string): StartedBySpec {
  // A recorder driven without the runner's fixtures watches from when it is made.
  if (process.env['TEST_WORKER_INDEX'] === undefined) startedWatch.install('worker');
  const byOwner = new Map<string, Started>();
  let last: string | undefined;
  const reach = (owner: string): void => {
    const before = last ?? owner;
    last = owner;
    const seen = startedWatch.drain('worker', root, resolve(root, owner)) ?? [];
    for (const one of new Set([before, owner])) byOwner.set(one, [...byOwner.get(one) ?? [], ...seen]);
  };
  return {
    reach,
    on: (subjects) => {
      if (last !== undefined) reach(last);
      return subjects.map((subject) => {
        const startedPrograms = byOwner.get(subject.owner);
        return startedPrograms === undefined ? subject : { ...subject, startedPrograms };
      });
    },
  };
}
