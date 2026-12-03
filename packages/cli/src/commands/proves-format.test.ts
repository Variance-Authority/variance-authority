import { describe, expect, it } from 'vitest';
import type { Protection } from '@variance-authority/sense/test-selection';
import { protectionText } from './proves-format.js';

const region = { file: 'src/a.ts', line: 1, end: 3, kind: 'function', key: 'a', name: 'a', others: 0 } as unknown as Protection['regions'][number]['region'];

describe('protectionText', () => {
  it('counts each verdict of a region apart, names the regions past the cap and the tests left out', () => {
    const protection: Protection = {
      file: 'test/a.test.ts',
      source: 'src/a.ts',
      tests: 5,
      left: ['fails: it stops with nothing broken (exit 1)'],
      regions: [{ region, verdicts: new Map([['one', 'noticed'], ['two', 'survived'], ['three', 'hung'], ['four', 'notReached'], ['five', 'unjudged']]) }],
      pastCap: 1,
      runs: 1,
      took: { record: 100, verify: 400 },
    };

    expect(protectionText(protection, 20).split('\n')).toEqual([
      'test/a.test.ts  in src/a.ts  5 tests, 1 region, 1 run in 0.5 s',
      '',
      '  src/a.ts:1-3  function  returns nothing  1/5 noticed, 1 hung, 1 not reached, 1 not judged; survived: two',
      '  1 more region not tried: one ask breaks at most 20, fewest other tests first',
      '',
      'Tests left out of every row:',
      '  fails: it stops with nothing broken (exit 1)',
      '',
      expect.stringContaining('A survivor is an assertion'),
      '',
    ]);
  });

  it('names the asked test, and no source when every file the test entered was asked', () => {
    const protection: Protection = { file: 'test/a.test.ts', test: 'adds', tests: 1, left: [], regions: [{ region, verdicts: new Map([['adds', 'noticed']]) }], pastCap: 0, runs: 1, took: { record: 0, verify: 0 } };

    expect(protectionText(protection, 20).split('\n').slice(0, 3)).toEqual(['test/a.test.ts  adds  1 test, 1 region, 1 run in 0.0 s', '', '  src/a.ts:1-3  function  returns nothing  1/1 noticed']);
  });
});
