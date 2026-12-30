// compass: variance-authority.reach
/**
 * The mainline's record, as a question reads it in place of a checkout's own
 * that never loaded the asked file and keeps no ledger (`mainlineBeside` in
 * `suite-base.ts`).
 *
 * Such a record may have been laid on no base, and then holds only the test
 * files that ran here. Every other test is the mainline's to answer, and it
 * answers through the ordinary read: its own snapshot frames the file, its
 * commit dates it, and its runs say where each test ran. Two kinds of test are
 * left out of it. A test file the own record holds ran here and did not load
 * the file, which is what this checkout knows of it. A test file this checkout
 * no longer has cannot run here at all.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ExecutionIndex } from '@variance-authority/sense/execution';
import { keepCases } from './covering-scope.js';

/** `index` without the cases of the test files `held` names or `root` no longer has. */
export function besideIndex(index: ExecutionIndex, held: ReadonlySet<string>, root: string): ExecutionIndex {
  const exists = new Map<string, boolean>();
  const kept = (file: string) => !held.has(file) && (exists.get(file) ?? exists.set(file, existsSync(join(root, file))).get(file)!);
  const ids = new Set(index.tests.flatMap((test) => (kept(test.file) ? [test.id] : [])));
  return ids.size === index.tests.length ? index : keepCases(index, ids);
}
