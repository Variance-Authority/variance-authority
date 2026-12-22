import { describe, expect, it } from 'vitest';
import { EXTREME, overOwnText } from './extreme-policy.js';

describe('EXTREME.leftOut', () => {
  it('judges a test that ends clean in every unbroken run, and leaves out one that stops in all, in some, or in a run that leaves no record', () => {
    const ended = (exit: number, ...stopped: (boolean | undefined)[]) => EXTREME.leftOut(stopped.map((each) => ({ stopped: each, exit })), exit);

    expect(ended(0, false, false, false)).toBeUndefined();
    expect(ended(1, true, true)).toBe('it stops with nothing broken (exit 1)');
    expect(ended(1, false, true, true)).toMatch(/^it stops in 2 of 3 unbroken runs at once, so a break it stops on cannot be told from runs that collide/);
    expect(ended(0, false, undefined)).toBe('the command leaves no record of how it ended');
  });

  it('judges a test whose record says only that its body ended, when the run it ended in exited 0', () => {
    const body = (threw: boolean | undefined, exit: number) => EXTREME.leftOut([{ stopped: undefined, threw, exit }], exit);

    expect(body(false, 0)).toBeUndefined();
    expect([body(false, 1), body(undefined, 0), body(true, 0)]).toEqual(Array.from({ length: 3 }, () => 'the command leaves no record of how it ended'));
  });
});

describe('EXTREME.asksAlone', () => {
  // Each row is one test: whether it stopped in each unbroken run.
  const asksAlone = (...tests: (boolean | undefined)[][]) => EXTREME.asksAlone(tests.map((ends) => ends.map((stopped) => ({ stopped, exit: 1 }))));

  it('asks a run alone where a test ended clean in some unbroken runs and stopped, or left no record, in the others', () => {
    // A copy that could not start, as a server whose port a copy beside it holds, leaves no record of the test.
    expect([asksAlone([false, true, true, true]), asksAlone([false, undefined]), asksAlone([false, true, undefined]), asksAlone([false, false], [false, true])]).toEqual([true, true, true, true]);
    expect([asksAlone([false, false]), asksAlone([false]), asksAlone([false, false], [true, true])]).toEqual([false, false, false]);
  });

  it('asks a run alone where no test ended clean in any unbroken run, since the run that repeats cases went beside them all', () => {
    expect([asksAlone([true]), asksAlone([true, true]), asksAlone([undefined, undefined]), asksAlone([true, undefined], [true, true])]).toEqual([true, true, true, true]);
  });
});

describe('EXTREME.stop', () => {
  it('names a limit by how the attempt ended, any other failure by its frame, and nothing a record does not say', () => {
    const stopped = (last?: { ended: string; message?: string; frame?: string }) => EXTREME.stop({ stopped: true, over: true, ...(last === undefined ? {} : { last }) });

    expect(stopped({ ended: 'failed', message: 'Cannot read properties of undefined', frame: 'src/total.ts:2' })).toEqual({ at: 'src/total.ts:2' });
    expect(stopped({ ended: 'timedOut', frame: 'test/total.test.ts:4' })).toBe('timedOut');
    expect(stopped({ ended: 'failed', message: 'expected undefined to be 5', frame: 'test/total.test.ts:5' })).toEqual({ at: 'test/total.test.ts:5' });
    expect(stopped({ ended: 'failed', message: 'expected undefined to be 5' })).toBeUndefined();
    expect(stopped()).toBeUndefined();
  });
});

