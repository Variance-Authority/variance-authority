import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { TestRunner } from 'vitest';

interface Swap { case: object; swapped: object }

/**
 * Says that the running test replays this exported case, and returns the case to replay.
 *
 * The plan job fails on a case no passing test has said. It then runs the replays again with
 * one answer of a case replaced by a wrong policy's, and fails when the replay still passes.
 * The replaced answer is in what this returns, so read the case from there, not from the import.
 */
export function replaying<Case extends object>(exported: Case): Case {
  const test = TestRunner.getCurrentTest();
  if (test === undefined) throw new Error('replaying() names the case of a running test, and no test is running');
  const meta = test.meta as { replayed?: object[] };
  (meta.replayed ??= []).push(exported);
  const file = process.env.TLA_PLAN_WRONG_ANSWERS;
  if (file === undefined) return exported;
  const swaps = JSON.parse(readFileSync(file, 'utf8')) as Swap[];
  return (swaps.find((swap) => isDeepStrictEqual(swap.case, exported))?.swapped ?? exported) as Case;
}
