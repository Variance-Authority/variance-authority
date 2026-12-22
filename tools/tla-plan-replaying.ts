import { TestRunner } from 'vitest';

/**
 * Says that the running test replays this exported case. The plan job fails on a case no
 * passing test has said, so call it where the case is run, with the case as it was imported.
 */
export function replaying<Case extends object>(exported: Case): Case {
  const test = TestRunner.getCurrentTest();
  if (test === undefined) throw new Error('replaying() names the case of a running test, and no test is running');
  const meta = test.meta as { replayed?: object[] };
  (meta.replayed ??= []).push(exported);
  return exported;
}
