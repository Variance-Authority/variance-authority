import { describe, expect, it } from 'vitest';
import type { Protection, Stop } from '@variance-authority/sense/test-selection';
import { protectionText } from './proves-format.js';

const region = { file: 'src/a.ts', line: 1, end: 3, kind: 'function', key: 'a', name: 'a', others: 0 } as unknown as Protection['regions'][number]['region'];

describe('protectionText', () => {
  it('counts each verdict of a break apart, names each break of a region on its own row, counts the region once, names the breaks past the cap, a canary that said nothing, and the tests left out', () => {
    const protection: Protection = {
      file: 'test/a.test.ts',
      source: 'src/a.ts',
      tests: 5,
      left: ['fails: it stops with nothing broken (exit 1)'],
      regions: [
        { region, operator: 'returnsNothing', verdicts: new Map([['one', 'noticed'], ['two', 'survived'], ['three', 'hung'], ['four', 'notReached'], ['five', 'unjudged']]), stops: new Map() },
        { region, operator: 'throws', verdicts: new Map(), stops: new Map(), unbroken: 'the command could not be started' },
      ],
      regionCount: 1,
      canary: 'its run was still going at the deadline',
      pastCap: 1,
      runs: 1,
      took: { record: 100, verify: 400 },
    };

    expect(protectionText(protection, 20).split('\n')).toEqual([
      'test/a.test.ts  in src/a.ts  5 tests, 1 region, 1 run in 0.5 s',
      '',
      '  src/a.ts:1-3  function  returns nothing  1/5 noticed; 1 hung, 1 not reached, 1 not judged; survived: two',
      '  src/a.ts:1-3  function  throws  not broken: the command could not be started',
      '  1 more break not tried: one ask runs at most 20, fewest other tests first',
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
    const protection: Protection = { file: 'test/a.test.ts', test: 'adds', tests: 1, left: [], regions: [{ region, operator: 'returnsNothing', verdicts: new Map([['adds', 'noticed']]), stops: new Map() }], regionCount: 1, pastCap: 0, runs: 1, took: { record: 0, verify: 0 } };

    expect(protectionText(protection, 20).split('\n').slice(0, 3)).toEqual(['test/a.test.ts  adds  1 test, 1 region, 1 run in 0.0 s', '', '  src/a.ts:1-3  function  returns nothing  1/1 noticed']);
  });

  it('counts how the tests that noticed a break stopped, the most first, leaving out a test whose record does not say, and counting together the stops past the hows it names', () => {
    const stops = new Map<string, Stop>([['a', { at: 'test/b.test.ts:9' }], ['b', 'onBreak'], ['c', { at: 'test/a.test.ts:4' }], ['d', { at: 'test/a.test.ts:4' }], ['e', 'timedOut'], ['f', 'onBreak'], ['g', { at: 'test/a.test.ts:4' }]]);
    const verdicts = new Map([...stops.keys(), 'h'].map((name) => [name, 'noticed'] as const));
    const protection: Protection = { file: 'test/a.test.ts', tests: 8, left: [], regions: [{ region, operator: 'throws', verdicts, stops }], regionCount: 1, pastCap: 0, runs: 1, took: { record: 0, verify: 0 } };

    expect(protectionText(protection, 20).split('\n')[2]).toBe('  src/a.ts:1-3  function  throws  8/8 noticed: 3 at test/a.test.ts:4, 2 on the break, 1 at test/b.test.ts:9, and 1 more');
  });
});
