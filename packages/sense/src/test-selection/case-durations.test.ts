import { describe, expect, it } from 'vitest';
import { caseDurations, caseLimits, finishedCase, reportedCases, taskCases, UNTIMED, vitestAttempts } from './case-durations.js';

const root = '/repo';
const file = '/repo/test/a.test.ts';
const path = 'test/a.test.ts';

describe('each case\'s duration, joined to the case the scope recorded', () => {
  it('matches by the runner\'s id where both sides carry one, and by name otherwise', () => {
    const durations = caseDurations([{
      filepath: file,
      cases: [{ name: 'reads', id: 'x1', duration: 30 }, { name: 'writes', duration: 7 }],
    }], root);

    expect(durations(path, 'renamed on the scope side', 'x1')).toBe(30);
    expect(durations(path, 'writes', 'no such id')).toBe(7);
    expect(durations(path, 'never ran', 'no such id')).toBeUndefined();
  });

  it('sums a case two projects both ran, and leaves it untimed when either did not time it', () => {
    const twice = (second: number | undefined) => caseDurations([
      { filepath: file, cases: [{ name: 'reads', duration: 30 }] },
      { filepath: file, cases: [finishedCase('reads', undefined, second)] },
    ], root);

    expect(twice(12)(path, 'reads', 'id')).toBe(42);
    expect(twice(undefined)(path, 'reads', 'id')).toBeUndefined();
  });

  it('leaves untimed a name one file declares twice, since it cannot say which of the two it is', () => {
    const durations = caseDurations([{
      filepath: file,
      cases: [{ name: 'reads', duration: 30 }, { name: 'reads', duration: 5 }],
    }], root);

    expect(durations(path, 'reads', 'id')).toBeUndefined();
  });

  it('leaves untimed every case of a file announced with no cases, even when another project timed it', () => {
    const durations = caseDurations([
      { filepath: file, cases: [{ name: 'reads', duration: 30 }] },
      { filepath: file },
    ], root);

    expect(durations(path, 'reads', 'id')).toBeUndefined();
    expect(UNTIMED(path, 'reads', 'id')).toBeUndefined();
  });

  it('keeps no duration a runner could not have meant', () => {
    expect([-1, Number.NaN, 'soon', undefined].map((said) => 'duration' in finishedCase('a', undefined, said)))
      .toEqual([false, false, false, false]);
  });

  it('names a Vitest task tree\'s leaves by the suites between, as the case scope does', () => {
    expect(taskCases({
      tasks: [
        { name: 'reads', tasks: [{ name: 'twice', id: 't1', result: { duration: 4 } }] },
        { name: 'writes', id: 't2' },
      ],
    } as never)).toEqual({
      cases: [{ name: 'reads > twice', id: 't1', duration: 4 }, { name: 'writes', id: 't2' }],
    });
  });
});

describe('the limit each case ran under, joined to the case the scope recorded', () => {
  it('answers by file and name, the longest where two projects ran it, and nothing for a case with none', () => {
    const limits = caseLimits([
      { filepath: file, cases: [{ name: 'reads', limit: 5000 }, { name: 'writes' }] },
      { filepath: file, cases: [{ name: 'reads', limit: 8000 }] },
    ], root);

    expect(limits(path, 'reads')).toBe(8000);
    expect(limits(path, 'writes')).toBeUndefined();
    expect(limits(path, 'never ran')).toBeUndefined();
  });

  it('says nothing for a name one file declares twice, since it cannot say which of the two it is', () => {
    const limits = caseLimits([{ filepath: file, cases: [{ name: 'reads', limit: 5000 }, { name: 'reads', limit: 6000 }] }], root);

    expect(limits(path, 'reads')).toBeUndefined();
  });
});

describe('the attempts Vitest reports', () => {
  const pending = () => ({ state: 'pending' });
  it('are each its own state, first error and duration, a skip on the retry included', () => {
    expect(vitestAttempts({ result: pending, attempts: () => [
      { state: 'failed', errors: [{ message: 'Test timed out in 100ms.', stack: 'Error\n    at /repo/a.test.ts:3:1' }, { message: 'second' }], duration: 104.6 },
      { state: 'skipped', errors: undefined, duration: 0 },
    ] })).toEqual([
      { attempt: 1, ended: 'failed', duration: 105, message: 'Test timed out in 100ms.', stack: 'Error\n    at /repo/a.test.ts:3:1' },
      { attempt: 2, ended: 'skipped', duration: 0 },
    ]);
  });

  it('count each one\'s assertions as the case runner left them, try by try, and none where a try or the whole count is missing', () => {
    const reported = [{ state: 'failed' }, { state: 'passed' }];
    const left = (assertions: unknown) => vitestAttempts({ result: pending, attempts: () => reported, meta: () => ({ varianceAuthority: { assertions } }) })!.map((one) => one.assertions);
    expect(left([2, 0])).toEqual([2, 0]);
    expect(left([null, 3])).toEqual([undefined, 3]);
    expect(left([1])).toEqual([undefined, undefined]);
    expect(left([2 ** 32, -1])).toEqual([undefined, undefined]);
    expect(vitestAttempts({ result: pending, attempts: () => reported, meta: () => ({}) })!.map((one) => one.assertions)).toEqual([undefined, undefined]);
  });

  it('are absent from a Vitest whose test case counts none', () => {
    expect(vitestAttempts({ result: pending })).toBeUndefined();
  });

  it('are the case\'s result alone under a Vitest that counts none, where it says the case ran once and finished, and absent where it ran again or did not finish', () => {
    const failure = { name: 'Error', message: 'Property failed after 1 tests', stack: 'Error: Property failed\n    at /repo/test/a.test.ts:3:1' };
    type Case = { state: string; errors?: readonly object[] };
    const module = (result: Case, diagnostic?: { retryCount: number; repeatCount: number }, attempts?: readonly Case[]) => ({
      moduleId: file,
      children: { allTests: () => [{
        id: 'x1', fullName: 'reads', result: () => result,
        diagnostic: () => (diagnostic === undefined ? undefined : { duration: 11.6, ...diagnostic }),
        ...(attempts === undefined ? {} : { attempts: () => attempts }),
      }] },
    });
    const once = { retryCount: 0, repeatCount: 0 };
    const failed = { state: 'failed', errors: [failure] };
    const attemptsOf = (...args: Parameters<typeof module>) => reportedCases(module(...args)).cases?.[0]?.attempts;
    expect(attemptsOf(failed, once)).toEqual([{ attempt: 1, ended: 'failed', duration: 12, message: 'Property failed after 1 tests', error: 'Error', stack: failure.stack }]);
    expect(attemptsOf({ state: 'passed' }, once)).toEqual([{ attempt: 1, ended: 'passed', duration: 12 }]);
    expect(attemptsOf(failed, { retryCount: 1, repeatCount: 0 })).toBeUndefined();
    expect(attemptsOf(failed, { retryCount: 0, repeatCount: 2 })).toBeUndefined();
    expect(attemptsOf(failed)).toBeUndefined();
    expect(attemptsOf({ state: 'pending' }, once)).toBeUndefined();
    expect(attemptsOf(failed, once, [{ state: 'failed' }, { state: 'passed' }])?.map((one) => one.ended)).toEqual(['failed', 'passed']);
  });
});
