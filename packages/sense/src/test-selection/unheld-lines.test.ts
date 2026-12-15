import { describe, expect, it } from 'vitest';
import { unheldIn } from './blocks-around.js';
import { unheldLines } from './covering-change.js';
import { NO_LINE } from './written-lines.js';

const spans = (regions: readonly (readonly [number, number])[]) => ({
  start: (row: number) => regions[row]![0],
  end: (row: number) => regions[row]![1],
});

describe('the changed lines no recorded region holds', () => {
  it('keeps what lies between and around regions given in any order', () => {
    const regions = [[20, 24], [4, 9], [6, 12]] as const;
    expect(unheldIn(spans(regions), 0, regions.length, { start: 1, end: 30 })).toEqual([
      { start: 1, end: 3 },
      { start: 13, end: 19 },
      { start: 25, end: 30 },
    ]);
  });

  it('places no line in a region without an origin, and one line in a region that ends above its start', () => {
    const regions = [[NO_LINE, NO_LINE], [5, 4]] as const;
    expect(unheldIn(spans(regions), 0, regions.length, { start: 3, end: 6 })).toEqual([{ start: 3, end: 4 }, { start: 6, end: 6 }]);
  });

  it('reads only the rows it is given', () => {
    const regions = [[1, 10], [3, 4]] as const;
    expect(unheldIn(spans(regions), 1, 2, { start: 1, end: 6 })).toEqual([{ start: 1, end: 2 }, { start: 5, end: 6 }]);
  });

  it('is the answer covering gives over its regions', () => {
    const regions = [{ startLine: 4, endLine: 9 }, { startLine: 2, endLine: 2 }];
    expect(unheldLines(regions, [{ start: 1, end: 5 }, { start: 8, end: 12 }])).toEqual([
      { start: 1, end: 1 },
      { start: 3, end: 3 },
      { start: 10, end: 12 },
    ]);
  });
});
