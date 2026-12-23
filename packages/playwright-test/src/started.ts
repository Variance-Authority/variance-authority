// compass: variance-authority.reach.crossings
/**
 * Which of a worker's specs each started Node program belongs to.
 *
 * A Playwright worker runs many specs in one process, and only a test's own
 * fixtures say which is running. What is started between two specs' tests may be
 * the first one's `afterAll` or the second one's `beforeAll`, or its top level, so
 * it is both's.
 *
 * Only the worker's own fixture may answer: a `createVariance` session closes
 * before the spec's hooks do, and what they start after it nobody hands over.
 */

import { resolve } from 'node:path';
import { joinedStarts, startedSince, unwatchStarted, watchStarted, type ObservedSubject, type SaidStarts } from '@variance-authority/sense/journal';

// A spec imports this package before its own first line runs. The runner's main
// process, which loads every spec and runs none, has no worker index.
if (process.env['TEST_WORKER_INDEX'] !== undefined) watchStarted();

/** Leave the worker's `child_process` alone, once its project is known to record nothing. */
export function recordsNothing(): void {
  unwatchStarted();
}

/** Whether this worker's fixture took on the answer: a worker that never runs it has only `createVariance`. */
let fixtureAnswers = false;

/**
 * What a recorder other than the worker's fixture says of its subjects: that
 * nobody watched, unless the fixture runs in this worker and answers for them.
 */
export function besideTheFixture(subjects: readonly ObservedSubject[]): readonly ObservedSubject[] {
  return fixtureAnswers ? subjects : subjects.map((subject) => ({ ...subject, startedPrograms: 'unwatched' }));
}

export interface StartedBySpec {
  /** Say that a test of `owner` begins, or ended: what was started since the last call is its. */
  readonly reach: (owner: string) => void;
  /** Each subject with what its spec started, once the worker ran its last. */
  readonly on: (subjects: readonly ObservedSubject[]) => readonly ObservedSubject[];
}

export function startedBySpec(root: string): StartedBySpec {
  fixtureAnswers = true;
  const byOwner = new Map<string, SaidStarts>();
  let last: string | undefined;
  const reach = (owner: string): void => {
    const before = last ?? owner;
    last = owner;
    const startedBy = startedSince(root);
    for (const one of new Set([before, owner])) byOwner.set(one, joinedStarts(byOwner.get(one) ?? [], startedBy(resolve(root, one))));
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
