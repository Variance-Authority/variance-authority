import { describe, expect, it } from 'vitest';
import { EXTREME, type Served } from './extreme-policy.js';

const OWN: Served = { own: true, other: false, entered: true, ran: true };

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

describe('EXTREME.stop', () => {
  it('names a limit by how the attempt ended, any other failure by its frame, and nothing a record does not say', () => {
    const stopped = (last?: { ended: string; message?: string; frame?: string }) => EXTREME.stop({ stopped: true, text: OWN, ...(last === undefined ? {} : { last }) });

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
      EXTREME.verdict({ stopped: true, text: OWN, fine: true, asked: 'test/total.test.ts', ...(known === null ? {} : { sources: known }), last: { ended: 'failed', ...(error === undefined ? {} : { error }), ...(frame === undefined ? {} : { frame }) } });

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
    expect(EXTREME.verdict({ stopped: false, text: OWN })).toBe('survived');
    expect(EXTREME.verdict({ stopped: undefined, text: OWN })).toBe('unjudged');
  });

  it('reads every stop under the break of a whole region failed, wherever its error was thrown', () => {
    const under = (frame: string) => EXTREME.verdict({ stopped: true, text: OWN, asked: 'test/total.test.ts', sources: new Set(['src/total.ts']), last: { ended: 'failed', error: 'AssertionError', frame } });

    expect([under('test/total.test.ts:5'), under('test/helpers.ts:9'), under('src/total.ts:2')]).toEqual(['failed', 'failed', 'failed']);
  });

  it('leaves a pass unjudged when its run saw the function entered but not the broken site reached, and judges a stop in that run as any other', () => {
    expect(EXTREME.verdict({ stopped: false, text: OWN, unseen: true })).toBe('unjudged');
    expect(EXTREME.verdict({ stopped: true, text: OWN, fine: true, unseen: true, asked: 'test/a.test.ts', last: { ended: 'failed', error: 'AssertionError', frame: 'test/a.test.ts:3' } })).toBe('proven');
  });
});

describe('which ends EXTREME judges', () => {
  const ran = { ...OWN, entered: false };
  const ends = [{ stopped: true, alone: false }, { stopped: true, alone: true }, { stopped: false, alone: false }, { stopped: false, alone: true }];
  const counts = (text: Served | 'unnamed') => ends.map((end) => EXTREME.verdict({ ...end, text }) !== 'unjudged');

  it('ties an end to its run where the test itself entered the region in that text, beside other runs or alone', () => {
    expect(counts(OWN)).toEqual([true, true, true, true]);
  });

  it('takes a stop on a region that something else of the file ran only from a run alone, and never a pass', () => {
    expect(counts(ran)).toEqual([false, true, false, false]);
  });

  it('takes a stop whose record names no text only from a run alone', () => {
    expect(counts('unnamed')).toEqual([false, true, false, false]);
  });

  it('ties no end to a run that also held the file by another text, and none to a run nothing was read of', () => {
    expect(counts({ ...OWN, other: true })).toEqual([false, false, false, false]);
    expect(EXTREME.verdict({ stopped: true, alone: true })).toBe('unjudged');
    expect(EXTREME.verdict({ stopped: undefined, text: OWN, alone: true })).toBe('unjudged');
  });
});

describe('EXTREME.again', () => {
  it('sends a break again when none of its tests says anything, and never after a run alone', () => {
    const judged = { stopped: true, text: OWN };
    const silent = { stopped: true, text: { own: false, other: true, entered: false, ran: false } };

    expect(EXTREME.again([judged, judged])).toBe(false);
    expect(EXTREME.again([judged, silent])).toBe(false);
    expect(EXTREME.again([silent, silent])).toBe(true);
    // Every test hung, and a hang is an answer.
    expect(EXTREME.again([])).toBe(false);
    expect(EXTREME.again([{ ...silent, alone: true }])).toBe(false);
  });
});
