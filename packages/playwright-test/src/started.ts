// compass: variance-authority.reach.crossings
/**
 * Which of a worker's specs each started Node program belongs to.
 *
 * A Playwright worker runs many specs in one process, and only a test's own
 * fixtures say which is running. What is started between two specs' tests may be
 * the first one's `afterAll` or the second one's `beforeAll`, or its top level, so
 * it is both's.
 */

import { resolve } from 'node:path';
import { startedSince, unwatchStarted, watchStarted, type ObservedSubject } from '@variance-authority/sense/journal';

type Started = NonNullable<ObservedSubject['startedPrograms']>;

// A spec imports this package before its own first line runs. The runner's main
// process, which loads every spec and runs none, has no worker index.
let watching = process.env['TEST_WORKER_INDEX'] !== undefined;
if (watching) watchStarted();

/** Leave the worker's `child_process` alone, once its project is known to record nothing. */
export function recordsNothing(): void {
  watching = false;
  unwatchStarted();
}

export interface StartedBySpec {
  /** Say that a test of `owner` begins, or ended: what was started since the last call is its. */
  readonly reach: (owner: string) => void;
  /** Each subject with what its spec started, once the worker ran its last. */
  readonly on: (subjects: readonly ObservedSubject[]) => readonly ObservedSubject[];
}

export function startedBySpec(root: string): StartedBySpec {
  // A recorder driven without the runner's fixtures watches from when it is made.
  if (process.env['TEST_WORKER_INDEX'] === undefined) watchStarted();
  // What such a worker started was not seen, and a record that said "none" would be wrong.
  else if (!watching) return { reach: () => {}, on: (subjects) => subjects };
  const byOwner = new Map<string, Started>();
  let last: string | undefined;
  const reach = (owner: string): void => {
    const before = last ?? owner;
    last = owner;
    const startedBy = startedSince(root);
    for (const one of new Set([before, owner])) byOwner.set(one, [...byOwner.get(one) ?? [], ...startedBy(resolve(root, one))]);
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
