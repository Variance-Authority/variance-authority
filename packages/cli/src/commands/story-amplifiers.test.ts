import { describe, expect, it } from 'vitest';
import type { Amplifiers } from '@variance-authority/sense/story';
import { parseArgs } from '../parse.js';
import { formatStory } from './story.js';
import { CALLER_LIMIT } from './story-amplifiers.js';
import { SHOWN } from './story-rows.js';

const worst = (n: number) => ({ file: 'src/list.test.ts', name: `appends ${n}`, callsPerEntry: n, visitsPerCall: (n + 1) / 2 + 1 });
const AMPLIFIERS: Amplifiers = {
  stories: 4,
  edges: 3,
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
      growing: 1,
      growingIn: [{ file: 'src/list.test.ts', name: 'appends 16' }],
      worst: [worst(16), worst(8)],
    },
    {
      callee: { file: 'src/list.ts', name: 'List/size', startLine: 30, endLine: 30 },
      stories: 1,
      beyond: 2,
      callsPerEntry: [3, 3],
      visitsPerCall: [1, 1],
      quadratic: false,
      growing: 0,
      growingIn: [],
      worst: [{ file: 'src/list.test.ts', name: 'sizes', project: 'node', callsPerEntry: 3, visitsPerCall: 1 }],
    },
  ],
};

describe('the callers that multiply work across the stories the flags name', () => {
  it('gives each caller and callee, its calls each run and visits each call, both marks and the cases to look at', () => {
    expect(formatStory({ amplifiers: AMPLIFIERS }, 'text')).toBe(
      [
        'amplifiers  read from 4 stories',
        '  3 callers called a function more than once each time they ran, marked rows first, then the most visits beyond one call;',
        '  quadratic, 1 of those shown: across three whole stories or more, the calls each time the caller runs and the visits each call makes grow together',
        '  growing, 1 of those shown: within one story, over eight calls or more, each call makes more visits the later it comes',
        `  ${CALLER_LIMIT}`,
        '  beyond 180.5  4-16 calls each run  3.5-9.5 visits each call  in 3 stories  quadratic  growing in 1 story',
        '      src/list.ts:10-14 List/appendAll',
        '        calls src/list.ts:20-26 List/append',
        '      growing in src/list.test.ts > appends 16',
        '      16 calls each run, 9.5 visits each call in src/list.test.ts > appends 16',
        '      8 calls each run, 5.5 visits each call in src/list.test.ts > appends 8',
        '  beyond     2     3 calls each run        1 visit  each call  in 1 story',
        '      the runner',
        '        calls src/list.ts:30 List/size',
        '      3 calls each run, 1 visit each call in src/list.test.ts > sizes (node)',
        '  and 1 more, ranked lower; --limit widens it',
        '  1 file ran in one story or more at a text the recording holds no functions for, so the calls made there are not read',
        '  1 story lost some of what its test ran, or another test ran in the middle of it, so it marks nothing',
        '',
      ].join('\n'),
    );
  });

  it('says in json what the text says, and how many rows --limit left out', () => {
    const { found, ...counts } = AMPLIFIERS;
    expect(JSON.parse(formatStory({ amplifiers: AMPLIFIERS }, 'json'))).toEqual({ amplifiers: { ...counts, found, more: 1, limit: CALLER_LIMIT } });
  });

  it('says no caller called anything twice rather than printing no rows', () => {
    const none = { ...AMPLIFIERS, edges: 0, partial: 0, unresolved: 0, found: [] };
    expect(formatStory({ amplifiers: none }, 'text')).toBe('amplifiers  read from 4 stories\n  no caller called a function more than once each time it ran\n');
  });

  it('is asked for alone, with as many rows as --limit names', () => {
    expect(parseArgs(['story', '--amplifiers'])).toMatchObject({ command: 'story', amplifiers: SHOWN });
    expect(parseArgs(['story', '--amplifiers', '--limit', '5', '--file', 'src/list.test.ts'])).toMatchObject({ amplifiers: 5, file: 'src/list.test.ts' });
    expect(() => parseArgs(['story', '--amplifiers', '--limit', '0'])).toThrow('--limit is how many rows');
    expect(() => parseArgs(['story', '--limit', '5'])).toThrow('--limit counts the rows --amplifiers prints');
    expect(() => parseArgs(['story', '--amplifiers', '--growth'])).toThrow('--amplifiers and --growth are two readings; name one');
    expect(() => parseArgs(['story', '--amplifiers', '--repeats'])).toThrow('--amplifiers reads every case the flags match and draws no route');
    expect(() => parseArgs(['story', '--amplifiers', '--compare', 'last'])).toThrow('--amplifiers and --compare are two readings; name one');
    expect(() => parseArgs(['story', '--amplifiers', '--name', 'a', '--name', 'b'])).toThrow('several --name compare those cases');
  });
});
