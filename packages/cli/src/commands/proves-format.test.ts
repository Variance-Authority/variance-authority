import { describe, expect, it } from 'vitest';
import type { Protection, Stop } from '@variance-authority/sense/test-selection';
import { protectionText } from './proves-format.js';

const region = { file: 'src/a.ts', line: 1, end: 3, kind: 'function', key: 'a', name: 'a', others: 0 } as unknown as Protection['regions'][number]['region'];

describe('protectionText', () => {
  it('counts each verdict of a break apart, names each break of a region on its own row, labels a predicted region and a verified break, counts the region once, names the breaks past the cap, the tests with no assertion count, a canary that said nothing, and the tests left out', () => {
    const protection: Protection = {
      file: 'test/a.test.ts',
      source: 'src/a.ts',
      tests: 5,
      left: ['fails: it stops with nothing broken (exit 1)'],
      regions: [
        { region, operator: 'returnsNothing', verdicts: new Map([['one', 'noticed'], ['two', 'survived'], ['three', 'hung'], ['four', 'notReached'], ['five', 'unjudged']]), stops: new Map() },
        { region, operator: 'throws', verdicts: new Map(), stops: new Map(), unbroken: 'the command could not be started' },
        { region, verdicts: new Map(), stops: new Map(), predicted: 'unnoticedByAssertion' },
      ],
      regionCount: 1,
      canary: 'its run was still going at the deadline',
      pastCap: 1,
      repeated: 0,
      reused: 0,
      runs: 1,
      uncounted: 2,
      took: { record: 100, verify: 400 },
    };

    expect(protectionText(protection, 20).split('\n')).toEqual([
      'test/a.test.ts  in src/a.ts  5 tests, 1 region, 1 run in 0.5 s',
      '',
      '  src/a.ts:1-3  function  returns nothing  verified: 1/5 noticed; 1 hung, 1 not reached, 1 not judged; survived: two',
      '  src/a.ts:1-3  function  throws  not broken: the command could not be started',
      '  src/a.ts:1-3  function  predicted: unnoticed by assertion; a crash may still notice',
      '  1 more break not tried: one ask gives at most 20 a run of their own, fewest other tests first',
      '',
      '2 of 4 tests carry no assertion count in the record, so no region they entered is predicted: their runner counts none, or the record was made before it did.',
      '',
      'The canary said nothing, so no survivor is vouched for: its run was still going at the deadline.',
      '',
      'Tests left out of every row:',
      '  fails: it stops with nothing broken (exit 1)',
      '',
      expect.stringContaining('A survivor is an assertion'),
      '',
    ]);
  });

  it('names the asked test, and no source when every file the test entered was asked', () => {
    const protection: Protection = { file: 'test/a.test.ts', test: 'adds', tests: 1, left: [], regions: [{ region, operator: 'returnsNothing', verdicts: new Map([['adds', 'noticed']]), stops: new Map() }], regionCount: 1, pastCap: 0, repeated: 0, runs: 1, reused: 0, uncounted: 0, took: { record: 0, verify: 0 } };

    expect(protectionText(protection, 20).split('\n').slice(0, 3)).toEqual(['test/a.test.ts  adds  1 test, 1 region, 1 run in 0.0 s', '', '  src/a.ts:1-3  function  returns nothing  verified: 1/1 noticed']);
  });

  it('counts how the tests that noticed a break stopped, the most first, leaving out a test whose record does not say, and counting together the stops past the hows it names', () => {
    const stops = new Map<string, Stop>([['a', { at: 'test/b.test.ts:9' }], ['b', 'onBreak'], ['c', { at: 'test/a.test.ts:4' }], ['d', { at: 'test/a.test.ts:4' }], ['e', 'timedOut'], ['f', 'onBreak'], ['g', { at: 'test/a.test.ts:4' }]]);
    const verdicts = new Map([...stops.keys(), 'h'].map((name) => [name, 'noticed'] as const));
    const protection: Protection = { file: 'test/a.test.ts', tests: 8, left: [], regions: [{ region, operator: 'throws', verdicts, stops }], regionCount: 1, pastCap: 0, repeated: 0, runs: 1, reused: 0, uncounted: 0, took: { record: 0, verify: 0 } };

    expect(protectionText(protection, 20).split('\n')[2]).toBe('  src/a.ts:1-3  function  throws  verified: 8/8 noticed: 3 at test/a.test.ts:4, 2 on the break, 1 at test/b.test.ts:9, and 1 more');
  });

  it('says one of several tests carries no assertion count in the singular', () => {
    const protection: Protection = { file: 'test/a.test.ts', tests: 3, left: [], regions: [], regionCount: 0, pastCap: 0, repeated: 0, runs: 0, reused: 0, uncounted: 1, took: { record: 0, verify: 0 } };

    expect(protectionText(protection, 20).split('\n')[3]).toBe('1 of 3 tests carries no assertion count in the record, so no region it entered is predicted: its runner counts none, or the record was made before it did.');
  });

  it('counts the breaks one run judged apart from those that took a run of their own and those earlier asks answered, and leaves the runs out when none did', () => {
    const answer = (repeated: number, runs: number, reused = 0): string | undefined =>
      protectionText({ file: 'test/a.test.ts', tests: 1, left: [], regions: [], regionCount: 1, pastCap: 0, repeated, runs, reused, uncounted: 0, took: { record: 200, verify: 1500 } }, 20).split('\n')[0];

    expect([answer(42, 2), answer(1, 1), answer(3, 0), answer(1, 2, 5), answer(0, 2, 1), answer(0, 0, 4)]).toEqual([
      'test/a.test.ts  1 test, 1 region, 42 breaks in shared runs and 2 in runs of their own, 1.7 s',
      'test/a.test.ts  1 test, 1 region, 1 break in shared runs and 1 in a run of its own, 1.7 s',
      'test/a.test.ts  1 test, 1 region, 3 breaks in shared runs, 1.7 s',
      'test/a.test.ts  1 test, 1 region, 1 break in shared runs and 2 in runs of their own, 5 breaks reused from earlier asks, 1.7 s',
      'test/a.test.ts  1 test, 1 region, 2 runs, 1 break reused from earlier asks, 1.7 s',
      'test/a.test.ts  1 test, 1 region, 4 breaks reused from earlier asks, 1.7 s',
    ]);
  });
});
