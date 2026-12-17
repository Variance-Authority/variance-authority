import { describe, expect, it } from 'vitest';
import type { Growth } from '@variance-authority/sense/story';
import { parseArgs } from '../parse.js';
import { formatStory } from './story.js';
import { CALL_LIMIT, GROWTH_ROWS } from './story-growth.js';

const call = (length: number, visits: number) => ({ list: 'items', length, visits, file: 'src/pairs.test.ts', test: `pairs ${length}` });
const GROWTH: Growth = {
  stories: 9,
  partial: 2,
  unresolved: 1,
  older: 2,
  handed: 5,
  compared: 3,
  grown: [
    { at: 'src/pairs.ts#pairs/for#0/body/for#0/body', file: 'src/pairs.ts', name: 'pairs', startLine: 12, endLine: 16, beyond: 72, less: call(6, 36), more: call(12, 144) },
    { at: 'src/tree.ts#Tree/walk/entry', file: 'src/tree.ts', name: 'Tree/walk', startLine: 40, endLine: 40, beyond: 5, less: call(1, 1), more: call(3, 8) },
  ],
};

describe('the growth of work between the stories the flags name', () => {
  it('gives each function its two lengths, their visits and the tests they came from, and counts what could not be compared', () => {
    expect(formatStory({ growth: GROWTH }, 'text')).toBe(
      [
        'growth  read from 9 stories',
        '  2 of 3 functions handed lists of different lengths visited some code more times than the longer list explains, the furthest beyond it first;',
        '  a longer list is not the only thing that differs between two calls, so read one before you change it',
        `  ${CALL_LIMIT}`,
        '  beyond 72  12 items 144 visits,  6 items 36 visits  src/pairs.ts:12-16  pairs',
        '      `items` of 12 items in src/pairs.test.ts > pairs 12',
        '      `items` of 6 items in src/pairs.test.ts > pairs 6',
        '  beyond  5   3 items   8 visits,  1 item   1 visit   src/tree.ts:40      Tree/walk',
        '      `items` of 3 items in src/pairs.test.ts > pairs 3',
        '      `items` of 1 item in src/pairs.test.ts > pairs 1',
        '  2 more functions were handed lists of one length only, so there was nothing to compare',
        '  2 files were changed between stories: calls at the older text are left out, so record those tests again to compare them',
        '  1 file ran at a text the recording holds no functions for, so no call in it is read',
        '  2 stories hold only part of what their test ran or was handed, and the rest is not read',
        '',
      ].join('\n'),
    );
  });

  it('says in json what the text says, and how many rows were left out', () => {
    const { grown, ...counts } = GROWTH;
    expect(JSON.parse(formatStory({ growth: GROWTH }, 'json'))).toEqual({ growth: { ...counts, grown: 2, found: grown, limit: CALL_LIMIT } });
    const many = { ...GROWTH, grown: Array.from({ length: 70 }, (_, at) => ({ ...grown[0]!, at: `src/pairs.ts#f${at}/entry`, name: `f${at}` })) };
    expect(JSON.parse(formatStory({ growth: many }, 'json'))).toMatchObject({ growth: { grown: 70, more: 70 - GROWTH_ROWS } });
    expect(formatStory({ growth: many }, 'text')).toContain(`\n  and ${70 - GROWTH_ROWS} more, none further beyond its list\n`);
  });

  it('says nothing grew, and that one length is no comparison, rather than printing no rows', () => {
    expect(formatStory({ growth: { ...GROWTH, partial: 0, grown: [] } }, 'text')).toContain(
      `\n  none of 3 functions handed lists of different lengths visited any code more times than the longer list explains\n  ${CALL_LIMIT}\n`,
    );
    const none = { stories: 1, partial: 0, unresolved: 0, older: 0, compared: 0, grown: [] };
    const alone = formatStory({ growth: { ...none, handed: 1 } }, 'text');
    expect(alone).toBe('growth  read from 1 story\n  1 function was handed lists of one length only, so there was nothing to compare\n');
    expect(formatStory({ growth: { ...none, handed: 0 } }, 'text')).toBe(
      'growth  read from 1 story\n  no function that could be read was handed a list with anything in it\n',
    );
  });

  it('is asked for alone, not beside another reading or a comparison', () => {
    expect(parseArgs(['story', '--growth', '--file', 'src/pairs.test.ts'])).toMatchObject({ command: 'story', growth: true });
    expect(() => parseArgs(['story', '--growth', '--repeats'])).toThrow('--repeats and --growth');
    expect(() => parseArgs(['story', '--growth', '--compare', 'last'])).toThrow('--compare reads no route, so --growth');
  });
});
