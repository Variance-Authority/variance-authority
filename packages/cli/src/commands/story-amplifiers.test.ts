import { describe, expect, it } from 'vitest';
import type { Amplifiers } from '@variance-authority/sense/story';
import { parseArgs } from '../parse.js';
import { formatStory } from './story.js';
import { CALL_LIMIT } from './story-rows.js';

const worst = (n: number) => ({ file: 'src/list.test.ts', name: `appends ${n}`, callsPerEntry: n, visitsPerCall: (n + 1) / 2 + 1 });
const AMPLIFIERS: Amplifiers = {
  stories: 4,
  edges: 4,
  partial: 1,
  unresolved: 1,
  unreadable: 0,
  found: [
    {
      caller: { file: 'src/list.ts', name: 'List/appendAll', startLine: 10, endLine: 14 },
      callee: { file: 'src/list.ts', name: 'List/append', startLine: 20, endLine: 26 },
      stories: 3,
      beyond: 180.5,
      callsPerEntry: [4, 16],
      visitsPerCall: [3.5, 9.5],
      quadratic: true,
      driven: false,
      growing: 1,
      growingIn: [{ file: 'src/list.test.ts', name: 'appends 16' }],
      worst: [worst(16), worst(8)],
      scale: [],
    },
    {
      caller: { file: 'src/shards.ts', name: 'landCases', startLine: 40, endLine: 52 },
      callee: { file: 'src/shards.ts', name: 'layCases', startLine: 60, endLine: 71 },
      through: { file: 'src/shards.ts', name: 'landShard', startLine: 54, endLine: 58 },
      stories: 21,
      beyond: 62,
      callsPerEntry: [1, 2],
      visitsPerCall: [30, 62],
      quadratic: false,
      driven: false,
      growing: 0,
      growingIn: [],
      worst: [{ file: 'src/land.test.ts', name: 'lands two shards', callsPerEntry: 2, visitsPerCall: 62 }],
      scale: [
        { file: 'src/land.test.ts', name: 'lands two shards', line: 18 },
        { file: 'src/merge.test.ts', name: 'merges', project: 'node', line: 7 },
      ],
    },
    {
      callee: { file: 'src/list.ts', name: 'List/size', startLine: 30, endLine: 30 },
      stories: 1,
      beyond: 2,
      callsPerEntry: [3, 3],
      visitsPerCall: [1, 1],
      quadratic: false,
      driven: false,
      growing: 0,
      growingIn: [],
      worst: [{ file: 'src/list.test.ts', name: 'sizes', project: 'node', callsPerEntry: 3, visitsPerCall: 1 }],
      scale: [],
    },
  ],
};

