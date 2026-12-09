import { describe, expect, it } from 'vitest';
import { runnerEnded } from './completed.js';

/**
 * How an attempt ended, as the record keeps it, is Playwright's outcome: the
 * attempt's `status` read against its `expectedStatus`. A `test.fail()` case
 * whose body threw is one the runner passed, and one whose body passed is one
 * it failed.
 */

describe('the end of a Playwright attempt', () => {
  it('is its status when the runner expected it to pass', () => {
    expect(runnerEnded('passed', 'passed')).toBe('passed');
    expect(runnerEnded('failed', 'passed')).toBe('failed');
    expect(runnerEnded('timedOut', 'passed')).toBe('timedOut');
    expect(runnerEnded('interrupted', 'passed')).toBe('interrupted');
    expect(runnerEnded('skipped', 'skipped')).toBe('skipped');
  });

  it('is passed for a case expected to fail whose body failed, and failed for one whose body passed', () => {
    expect(runnerEnded('failed', 'failed')).toBe('passed');
    expect(runnerEnded('passed', 'failed')).toBe('failed');
  });

  it('stays the status the runner gave when it is neither the expected one nor a pass', () => {
    // A `test.fail()` case its limit stopped is not the failure it expected: Playwright reads it as unexpected.
    expect(runnerEnded('timedOut', 'failed')).toBe('timedOut');
  });
});
