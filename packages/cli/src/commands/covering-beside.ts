// compass: variance-authority.reach
/**
 * The mainline's record, as a question reads it in place of a checkout's own
 * that never loaded the asked file and keeps no ledger (`mainlineBeside` in
 * `suite-base.ts`).
 *
 * Such a record was laid on no base, so it holds only the test files that ran
 * here. Every other test is the mainline's to answer, and it answers through
 * the ordinary read: its own snapshot frames the file, its commit dates it, and
 * its runs say where each test ran. Two kinds of test are left out of it. A
 * test file the own record holds ran here and did not load the file, which is
 * what this checkout knows of it. A test file this checkout no longer has
 * cannot run here at all.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { ExecutionIndex } from '@variance-authority/sense/execution';

/**
 * `read` without the tests of the files `held` names or `root` no longer has,
 * and without the crossings they made. A module is left out only when every
 * crossing it had was theirs and none of its regions ran while it loaded: no
 * test left entered it.
 */
export function besideIndex<Read extends { readonly index: ExecutionIndex; readonly files: readonly string[] }>(
  read: Read,
  held: ReadonlySet<string>,
  root: string,
): Read {
  const { index } = read;
  const exists = new Map<string, boolean>();
  const kept = (file: string) => !held.has(file) && (exists.get(file) ?? exists.set(file, existsSync(join(root, file))).get(file)!);
  // Each kept test's place among the tests kept.
  const at = new Map<number, number>();
  const tests = index.tests.filter((test, from) => {
    if (!kept(test.file)) return false;
    at.set(from, at.size);
    return true;
  });
  if (tests.length === index.tests.length) return read;
  const gone = new Set<string>();
  const modules = index.modules.flatMap((module) => {
    let dropped = false;
    const blocks = module.blocks.map((block) => {
      const crossings = block.crossings.flatMap((crossing) => {
        const test = at.get(crossing.test);
        if (test === undefined) dropped = true;
        return test === undefined ? [] : [{ ...crossing, test }];
      });
      return { ...block, crossings };
    });
    const entered = blocks.some((block) => block.loaded === true || block.crossings.length > 0);
    if (!dropped || entered) return [{ file: module.file, blocks }];
    gone.add(module.file);
    return [];
  });
  return { ...read, index: { tests, modules }, files: read.files.filter((file) => !gone.has(file)) };
}
