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
  it('names a stop on the break by its message, a limit by how the attempt ended, any other failure by its frame, and nothing a record does not say', () => {
    const stopped = (last?: { ended: string; message?: string; frame?: string }) => EXTREME.stop({ stopped: true, entered: true, ...(last === undefined ? {} : { last }) });

    expect(stopped({ ended: 'failed', message: 'variance proves: broken', frame: 'src/total.ts:2' })).toBe('onBreak');
    expect(stopped({ ended: 'timedOut', frame: 'test/total.test.ts:4' })).toBe('timedOut');
    expect(stopped({ ended: 'failed', message: 'expected undefined to be 5', frame: 'test/total.test.ts:5' })).toEqual({ at: 'test/total.test.ts:5' });
    expect(stopped({ ended: 'failed', message: 'expected undefined to be 5' })).toBeUndefined();
    expect(stopped()).toBeUndefined();
  });
});

describe('EXTREME.predicted', () => {
  it('predicts a region from a passed attempt that counted no assertion, and from nothing else', () => {
    expect(EXTREME.predicted({ ended: 'passed', assertions: 0 })).toBe('unnoticedByAssertion');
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
