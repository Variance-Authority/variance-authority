import { describe, expect, it } from 'vitest';
import type { CoveringRegion } from './covering-change.js';
import { touchedRegions } from './touched-regions.js';

function region(kind: CoveringRegion['kind'], name: string, startLine: number, endLine: number): CoveringRegion {
  return { kind, name, address: `src/total.ts\0${name}\0${startLine}`, startLine, endLine } as CoveringRegion;
}

const file = region('module', 'src/total.ts', 1, 30);
const outer = region('function', 'outer', 5, 20);
const first = region('function', 'outer/map.arg0', 7, 9);
const second = region('function', 'outer/map.arg0', 10, 12);
const REGIONS = [file, second, outer, first];

describe('the regions a change lands in', () => {
  it('names the innermost function of a changed line, and neither the function nor the module around it', () => {
    expect([...touchedRegions(REGIONS, [{ start: 8, end: 8 }])]).toEqual([first]);
  });

  it('names the module alone for a line outside every function', () => {
    expect([...touchedRegions(REGIONS, [{ start: 25, end: 26 }])]).toEqual([file]);
  });

  it('names both of two functions side by side for a change over the line where they meet, and not the one around them', () => {
    expect([...touchedRegions(REGIONS, [{ start: 9, end: 10 }])]).toEqual([second, first]);
  });

  it('names the function around for a change that starts in a nested one and leaves it', () => {
    expect([...touchedRegions(REGIONS, [{ start: 12, end: 13 }])]).toEqual([second, outer]);
  });

  it('names a function that ends above its start for its first line, and not the module around it', () => {
    const short = region('function', 'short', 5, 4);
    expect([...touchedRegions([file, short], [{ start: 5, end: 5 }])]).toEqual([short]);
  });

  it('names nothing when no line changed', () => {
    expect(touchedRegions(REGIONS, []).size).toBe(0);
  });

  it('names every function of a line that several share, but not the one around them', () => {
    const [one, other] = [region('function', 'outer/a', 6, 6), region('function', 'outer/b', 6, 6)];
    expect([...touchedRegions([file, outer, one, other], [{ start: 6, end: 6 }])]).toEqual([one, other]);
  });

  // Reads of a region's lines, counted and not timed, so a busy machine cannot turn it red.
  const reads = (count: number, linesOf: (at: number) => readonly [number, number], nameOf: (at: number) => string, kindOf: (at: number) => CoveringRegion['kind'] = () => 'function'): number => {
    let read = 0;
    const counted = Array.from({ length: count }, (_, at): CoveringRegion => ({
      ...region(kindOf(at), nameOf(at), 0, 0), address: `src/total.ts\0${at}`, get startLine() { read += 1; return linesOf(at)[0]; }, get endLine() { read += 1; return linesOf(at)[1]; },
    }));
    touchedRegions([region('module', 'src/total.ts', 1, count * 2), ...counted], [{ start: 1, end: count * 2 }]);
    return read;
  };

  it.each([
    ['share one line', () => [1, 1], (at: number) => `f${at}`],
    ['share one line and one name', () => [1, 1], () => 'map.arg0'],
    ['stand side by side', (at: number) => [at + 1, at + 1], () => 'map.arg0'],
    ['stand inside one function', (at: number) => at === 0 ? [1, 10_000] : [at + 1, at + 1], (at: number) => at === 0 ? 'outer' : `outer/f${at}`],
  ] as const)('reads each region about as often in a file eight times the size, when its functions %s', (_, linesOf, nameOf) => {
    // Sorting alone reads up to twice as often a region at this size; a scan of every region for each reads eight times.
    expect(reads(1600, linesOf, nameOf) / reads(200, linesOf, nameOf)).toBeLessThan(16);
  });

  it('reads each region about as often in a file eight times the size, when one function holds branches between its nested functions', () => {
    const holding = (count: number): number => reads(count, (at) => at === 0 ? [1, 10_000] : [at + 1, at + 1], (at) => at % 2 === 1 ? `outer/f${at}` : 'outer', (at) => at === 0 || at % 2 === 1 ? 'function' : 'branch');
    expect(holding(1600) / holding(200)).toBeLessThan(16);
  });
});
