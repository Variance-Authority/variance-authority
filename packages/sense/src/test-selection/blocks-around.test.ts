import { describe, expect, it } from 'vitest';
import { blocksAround, blocksAroundAny, blocksChargedAt, chargeLine, gapInside, rowsOf } from './blocks-around.js';
import { kindId, type BlockKind } from './format-layout.js';
import type { TestCoverageView } from './format-view.js';
import { NO_LINE } from './written-lines.js';

interface Region {
  readonly kind: BlockKind;
  readonly start: number;
  readonly end: number;
  readonly source: boolean;
}

/** The region columns `blocksAround` reads, over `regions`, counting every read of a region's lines. */
function viewOf(regions: readonly Region[]): { coverage: TestCoverageView; reads: () => number } {
  let reads = 0;
  const column = (value: (region: Region) => number, counted: boolean) => ({
    at: (row: number) => {
      if (counted) reads += 1;
      return value(regions[row]!);
    },
  });
  const coverage = {
    blockStart: column((region) => region.start, true),
    blockEnd: column((region) => region.end, true),
    blockSource: column((region) => (region.source ? 1 : 0), false),
    blockKind: column((region) => kindId(region.kind), false),
  } as unknown as TestCoverageView;
  return { coverage, reads: () => reads };
}

/** A module of `count` three-line functions, side by side under the module's own region. */
function moduleOf(count: number): Region[] {
  const regions: Region[] = [{ kind: 'module', start: 1, end: count * 3, source: true }];
  for (let index = 0; index < count; index += 1) {
    regions.push({ kind: 'function', start: index * 3 + 1, end: index * 3 + 3, source: true });
  }
  return regions;
}

/** The rule line by line: every line of the range charged on its own, as `chargeLine` states it. */
function chargedLineByLine(regions: readonly Region[], start: number, end: number): readonly number[] {
  const { coverage } = viewOf(regions);
  const found = new Set<number>();
  for (let line = start; line <= end; line += 1) {
    if (!chargeLine(rowsOf(coverage), 0, regions.length, line, found)) {
      regions.forEach((region, row) => {
        if (region.start !== NO_LINE) found.add(row);
      });
      break;
    }
  }
  return [...found];
}

describe('blocksAround', () => {
  it('reads each region a bounded number of times however many lines the range holds', () => {
    // A whole-file rewrite charged every line against every region, so four
    // times the regions — and four times the lines — read the columns sixteen
    // times as often. Charged in one sweep, it reads them four times as often.
    const readsFor = (count: number): number => {
      const regions = moduleOf(count);
      const { coverage, reads } = viewOf(regions);
      blocksAround(coverage, 0, regions.length, { start: 1, end: count * 3 });
      return reads();
    };
    const small = readsFor(250);
    const large = readsFor(1000);
    expect(large / small).toBeLessThan(6);
  });

  it.each([
    ['a changed line', (coverage: TestCoverageView, end: number, line: number) => blocksAround(coverage, 0, end, { start: line, end: line })],
    ['a gap', (coverage: TestCoverageView, end: number, line: number) => gapInside(coverage, 0, end, { start: line, end: line + 1 })],
  ])('reads each region a bounded number of times however many ranges ask of %s', (_, ask) => {
    // One range per region read every region for every range, so eight times
    // the regions read the columns sixty-four times as often.
    const readsFor = (count: number): number => {
      const regions = moduleOf(count);
      const { coverage, reads } = viewOf(regions);
      for (let index = 1; index <= count; index += 1) ask(coverage, regions.length, index * 3);
      return reads();
    };

    expect(readsFor(1600) / readsFor(200)).toBeLessThan(16);
  });

  it('lists the regions of a module once however many ranges meet only regions without source', () => {
    const readsFor = (count: number): number => {
      const regions: Region[] = Array.from({ length: count }, (_, at) => ({ kind: 'branch', start: at + 1, end: at + 1, source: false }));
      const { coverage, reads } = viewOf(regions);
      const ranges = regions.map(({ start, end }) => ({ start, end }));
      expect(blocksAroundAny(coverage, 0, count, ranges).size).toBe(count);
      return reads();
    };

    expect(readsFor(1600) / readsFor(200)).toBeLessThan(16);
  });

  it('charges a range as the union of its lines, line by line', () => {
    const regions: Region[] = [
      { kind: 'module', start: 1, end: 20, source: true },
      { kind: 'function', start: 2, end: 12, source: true },
      { kind: 'branch', start: 4, end: 6, source: true },
      { kind: 'branch', start: 6, end: 9, source: true },
      { kind: 'continuation', start: 10, end: 12, source: true },
      { kind: 'branch', start: 9, end: 9, source: false },
      { kind: 'function', start: NO_LINE, end: NO_LINE, source: false },
      { kind: 'function', start: 14, end: 14, source: true },
      { kind: 'resume', start: 16, end: 18, source: true },
      { kind: 'function', start: 15, end: 19, source: true },
      { kind: 'branch', start: 13, end: 11, source: true },
      { kind: 'module', start: 21, end: 22, source: true },
    ];
    for (let start = 1; start <= 24; start += 1) {
      for (let end = start; end <= 24; end += 1) {
        const { coverage } = viewOf(regions);
        expect(blocksAround(coverage, 0, regions.length, { start, end }), `${start}-${end}`).toEqual(
          chargedLineByLine(regions, start, end),
        );
      }
    }
  });

  it('keeps a module without regions apart from the module whose first row it shares', () => {
    const regions: Region[] = [
      { kind: 'module', start: 1, end: 9, source: true },
      { kind: 'function', start: 4, end: 6, source: true },
    ];
    const { coverage } = viewOf(regions);

    expect([...blocksAround(coverage, 0, 0, { start: 5, end: 5 })]).toEqual([]);
    expect([...blocksAround(coverage, 0, regions.length, { start: 5, end: 5 })]).toEqual([1]);
  });

  it('charges nothing for a line past the last a region can end on', () => {
    // One more than 32 bits count: cut to them, it would be line 1.
    expect(blocksChargedAt([{ kind: 'module', startLine: 1, endLine: 9, source: true }], 2 ** 32 + 1)).toEqual([]);
  });

  it('answers a range reaching a line no region holds with every region that has a line', () => {
    const regions: Region[] = [
      { kind: 'module', start: 1, end: 5, source: true },
      { kind: 'function', start: 2, end: 4, source: true },
      { kind: 'function', start: NO_LINE, end: NO_LINE, source: false },
    ];
    const { coverage } = viewOf(regions);
    expect(blocksAround(coverage, 0, regions.length, { start: 4, end: 7 })).toEqual([1, 0]);
  });
});
