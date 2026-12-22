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

  it('names nothing when no line changed', () => {
    expect(touchedRegions(REGIONS, []).size).toBe(0);
  });
});
