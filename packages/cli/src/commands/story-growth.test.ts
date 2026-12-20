import { describe, expect, it } from 'vitest';
import type { Growth } from '@variance-authority/sense/story';
import { parseArgs } from '../parse.js';
import { formatStory } from './story.js';
import { GROWTH_LIMIT } from './story-growth.js';
import { SHOWN } from './story-rows.js';

const call = (length: number, visits: number) => ({ list: 'items', length, visits, file: 'src/pairs.test.ts', test: `pairs ${length}` });
const GROWTH: Growth = {
  stories: 9,
  partial: 2,
  unresolved: 1,
  older: 2,
  clipped: 3,
  handed: 5,
  compared: 3,
  grown: [
    { at: 'src/pairs.ts#pairs/for#0/body/for#0/body', file: 'src/pairs.ts', name: 'pairs', startLine: 12, endLine: 16, beyond: 72, less: call(6, 36), more: call(12, 144) },
    { at: 'src/tree.ts#Tree/walk/entry', file: 'src/tree.ts', name: 'Tree/walk', startLine: 40, endLine: 40, beyond: 5, less: call(1, 1), more: call(3, 8) },
  ],
};
const run = (test: string, size: number, visits: number) => ({ test, size, visits });
const SIZED: NonNullable<Growth['sized']> = {
  sized: 2,
  unsized: { few: 1, unshared: 0, narrow: 2, unplaced: 0 },
  grown: [
    {
      file: 'src/barrels.rs',
      name: 'passed_exports',
      path: 'for#0/body/any',
      startLine: 88,
      slope: 2.02,
      runs: [run('at_60', 1, 3600), run('at_125', 2.08, 15625), run('at_250', 4.17, 62500)],
    },
  ],  hidden: [],
};
const NONE = { stories: 3, partial: 0, unresolved: 0, older: 0, clipped: 0, handed: 0, compared: 0, grown: [] };

