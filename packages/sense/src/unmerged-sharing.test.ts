import { describe, expect, it } from 'vitest';
import { meeting, merged, sharingOf, together, type UnmergedPlace } from './unmerged-sharing.js';

const words = { cli: 'gh', noun: 'pull request', sigil: '#', cut: 'lists only its first 100 files' };
const place: UnmergedPlace = { kind: 'pull-request', number: 7, branch: 'seven', words };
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

describe('together', () => {
  const pull = (number: number): UnmergedPlace => ({ kind: 'pull-request', number, branch: String(number), words });

  it('names together the places whose readings share the same, and apart those that do not', () => {
    const five = new Map([['a.ts', [at(5)]]]);
    const readings = [
      { places: [pull(1)], files: [], lines: five },
      { places: [pull(2)], files: ['a.ts'], lines: new Map() },
      { places: [pull(3)], files: [], lines: new Map([['a.ts', [at(5)]]]) },
    ];
    expect(together(readings)).toEqual([
      { places: [pull(1), pull(3)], files: [], lines: five },
      { places: [pull(2)], files: ['a.ts'], lines: new Map() },
    ]);
  });

  it('keeps apart readings that share the same lines for different reasons', () => {
    const readings = [
      { places: [pull(1)], files: ['a.ts'], lines: new Map() },
      { places: [pull(2)], files: ['a.ts'], lines: new Map(), filesOnly: 'head-not-held' as const },
    ];
    expect(together(readings)).toHaveLength(2);
  });
});
