import { describe, expect, it } from 'vitest';
import { jestAttempts } from './jest-attempts.js';

const failed = [{ attempt: 1, ended: 'failed' }, { attempt: 2, ended: 'passed' }];

describe('the attempts Jest reports', () => {
  it('are its invocations: the earlier ones failed and untimed, the last one as the case ended', () => {
    expect(jestAttempts({ status: 'passed', invocations: 2, failureMessages: [] })).toEqual(failed);
    expect(jestAttempts({ status: 'failed', invocations: 2, failureMessages: ['Error: boom\n    at run (/repo/a.test.ts:3:1)'] })).toEqual([
      { attempt: 1, ended: 'failed' },
      { attempt: 2, ended: 'failed', message: 'Error: boom', stack: 'Error: boom\n    at run (/repo/a.test.ts:3:1)' },
    ]);
  });

  it('name what an earlier one failed with only when Jest kept one reason for each', () => {
    const reason = 'Error: thrown: "Exceeded timeout of 100 ms for a test."\n    at /repo/a.test.ts:3:1';
    expect(jestAttempts({ status: 'passed', invocations: 2, retryReasons: [reason] })![0]).toEqual({
      attempt: 1, ended: 'failed', message: 'Error: thrown: "Exceeded timeout of 100 ms for a test."', stack: reason,
    });
    expect(jestAttempts({ status: 'passed', invocations: 3, retryReasons: [reason, reason, reason] })!.map((one) => one.message))
      .toEqual([undefined, undefined, undefined]);
  });

  it('count the assertions of the last one only when it passed, and of no earlier one', () => {
    expect(jestAttempts({ status: 'passed', invocations: 2, numPassingAsserts: 3 })).toEqual([failed[0], { ...failed[1], assertions: 3 }]);
    expect(jestAttempts({ status: 'failed', invocations: 1, numPassingAsserts: 2, failureMessages: ['Error: boom'] })![0]!.assertions)
      .toBeUndefined();
    expect(jestAttempts({ status: 'passed', invocations: 1 })![0]!.assertions).toBeUndefined();
  });

  it('count none of a `test.failing` case, which passes when its assertion fails', () => {
    expect(jestAttempts({ status: 'passed', invocations: 1, numPassingAsserts: 0, failing: true })![0]!.assertions).toBeUndefined();
  });

  it('are absent from a result that counts no invocations', () => {
    expect(jestAttempts({ status: 'passed' })).toBeUndefined();
  });
});