describe('the growth of work between the stories the flags name', () => {
  it('gives each function its two lengths, their visits and the tests they came from, and counts what could not be compared', () => {
    expect(formatStory({ growth: GROWTH }, 'text')).toBe(
      [
        'growth  read from 9 stories',
        '  2 of 3 functions handed lists of different lengths visited some code more times than the longer list explains, the furthest beyond it first;',
        '  a longer list is not the only thing that differs between two calls, so read one before you change it',
        `  ${GROWTH_LIMIT}`,
        '  beyond 72  12 items 144 visits,  6 items 36 visits  src/pairs.ts:12-16  pairs',
        '      `items` of 12 items in src/pairs.test.ts > pairs 12',
        '      `items` of 6 items in src/pairs.test.ts > pairs 6',
        '  beyond  5   3 items   8 visits,  1 item   1 visit   src/tree.ts:40      Tree/walk',
        '      `items` of 3 items in src/pairs.test.ts > pairs 3',
        '      `items` of 1 item in src/pairs.test.ts > pairs 1',
        '  2 more functions were handed lists of one length only, empty ones aside, so there was nothing to compare',
        '  2 files were changed between stories: calls at the older text are left out, so record those tests again to compare them',
        '  1 file ran in one story or more at a text the recording holds no functions for, so the calls made there are not read',
        '  3 calls were handed more than a note holds, so their longest list is not known and they are not read',
        '  2 stories lost some of what their test ran or said, so a call or a list can be missing from them',
        '',
      ].join('\n'),
    );
  });

  it('says in json what the text says, and how many rows were left out', () => {
    const { grown, ...counts } = GROWTH;
    expect(JSON.parse(formatStory({ growth: GROWTH }, 'json'))).toEqual({ growth: { ...counts, grown: 2, found: grown, limit: GROWTH_LIMIT } });
    const many = { ...GROWTH, grown: Array.from({ length: 70 }, (_, at) => ({ ...grown[0]!, at: `src/pairs.ts#f${at}/entry`, name: `f${at}` })) };
    expect(JSON.parse(formatStory({ growth: many }, 'json'))).toMatchObject({ growth: { grown: 70, more: 70 - SHOWN } });
    expect(formatStory({ growth: many }, 'text')).toContain(`\n  and ${70 - SHOWN} more, none further beyond its list\n`);
  });

  it('says nothing grew, and that one length is no comparison, rather than printing no rows', () => {
    expect(formatStory({ growth: { ...GROWTH, partial: 0, grown: [] } }, 'text')).toContain(
      `\n  none of 3 functions handed lists of different lengths visited any code more times than the longer list explains\n  ${GROWTH_LIMIT}\n`,
    );
    const none = { stories: 1, partial: 0, unresolved: 0, older: 0, clipped: 0, compared: 0, grown: [], sized: GROWTH.sized };
    const alone = formatStory({ growth: { ...none, handed: 1 } }, 'text');
    expect(alone).toBe('growth  read from 1 story\n  1 function was handed lists of one length only, empty ones aside, so there was nothing to compare\n');
    expect(formatStory({ growth: { ...none, handed: 0 } }, 'text')).toBe(
      'growth  read from 1 story\n  no function that could be read was handed a list with anything in it\n',
    );
  });

  it('reads a size from the tape where no list was handed, and names each region that outgrew it with its runs', () => {
    expect(formatStory({ growth: { ...NONE, sized: SIZED } }, 'text')).toBe(
      [
        'growth  read from 3 stories',
        '  no function that could be read was handed a list with anything in it',
        '  of 2 test families sized by the loops that walk their input, 1 region rose at 1.5 powers of the size or faster, the steepest first;',
        '  a size read from the tape is the input up to a constant, so read the region before you change it',
        '  slope 2.02  src/barrels.rs:88  passed_exports  for#0/body/any',
        '      3,600 visits at size 1 in at_60, 15,625 at 2.08 in at_125, 62,500 at 4.17 in at_250',
        '  3 families of tests had no size: 1 ran fewer than three stories, 2 grew less than four times',
        '',
      ].join('\n'),
    );
    expect(formatStory({ growth: { ...NONE, sized: { ...SIZED, grown: [] } } }, 'text')).toContain(
      '\n  of 2 test families sized by the loops that walk their input, no region rose at 1.5 powers of the size or faster\n',
    );
    expect(JSON.parse(formatStory({ growth: { ...NONE, sized: SIZED } }, 'json'))).toMatchObject({ growth: { sized: SIZED } });
    const many = Array.from({ length: SHOWN + 2 }, (_, at) => ({ ...SIZED.grown[0]!, slope: 3 - at / 100 }));
    expect(formatStory({ growth: { ...NONE, sized: { ...SIZED, grown: many } } }, 'text')).toContain('\n  and 2 more, none steeper\n');
  });

  it('names a round whose time grew with the rounds while its visits stayed flat, with its time a round in each test', () => {
    const round = (test: string, rounds: number, ms: number) => ({ test, rounds, ms });
    const hidden = [
      { file: 'src/index.js', name: 'byKey/<anonymous>', path: 'entry', startLine: 3, slope: 1.6, runs: [round('n 400', 400, 0.0049), round('n 800', 800, 0.017), round('n 1600', 1600, 0.072)] },
    ];
    expect(formatStory({ growth: { ...NONE, sized: { ...SIZED, grown: [], hidden } } }, 'text')).toContain(
      [
        '  1 round took longer the more rounds ran while its visits stayed flat, the steepest first;',
        "  the cost is where no probe is, a builtin or code the recording left out, between one round's start and the next",
        '  slope 1.60  src/index.js:3  byKey/<anonymous>  entry',
        '      0.0049 ms a round at 400 rounds in n 400, 0.017 ms a round at 800 rounds in n 800, 0.072 ms a round at 1,600 rounds in n 1600',
      ].join('\n'),
    );
  });

  it('is asked for alone, not beside another reading or a comparison', () => {
    expect(parseArgs(['story', '--growth', '--file', 'src/pairs.test.ts'])).toMatchObject({ command: 'story', growth: true });
    expect(() => parseArgs(['story', '--growth', '--repeats'])).toThrow('--growth reads every case the flags match and draws no route, so --repeats has nothing to narrow');
    expect(() => parseArgs(['story', '--growth', '--compare', 'last'])).toThrow('--growth and --compare are two readings; name one');
    expect(() => parseArgs(['story', '--growth', '--name', 'a', '--name', 'b'])).toThrow('several --name compare those cases');
  });
});
