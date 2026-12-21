import { describe, expect, it } from 'vitest';
import type { Protection } from '@variance-authority/sense/janus';
import type { Stop } from '@variance-authority/sense/janus-policy';
import { protectionText } from './proves-format.js';

const region = { file: 'src/a.ts', line: 1, end: 3, kind: 'function', key: 'a', name: 'a', others: 0 } as unknown as Protection['regions'][number]['region'];

describe('protectionText', () => {
  it('counts the tests that proved a fine break apart from those that noticed it by code and those that failed with no error named, counts under the break of a whole region only those that failed, names each break of a region on its own row by its change where it has one, counts the region once, names the breaks past the cap, counts the fine breaks a runner without the seam could not try, a canary that said nothing, and the tests left out', () => {
    const change = {
      text: '`&&` → `||`',
      column: 9,
      replacement: { before: 'a && b', after: '(a || b)' },
    };
    const protection: Protection = {
      file: 'test/a.test.ts',
      source: 'src/a.ts',
      tests: 6,
      left: ['fails: it stops with nothing broken (exit 1)'],
      regions: [
        { region, operator: 'returnsNothing', verdicts: new Map([['one', 'failed'], ['two', 'survived'], ['three', 'hung'], ['four', 'notReached'], ['six', 'unjudged'], ['seven', 'failed']]), stops: new Map([['one', { at: 'test/a.test.ts:4' }], ['seven', { at: 'src/a.ts:2' }]]) },
        { region: { ...region, line: 2, end: 2 }, operator: 'swapped', change, verdicts: new Map([['one', 'proven'], ['two', 'survived'], ['three', 'hung'], ['four', 'notReached'], ['five', 'noticed'], ['six', 'unjudged'], ['seven', 'failed']]), stops: new Map([['seven', { at: 'src/a.ts:2' }]]) },
        { region, operator: 'skipped', verdicts: new Map(), stops: new Map(), unbroken: 'the command could not be started' },
        { region: { ...region, line: 2, end: 2 }, operator: 'swapped', change, verdicts: new Map(), stops: new Map(), unbroken: 'its switch would join the preceding line' },
      ],
      regionCount: 1,
      canary: 'its run was still going at the deadline',
      pastCap: 1,
      unrepeated: 3,
      repeated: 0,
      reused: 0,
      runs: 1,
      took: { record: 100, verify: 400 },
    };

    expect(protectionText(protection, 20).split('\n')).toEqual([
      'test/a.test.ts  in src/a.ts  6 tests, 1 region, 1 run in 0.5 s',
      '',
      '  src/a.ts:1-3  function  returns nothing  2/6 failed: 1 at src/a.ts:2, 1 at test/a.test.ts:4; 1 hung, 1 not reached, 1 not judged; survived: two',
      '  src/a.ts:2  function  `&&` → `||` at column 9, replace "a && b" with "(a || b)"  1/7 proven; 1 noticed by code; 1 failed with no error named: 1 at src/a.ts:2; 1 hung, 1 not reached, 1 not judged; survived: two',
      '  src/a.ts:1-3  function  skipped  not broken: the command could not be started',
      '  src/a.ts:2  function  `&&` → `||` at column 9  not broken: its switch would join the preceding line',
      '  1 more break not tried: one ask gives at most 20 a run of their own, fewest other tests first',
      '  3 fine breaks not tried: the runner repeats no case in place, the only run a fine break gets',
      '',
      'Tests that survived a break, each with the breaks it survived of those that judged it:',
      '  2/2  test/a.test.ts  two',
      '',
      'The canary said nothing, so no survivor is vouched for: its run was still going at the deadline.',
      '',
      'Tests left out of every break:',
      '  fails: it stops with nothing broken (exit 1)',
      '',
      expect.stringContaining('A survivor is an assertion'),
      '',
    ]);
  });

  it('names the asked test, and no source when every file the test entered was asked', () => {
    const protection: Protection = { file: 'test/a.test.ts', test: 'adds', tests: 1, left: [], regions: [{ region, operator: 'returnsNothing', verdicts: new Map([['adds', 'failed']]), stops: new Map() }], regionCount: 1, pastCap: 0, unrepeated: 0, repeated: 0, runs: 1, reused: 0, took: { record: 0, verify: 0 } };

    expect(protectionText(protection, 20).split('\n').slice(0, 3)).toEqual(['test/a.test.ts  adds  1 test, 1 region, 1 run in 0.0 s', '', '  src/a.ts:1-3  function  returns nothing  1/1 failed']);
  });

  it('counts how the tests that proved a break stopped apart from those that noticed it by code, the most first, leaving out a test whose record does not say, and counting together the stops past the hows it names', () => {
    const stops = new Map<string, Stop>([['a', { at: 'test/b.test.ts:9' }], ['b', { at: 'src/a.ts:2' }], ['c', { at: 'test/a.test.ts:4' }], ['d', { at: 'test/a.test.ts:4' }], ['e', 'timedOut'], ['f', { at: 'src/a.ts:2' }], ['g', { at: 'test/a.test.ts:4' }], ['i', { at: 'src/c.ts:1' }]]);
    const proven = new Set(['c', 'd', 'g']);
    const verdicts = new Map([...stops.keys(), 'h'].map((name) => [name, proven.has(name) ? 'proven' : 'noticed'] as const));
    const protection: Protection = { file: 'test/a.test.ts', tests: 9, left: [], regions: [{ region, operator: 'bumped', change: { text: '`1` → `2`', column: 5 }, verdicts, stops }], regionCount: 1, pastCap: 0, unrepeated: 0, repeated: 0, runs: 1, reused: 0, took: { record: 0, verify: 0 } };

    expect(protectionText(protection, 20).split('\n')[2]).toBe('  src/a.ts:1-3  function  `1` → `2` at column 5  3/9 proven: 3 at test/a.test.ts:4; 6 noticed by code: 2 at src/a.ts:2, 1 at src/c.ts:1, 1 at test/b.test.ts:9, and 1 more');
  });

  it('names every test that survived a break once, below the rows, by the test file and its full name, the most survived first, with the breaks it survived of those that judged it', () => {
    const survivors = ['a > one', 'a > two', 'b three', 'c; four'];
    const protection: Protection = {
      file: 'test/a.test.ts', tests: 5, left: [], regionCount: 1, pastCap: 0, unrepeated: 0, repeated: 1, runs: 1, reused: 0, took: { record: 0, verify: 0 },
      regions: [
        { region, operator: 'returnsNothing', verdicts: new Map([...survivors.map((name) => [name, 'survived'] as const), ['five', 'failed']]), stops: new Map() },
        { region, operator: 'bumped', change: { text: '`1` → `2`', column: 5 }, verdicts: new Map([['b three', 'survived'], ['a > one', 'proven'], ['a > two', 'notReached'], ['c; four', 'unjudged']]), stops: new Map() },
      ],
    };

    const lines = protectionText(protection, 20).split('\n');
    expect(lines.slice(2, 10)).toEqual([
      '  src/a.ts:1-3  function  returns nothing  1/5 failed; survived: a > one; a > two; b three; and 1 more',
      '  src/a.ts:1-3  function  `1` → `2` at column 5  1/4 proven; 1 not reached, 1 not judged; survived: b three',
      '',
      'Tests that survived a break, each with the breaks it survived of those that judged it:',
      '  2/2  test/a.test.ts  b three',
      '  1/2  test/a.test.ts  a > one',
      '  1/1  test/a.test.ts  a > two',
      '  1/1  test/a.test.ts  c; four',
    ]);
  });

  it('counts the breaks one run judged apart from those that took a run of their own and those earlier asks answered, and leaves the runs out when none did', () => {
    const answer = (repeated: number, runs: number, reused = 0): string | undefined =>
      protectionText({ file: 'test/a.test.ts', tests: 1, left: [], regions: [], regionCount: 1, pastCap: 0, unrepeated: 0, repeated, runs, reused, took: { record: 200, verify: 1500 } }, 20).split('\n')[0];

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
