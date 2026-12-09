import { describe, expect, it } from 'vitest';
import { EXTREME } from './extreme-policy.js';

describe('EXTREME.leftOut', () => {
  it('judges a test that ends clean in every unbroken run, and leaves out one that stops in all, in some, or in a run that leaves no record', () => {
    expect(EXTREME.leftOut([false, false, false], 0)).toBeUndefined();
    expect(EXTREME.leftOut([true, true], 1)).toBe('it stops with nothing broken (exit 1)');
    expect(EXTREME.leftOut([false, true, true], 1)).toMatch(/^it stops in 2 of 3 unbroken runs at once, so a break it stops on cannot be told from runs that collide/);
    expect(EXTREME.leftOut([false, undefined], 0)).toBe('the command leaves no record of how it ended');
  });
});

describe('EXTREME.stop', () => {
  it('names a limit by how the attempt ended, any other failure by its frame, and nothing a record does not say', () => {
    const stopped = (last?: { ended: string; message?: string; frame?: string }) => EXTREME.stop({ stopped: true, entered: true, ...(last === undefined ? {} : { last }) });

    expect(stopped({ ended: 'failed', message: 'Cannot read properties of undefined', frame: 'src/total.ts:2' })).toEqual({ at: 'src/total.ts:2' });
    expect(stopped({ ended: 'timedOut', frame: 'test/total.test.ts:4' })).toBe('timedOut');
    expect(stopped({ ended: 'failed', message: 'expected undefined to be 5', frame: 'test/total.test.ts:5' })).toEqual({ at: 'test/total.test.ts:5' });
    expect(stopped({ ended: 'failed', message: 'expected undefined to be 5' })).toBeUndefined();
    expect(stopped()).toBeUndefined();
  });
});

describe('EXTREME.verdict', () => {
  it('reads proven only from a failure in the asked test file that its runner names an assertion, noticed by code from any other named stop, failed from a failure its runner names no error for, and survived or not reached from a test that passed', () => {
    const ended = (error: string | undefined, frame: string | undefined) =>
      EXTREME.verdict({ stopped: true, entered: true, asked: 'test/total.test.ts', last: { ended: 'failed', ...(error === undefined ? {} : { error }), ...(frame === undefined ? {} : { frame }) } });

    expect(ended('AssertionError', 'test/total.test.ts:5')).toBe('proven');
    expect(ended('AssertionError', 'test/total.test.tsx:5')).toBe('noticed');
    // An assertion in a helper, or in the code itself, is not the asked test's.
    expect(ended('AssertionError', 'test/helpers.ts:9')).toBe('noticed');
    expect(ended('TypeError', 'test/total.test.ts:5')).toBe('noticed');
    expect(ended('TypeError', 'src/total.ts:2')).toBe('noticed');
    // A failure its runner names no error for, as every failure under Playwright, is neither an assertion nor shown to be none.
    expect(ended(undefined, 'test/total.test.ts:5')).toBe('failed');
    expect(ended(undefined, 'src/total.ts:2')).toBe('failed');
    expect(ended('AssertionError', undefined)).toBe('noticed');
    expect(EXTREME.verdict({ stopped: false, entered: true })).toBe('survived');
    expect(EXTREME.verdict({ stopped: false, entered: false })).toBe('notReached');
    expect(EXTREME.verdict({ stopped: undefined, entered: true })).toBe('unjudged');
  });

  it('leaves a pass unjudged when its run saw the function entered but not the broken site reached, and judges a stop in that run as any other', () => {
    expect(EXTREME.verdict({ stopped: false, entered: true, unseen: true })).toBe('unjudged');
    expect(EXTREME.verdict({ stopped: false, entered: false, unseen: true })).toBe('notReached');
    expect(EXTREME.verdict({ stopped: true, entered: true, unseen: true, asked: 'test/a.test.ts', last: { ended: 'failed', error: 'AssertionError', frame: 'test/a.test.ts:3' } })).toBe('proven');
  });
});

describe('EXTREME.predicted', () => {
  it('predicts a region from a passed attempt that counted no assertion, and from nothing else', () => {
    expect(EXTREME.predicted({ ended: 'passed', assertions: 0 })).toBe('noExpectRan');
    expect(EXTREME.predicted({ ended: 'passed', assertions: 1 })).toBeUndefined();
    expect(EXTREME.predicted({ ended: 'passed' })).toBeUndefined();
    expect(EXTREME.predicted({ ended: 'failed', assertions: 0 })).toBeUndefined();
    expect(EXTREME.predicted(undefined)).toBeUndefined();
  });
});

describe('EXTREME.uncounted', () => {
  it('counts apart a test with no kept attempt or a passed one nobody counted, and not one that failed or was counted', () => {
    expect(EXTREME.uncounted(undefined)).toBe(true);
    expect(EXTREME.uncounted({ ended: 'passed' })).toBe(true);
    expect(EXTREME.uncounted({ ended: 'passed', assertions: 0 })).toBe(false);
    expect(EXTREME.uncounted({ ended: 'failed' })).toBe(false);
  });
});