describe('the callers that multiply work across the stories the flags name', () => {
  it('gives each caller and callee, its calls each run and visits each call, both marks and the cases to look at', () => {
    expect(formatStory({ amplifiers: AMPLIFIERS }, 'text')).toBe(
      [
        'amplifiers  read from 4 stories',
        '  4 callers called a function more than once in one run, marked rows first, then the most visits beyond one call;',
        '  quadratic, 1 of those shown: across three sizes or more of one test, each size makes more calls each time the caller runs and more visits each call',
        '  growing, 1 of those shown: within one run of the caller, over eight calls or more, each call makes more visits the later it comes',
        '  unproven, 1 of those shown: calls each run and visits each call rise together across different tests, and no one test runs it at three sizes; run a test named to scale at three sizes or more, record it alone and read again',
        `  ${CALL_LIMIT}`,
        '  beyond 180.5  4-16 calls each run  3.5-9.5 visits each call  in 3 stories  quadratic  growing in 1 story',
        '      src/list.ts:10-14 List/appendAll',
        '        calls src/list.ts:20-26 List/append',
        '      growing in src/list.test.ts > appends 16',
        '      16 calls each run, 9.5 visits each call in src/list.test.ts > appends 16',
        '      8 calls each run, 5.5 visits each call in src/list.test.ts > appends 8',
        '  beyond    62   1-2 calls each run    30-62 visits each call  in 21 stories  unproven',
        '      src/shards.ts:40-52 landCases, through src/shards.ts:54-58 landShard or directly',
        '        calls src/shards.ts:60-71 layCases',
        '      scale src/land.test.ts:18 > lands two shards',
        '      scale src/merge.test.ts:7 > merges (node)',
        '      2 calls each run, 62 visits each call in src/land.test.ts > lands two shards',
        '  beyond     2     3 calls each run        1 visit  each call  in 1 story',
        '      the runner',
        '        calls src/list.ts:30 List/size',
        '      3 calls each run, 1 visit each call in src/list.test.ts > sizes (node)',
        '  and 1 more, ranked lower',
        '  1 file ran in one story or more at a text the recording holds no functions for, so the calls made there are not read, and a story that ran one marks nothing',
        '  1 story lost some of what its test ran, or another test ran in the middle of it, so it marks nothing',
        '',
      ].join('\n'),
    );
  });

  it('says a row no instrumented function was seen calling is driven by the runner, and when that work is quadratic', () => {
    const row = {
      callee: { file: 'src/store.ts', name: 'Store/update', startLine: 8, endLine: 12 },
      through: { file: 'src/store.ts', name: 'Store/dispatch', startLine: 14, endLine: 16 },
      stories: 4, beyond: 60000, callsPerEntry: [16, 128], visitsPerCall: [49, 385], quadratic: false, driven: true, growing: 0, growingIn: [], worst: [], scale: [],
    } as const;
    const amplifiers: Amplifiers = { stories: 4, edges: 1, partial: 0, unresolved: 0, unreadable: 0, found: [row] };
    const text = formatStory({ amplifiers }, 'text');
    expect(text).toContain(
      '  driven by the runner, 1 of those shown: across three sizes or more of one test, each size makes more calls and more visits each call, and no instrumented function was seen making the calls: the test\'s own loop did, a library, or the function the row says they may have come through; the work is quadratic if the application makes as many calls on one input\n',
    );
    expect(text).toContain('  quadratic, 0 of those shown');
    expect(text).toContain('16-128 calls each run  49-385 visits each call  in 4 stories  driven by the runner\n      the runner, through src/store.ts:14-16 Store/dispatch or directly\n        calls src/store.ts:8-12 Store/update\n');
    expect(JSON.parse(formatStory({ amplifiers }, 'json')).amplifiers.found).toEqual([row]);
  });

  it('says in json what the text says, and how many rows were left out', () => {
    const { found, ...counts } = AMPLIFIERS;
    expect(JSON.parse(formatStory({ amplifiers: AMPLIFIERS }, 'json'))).toEqual({ amplifiers: { ...counts, found, more: 1, limit: CALL_LIMIT } });
  });

  it('discloses omitted runs while showing the marks from complete runs', () => {
    const text = formatStory({ amplifiers: { ...AMPLIFIERS, storiesWithOmittedRuns: 2 } }, 'text');
    expect(text).toContain('caller runs with missing returns were omitted in 2 stories');
    expect(text).toContain('quadratic  growing in 1 story');
  });

  it('keeps an edge whose overlapping calls leave no per-run figures', () => {
    const row = { callee: { file: 'src/list.ts', name: 'List/size' }, stories: 1, beyond: 2, quadratic: false, driven: false, growing: 0, growingIn: [], worst: [], scale: [] };
    const amplifiers: Amplifiers = { stories: 1, edges: 1, partial: 0, unresolved: 0, unreadable: 0, found: [row] };
    expect(formatStory({ amplifiers }, 'text')).toContain('beyond 2  per-run figures unavailable  in 1 story');
    expect(JSON.parse(formatStory({ amplifiers }, 'json')).amplifiers.found).toEqual([row]);
  });

  it('says no caller called anything twice rather than printing no rows', () => {
    const none = { ...AMPLIFIERS, edges: 0, partial: 0, unresolved: 0, found: [] };
    expect(formatStory({ amplifiers: none }, 'text')).toBe('amplifiers  read from 4 stories\n  no caller called a function more than once in one run\n');
  });

  it('is asked for alone, and takes no count: its rows are the first twenty', () => {
    expect(parseArgs(['story', '--amplifiers', '--file', 'src/list.test.ts'])).toMatchObject({ command: 'story', amplifiers: true, file: 'src/list.test.ts' });
    expect(() => parseArgs(['story', '--amplifiers', '--limit', '5'])).toThrow('--limit');
    expect(() => parseArgs(['story', '--amplifiers', '--growth'])).toThrow('--amplifiers and --growth are two readings; name one');
    expect(() => parseArgs(['story', '--amplifiers', '--repeats'])).toThrow('--amplifiers reads every case the flags match and draws no route');
    expect(() => parseArgs(['story', '--amplifiers', '--compare', 'last'])).toThrow('--amplifiers and --compare are two readings; name one');
    expect(() => parseArgs(['story', '--amplifiers', '--name', 'a', '--name', 'b'])).toThrow('several --name compare those cases');
  });
});
