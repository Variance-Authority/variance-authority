import { describe, expect, it } from 'vitest';
import { jestAttempts } from './jest-attempts.js';

const failed = [{ attempt: 1, ended: 'failed' }, { attempt: 2, ended: 'passed' }];

describe('the attempts Jest reports', () => {
  it('are its invocations: the earlier ones failed and untimed, the last one as the case ended', () => {
    expect(jestAttempts({ status: 'passed', invocations: 2, failureMessages: [] }, false)).toEqual(failed);
    expect(jestAttempts({ status: 'failed', invocations: 2, failureMessages: ['Error: boom\n    at run (/repo/a.test.ts:3:1)'] }, false)).toEqual([
      { attempt: 1, ended: 'failed' },
      { attempt: 2, ended: 'failed', message: 'Error: boom', stack: 'Error: boom\n    at run (/repo/a.test.ts:3:1)' },
    ]);
  });

  // A worker hands each error over as JSON, which keeps only its own enumerable fields: a `TypeError` arrives as `{}`.
  it('name the last one an assertion only by the result an expect\'s matcher left, since Jest\'s class keeps the name `Error`', () => {
    const last = (detail: unknown) => jestAttempts({ status: 'failed', invocations: 1, failureMessages: ['Error: boom'], failureDetails: [detail] }, false)![0]!.error;
    expect(last({ matcherResult: { pass: false } })).toBe('JestAssertionError');
    expect(last({ name: 'TypeError', message: 'x is undefined' })).toBe('TypeError');
    expect(last({})).toBeUndefined();
    expect(last('thrown')).toBeUndefined();
  });

  it('name what an earlier one failed with only when Jest kept one reason for each', () => {
    const reason = 'Error: thrown: "Exceeded timeout of 100 ms for a test."\n    at /repo/a.test.ts:3:1';
    expect(jestAttempts({ status: 'passed', invocations: 2, retryReasons: [reason] }, false)![0]).toEqual({
      attempt: 1, ended: 'failed', message: 'Error: thrown: "Exceeded timeout of 100 ms for a test."', stack: reason,
    });
    expect(jestAttempts({ status: 'passed', invocations: 3, retryReasons: [reason, reason, reason] }, false)!.map((one) => one.message))
      .toEqual([undefined, undefined, undefined]);
  });

  it('count the assertions of the last one only when it passed, and of no earlier one', () => {
    expect(jestAttempts({ status: 'passed', invocations: 2, numPassingAsserts: 3 }, false)).toEqual([failed[0], { ...failed[1], assertions: 3 }]);
    expect(jestAttempts({ status: 'failed', invocations: 1, numPassingAsserts: 2, failureMessages: ['Error: boom'] }, false)![0]!.assertions)
      .toBeUndefined();
    expect(jestAttempts({ status: 'passed', invocations: 1 }, false)![0]!.assertions).toBeUndefined();
  });

  it('count none of a `test.failing` case, which passes when its assertion fails', () => {
    expect(jestAttempts({ status: 'passed', invocations: 1, numPassingAsserts: 0, failing: true }, false)![0]!.assertions).toBeUndefined();
  });

  it('count none of a case declared concurrent, whose count the cases beside it share', () => {
    expect(jestAttempts({ status: 'passed', invocations: 1, numPassingAsserts: 2 }, true)![0]!.assertions).toBeUndefined();
  });

  it('are absent from a result that counts no invocations', () => {
    expect(jestAttempts({ status: 'passed' }, false)).toBeUndefined();
  });
});
