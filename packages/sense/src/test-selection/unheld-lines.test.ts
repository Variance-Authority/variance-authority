import { describe, expect, it } from 'vitest';
import { heldRanges } from './blocks-around.js';
import { coveringChange, unheldLines } from './covering-change.js';
import type { TestCoverageView } from './format-view.js';
import type { ExecutionBlock } from './reverse.js';
import { touchedRegions } from './touched-regions.js';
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

describe('the changed ranges a recorded region holds a line of', () => {
  type Regions = readonly { readonly startLine: number; readonly endLine: number }[];
  const recorded = (regions: Regions) => ({
    blockStart: { at: (row: number) => regions[row]!.startLine },
    blockEnd: { at: (row: number) => regions[row]!.endLine },
  }) as unknown as TestCoverageView;

  it('keeps a range a region holds in part or whole, and drops one that lies above, between or below every region', () => {
    const [above, between, below] = [{ start: 1, end: 3 }, { start: 13, end: 14 }, { start: 21, end: 21 }];
    const held = [{ start: 1, end: 4 }, { start: 5, end: 6 }, { start: 11, end: 16 }, { start: 20, end: 30 }, { start: 1, end: 40 }];
    const regions = spans([[NO_LINE, NO_LINE], [15, 19], [4, 9], [6, 12], [20, 18]]);
    expect(heldRanges(recorded(regions), 0, regions.length, [above, ...held, between, below])).toEqual(held);
  });

  it('reads each region about as often in a file eight times the size', () => {
    const asked = (count: number): number => reads(count, (regions, ranges) => {
      expect(heldRanges(recorded(regions), 0, regions.length, ranges)).toHaveLength(ranges.length);
    });
    expect(asked(1600) / asked(200)).toBeLessThan(16);
  });
});

describe('the regions a change overlaps', () => {
  it('names a region that ends above its start for a change to its first line, and to no other', () => {
    const blocks = [{ kind: 'function', name: 'total', path: 'entry', source: true, crossings: [], startLine: 5, endLine: 4 } as unknown as ExecutionBlock];
    const named = (line: number) => coveringChange({ tests: [], modules: [{ file: 'src/total.ts', blocks }] }, new Map([['src/total.ts', [{ start: line, end: line }]]]))[0]!.regions;
    expect(named(5)).toHaveLength(1);
    expect(touchedRegions(named(5), [{ start: 5, end: 5 }]).size).toBe(1);
    expect([named(4), named(6)]).toEqual([[], []]);
  });

  it('reads each region about as often in a file eight times the size', () => {
    const changing = (count: number): number => reads(count, (regions, ranges) => {
      const blocks = regions.map((region, at) => Object.defineProperties({ kind: 'function', name: `f${at}`, path: 'entry', source: true, crossings: [] }, Object.getOwnPropertyDescriptors(region)) as ExecutionBlock);
      const [file] = coveringChange({ tests: [], modules: [{ file: 'src/total.ts', blocks }] }, new Map([['src/total.ts', ranges]]));
      expect(file?.regions).toHaveLength(regions.length);
    });
    expect(changing(1600) / changing(200)).toBeLessThan(16);
  });
});
