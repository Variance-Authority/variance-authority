// compass: variance-authority.reach
/**
 * The mainline's record, as a question reads it in place of a checkout's own
 * that never loaded the asked file and says it holds part of the suite
 * (`SuiteBase`'s `beside` in `suite-base.ts`).
 *
 * Such a record was laid on no base, and holds only the test files that ran
 * here. Every other test is the mainline's to answer, and it
 * answers through the ordinary read: its own snapshot frames the file, its
 * commit dates it, and its runs say where each test ran. Two kinds of test are
 * left out of it, their cases and their loads alike. A test file the own record
 * holds ran here and did not load the file, which is what this checkout knows
 * of it. A test file this checkout no longer has cannot run here at all.
 */

import type { ExecutionIndex } from '@variance-authority/sense/execution';
import { keepCases } from './covering-scope.js';

/**
 * Whether the mainline answers for `file` beside the own record: a test file
 * the own record does not hold, which the checkout still has (`exists`, asked
 * once a file).
 */
export function answersBeside(held: ReadonlySet<string>, exists: (file: string) => boolean): (file: string) => boolean {
  const known = new Map<string, boolean>();
  return (file) => !held.has(file) && (known.get(file) ?? known.set(file, exists(file)).get(file)!);
}

/**
 * `index` with only the cases `answers` keeps. Every module stays: a module
 * no kept case crossed is answered *none of them entered it*, which is what
 * the mainline knows of those tests.
 */
export function besideIndex(index: ExecutionIndex, answers: (file: string) => boolean): ExecutionIndex {
  const ids = new Set(index.tests.flatMap((test) => (answers(test.file) ? [test.id] : [])));
  return ids.size === index.tests.length ? index : keepCases(index, ids);
}
