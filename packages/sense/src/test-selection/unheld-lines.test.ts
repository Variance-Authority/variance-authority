import { describe, expect, it } from 'vitest';
import { coveringChange, unheldLines } from './covering-change.js';
import type { ExecutionBlock } from './reverse.js';
import { NO_LINE } from './written-lines.js';

const spans = (regions: readonly (readonly [number, number])[]) => regions.map(([startLine, endLine]) => ({ startLine, endLine }));

/** How often `count` regions are read, each on a line of its own that changed: counted, not timed, so a busy machine cannot turn it red. */
function reads(count: number, ask: (regions: readonly { readonly startLine: number; readonly endLine: number }[], ranges: readonly { readonly start: number; readonly end: number }[]) => unknown): number {
  let read = 0;
  const regions = Array.from({ length: count }, (_, at) => ({
    get startLine() { read += 1; return at * 2 + 1; },
    get endLine() { read += 1; return at * 2 + 1; },
  }));
  ask(regions, regions.map((_, at) => ({ start: at * 2 + 1, end: at * 2 + 1 })));
  return read;
}

describe('the changed lines no recorded region holds', () => {
  it('keeps what lies between and around regions given in any order', () => {
    expect(unheldLines(spans([[20, 24], [4, 9], [6, 12]]), [{ start: 1, end: 30 }])).toEqual([[
      { start: 1, end: 3 },
      { start: 13, end: 19 },
      { start: 25, end: 30 },
    ]]);
  });

  it('places no line in a region without an origin, and one line in a region that ends above its start', () => {
    expect(unheldLines(spans([[NO_LINE, NO_LINE], [5, 4]]), [{ start: 3, end: 6 }])).toEqual([[{ start: 3, end: 4 }, { start: 6, end: 6 }]]);
  });

  it('answers each range on its own, one a region holds whole with no line', () => {
    expect(unheldLines(spans([[4, 9], [2, 2]]), [{ start: 1, end: 5 }, { start: 5, end: 6 }, { start: 8, end: 12 }])).toEqual([
      [{ start: 1, end: 1 }, { start: 3, end: 3 }],
      [],
      [{ start: 10, end: 12 }],
    ]);
  });

  it('reads each region about as often in a file eight times the size', () => {
    expect(reads(1600, unheldLines) / reads(200, unheldLines)).toBeLessThan(16);
  });
});

describe('the regions a change overlaps', () => {
  it('reads each region about as often in a file eight times the size', () => {
    const changing = (count: number): number => reads(count, (regions, ranges) => {
      const blocks = regions.map((region, at) => Object.defineProperties({ kind: 'function', name: `f${at}`, path: 'entry', source: true, crossings: [] }, Object.getOwnPropertyDescriptors(region)) as ExecutionBlock);
      const [file] = coveringChange({ tests: [], modules: [{ file: 'src/total.ts', blocks }] }, new Map([['src/total.ts', ranges]]));
      expect(file?.regions).toHaveLength(regions.length);
    });
    expect(changing(1600) / changing(200)).toBeLessThan(16);
  });
});