describe('EXTREME.verdict', () => {
  it('reads a stop under a fine break noticed when the language itself threw it, and any other named stop by where it was thrown: noticed by code in a file the record probes, proven in the test, a helper or a library alone; failed from a failure its runner names no error for, and survived or not reached from a test that passed', () => {
    const sources = new Set(['src/total.ts', 'src/log.ts']);
    const ended = (error: string | undefined, frame: string | undefined, known: ReadonlySet<string> | null = sources) =>
      EXTREME.verdict({ stopped: true, over: true, fine: true, asked: 'test/total.test.ts', ...(known === null ? {} : { sources: known }), last: { ended: 'failed', ...(error === undefined ? {} : { error }), ...(frame === undefined ? {} : { frame }) } });

    expect(ended('AssertionError', 'test/total.test.ts:5')).toBe('proven');
    // A check that throws a plain error is the test's judgement.
    expect(ended('Error', 'test/total.test.ts:5')).toBe('proven');
    // A line of the test, a helper or a library that could not run on what the break gave checked nothing.
    expect(['TypeError', 'SyntaxError', 'ReferenceError', 'RangeError'].map((name) => ended(name, 'test/total.test.ts:5'))).toEqual(['noticed', 'noticed', 'noticed', 'noticed']);
    expect([ended('TypeError', 'test/helpers.ts:9'), ended('SyntaxError', undefined)]).toEqual(['noticed', 'noticed']);
    expect(ended('AssertionError', 'test/helpers.ts:9')).toBe('proven');
    // A throw with no frame in the checkout came from a library alone, such as a property runner the test hands its body to.
    expect(ended('Error', undefined)).toBe('proven');
    // The asked source, or one it calls, crashing on what the break gave, whatever its error is named.
    expect(ended('TypeError', 'src/total.ts:2')).toBe('noticed');
    expect(ended('AssertionError', 'src/total.ts:2')).toBe('noticed');
    expect(ended('TypeError', 'src/log.ts:4')).toBe('noticed');
    // Where the record names no source, a throw outside the asked test file cannot be told from a crash.
    expect(ended('AssertionError', 'test/helpers.ts:9', null)).toBe('noticed');
    expect(ended('AssertionError', 'test/total.test.ts:5', null)).toBe('proven');
    // A failure its runner names no error for, as every failure under Playwright, is neither an assertion nor shown to be none.
    expect(ended(undefined, 'test/total.test.ts:5')).toBe('failed');
    expect(ended(undefined, 'src/total.ts:2')).toBe('failed');
    expect(EXTREME.verdict({ stopped: false, over: true })).toBe('survived');
    expect(EXTREME.verdict({ stopped: undefined, over: true })).toBe('unjudged');
  });

  it('reads every stop under the break of a whole region failed, wherever its error was thrown', () => {
    const under = (frame: string) => EXTREME.verdict({ stopped: true, over: true, asked: 'test/total.test.ts', sources: new Set(['src/total.ts']), last: { ended: 'failed', error: 'AssertionError', frame } });

    expect([under('test/total.test.ts:5'), under('test/helpers.ts:9'), under('src/total.ts:2')]).toEqual(['failed', 'failed', 'failed']);
  });

  it('leaves a pass unjudged when its run saw the function entered but not the broken site reached, and judges a stop in that run as any other', () => {
    expect(EXTREME.verdict({ stopped: false, over: true, unseen: true })).toBe('unjudged');
    expect(EXTREME.verdict({ stopped: true, over: true, fine: true, unseen: true, asked: 'test/a.test.ts', last: { ended: 'failed', error: 'AssertionError', frame: 'test/a.test.ts:3' } })).toBe('proven');
  });
});

describe('overOwnText', () => {
  const entered = { own: true, other: false, entered: true, ran: true };
  const ran = { ...entered, entered: false };

  it('ties an end to its run where the test itself entered the region in that text, beside other runs or alone', () => {
    expect([true, false].flatMap((stopped) => [false, true].map((alone) => overOwnText(entered, stopped, alone)))).toEqual([true, true, true, true]);
  });

  it('takes a stop on a region that something else of the file ran only from a run alone, and never a pass', () => {
    expect([overOwnText(ran, true, false), overOwnText(ran, true, true), overOwnText(ran, false, true), overOwnText(ran, undefined, true)]).toEqual([false, true, false, false]);
  });

  it('ties no end to a run that also held the file by another text', () => {
    expect(overOwnText({ ...entered, other: true }, true, true)).toBe(false);
  });
});
