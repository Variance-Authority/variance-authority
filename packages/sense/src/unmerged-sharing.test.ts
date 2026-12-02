import { describe, expect, it } from 'vitest';
import { joined, meeting, merged, sharingOf, type UnmergedPlace } from './unmerged-sharing.js';

const place: UnmergedPlace = { kind: 'pull-request', number: 7, branch: 'seven' };
const at = (start: number, end = start) => ({ start, end });

describe('meeting', () => {
  it('holds the lines both ranges hold', () => {
    expect(meeting([at(3, 8)], [at(6, 12)])).toEqual([at(6, 8)]);
  });

  it('holds the two lines where ranges only touch, as git conflicts on adjacent lines', () => {
    expect(meeting([at(5)], [at(6)])).toEqual([at(5, 6)]);
  });

  it('holds nothing when a line lies between them', () => {
    expect(meeting([at(5)], [at(7)])).toEqual([]);
  });
});

describe('merged', () => {
  it('makes one of ranges that overlap or touch, in order', () => {
    expect(merged([at(9, 10), at(1, 3), at(4), at(2, 3)])).toEqual([at(1, 4), at(9, 10)]);
  });
});

describe('sharingOf', () => {
  it('shares a file by line where lines meet, and by name where none is known', () => {
    const mine = new Map([['a.ts', [at(5)]], ['b.ts', [at(1)]], ['c.ts', [at(1)]]]);
    const shared = sharingOf(mine, [place], new Set(['a.ts', 'b.ts']), new Map([['a.ts', [at(5)]]]), undefined);
    expect(shared).toEqual({ places: [place], files: ['b.ts'], lines: new Map([['a.ts', [at(5)]]]) });
  });

  it('is nothing when no file is shared', () => {
    expect(sharingOf(new Map([['a.ts', [at(1)]]]), [place], new Set(['b.ts']), undefined, 'head-not-held')).toBeUndefined();
  });
});

describe('joined', () => {
  it('takes a file shared by line in either reading by line, its ranges merged', () => {
    const one = { places: [place], files: ['a.ts'], lines: new Map([['b.ts', [at(2)]]]) };
    const other = { places: [place], files: [], lines: new Map([['a.ts', [at(4)]], ['b.ts', [at(3)]]]), filesOnly: 'lines-unread' as const };
    expect(joined(one, other)).toEqual({ places: [place], files: [], lines: new Map([['a.ts', [at(4)]], ['b.ts', [at(2, 3)]]]), filesOnly: 'lines-unread' });
  });

  it('is the reading there is when the other shares nothing', () => {
    const one = { places: [place], files: ['a.ts'], lines: new Map() };
    expect(joined(undefined, one)).toBe(one);
  });
});
