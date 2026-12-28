/**
 * One reading of each suite's case record, shared by the questions that ask it
 * of a record's cases alone: where a suite that holds none says why.
 */

// compass: variance-authority.reach

import { keepsCases } from './test-selection/case-record.js';
import { recordRead, recordWalked } from './test-selection/local-view-read.js';
import { declaredSuites } from './test-selection/suites.js';

/** What one suite's record answered, or why it holds no answer. */
export type SuiteCases<Answer> = {
  /** The suite, absent where the root config declares none. */
  readonly suite?: string;
  /** The record read. */
  readonly recording: string;
} & (Answer | {
  readonly unread: string;
  /** Set where a record is there and could not be read, so its cases are unknown; one that kept none has none. */
  readonly unreadable?: true;
});

/**
 * `read` over the nearest record of each suite the root config declares, or the
 * one record of a repository that declares none. A record that kept no cases,
 * and one that could not be read, each answer with why; `read` is handed a file
 * whose header does not read, and refuses it on its own terms.
 */
export function eachSuiteCases<Answer extends object>(root: string, read: (recording: string) => Answer, found: typeof recordWalked = recordRead): readonly SuiteCases<Answer>[] {
  const suites = declaredSuites(root)?.map((declared) => declared.name) ?? [undefined];
  return suites.map((suite) => {
    const named = suite === undefined ? {} : { suite };
    const recording = found(root, { suite }).file;
    try {
      if (keepsCases(recording) === false) return { ...named, recording, unread: 'no run kept its cases there' };
      return { ...named, recording, ...read(recording) };
    } catch (error) {
      return { ...named, recording, unread: error instanceof Error ? error.message : String(error), unreadable: true };
    }
  });
}
