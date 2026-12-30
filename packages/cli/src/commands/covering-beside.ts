// compass: variance-authority.reach
/**
 * The mainline's record, as a question reads it in place of a checkout's own
 * that never loaded the asked file and says it holds part of the suite
 * (`mainlineBeside` in `suite-base.ts`).
 *
 * Such a record was laid on no base, and holds only the test files that ran
 * here. Every other test is the mainline's to answer, and it
 * answers through the ordinary read: its own snapshot frames the file, its
 * commit dates it, and its runs say where each test ran. Two kinds of test are
 * left out of it, their cases and their loads alike. A test file the own record
 * holds ran here and did not load the file, which is what this checkout knows
 * of it. A test file this checkout no longer has cannot run here at all.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ExecutionIndex } from '@variance-authority/sense/execution';
import { keepCases } from './covering-scope.js';

/**
 * Whether the mainline answers for `file` beside the own record: a test file
 * the own record does not hold, which `root` still has.
 */
export function answersBeside(held: ReadonlySet<string>, root: string): (file: string) => boolean {
  const exists = new Map<string, boolean>();
  return (file) => !held.has(file) && (exists.get(file) ?? exists.set(file, existsSync(join(root, file))).get(file)!);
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
