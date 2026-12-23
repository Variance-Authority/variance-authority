import { expect, it } from 'vitest';
import type { NativeRanModule, NativeRanRegion } from './native-journeys.js';
import { passedAt } from './passed-at.js';
import { regionLayout } from './test-selection/region-layout.js';

/** A module of these regions, none of them entered, counting every read of what a region is and whether it was entered. */
function moduleWith(last: number, regions: readonly (readonly [kind: string, line: number, end: number])[]): { module: NativeRanModule; reads: () => number } {
  let reads = 0;
  const region = (kind: string, line: number, end: number, entered: boolean): NativeRanRegion => ({
    get kind() {
      reads += 1;
      return kind;
    },
    get entered() {
      reads += 1;
      return entered;
    },
    line, end, source: true, structure: false,
  });
  const inner = regions.map(([kind, line, end]) => region(kind, line, end, false));
  return { module: { file: 'a.ts', ownersNamed: true, regions: [region('module', 1, last, true), ...inner] }, reads: () => reads };
}

/** `count` three-line functions side by side. */
const moduleOf = (count: number) =>
  moduleWith(count * 3, Array.from({ length: count }, (_, index) => ['function', index * 3 + 1, index * 3 + 3]));

it('lays the regions of a module once however many of its lines are asked', () => {
  const { module, reads } = moduleOf(100);

  // A function's first line is shared with the module around it, which ran.
  expect(passedAt(module, 4)).toMatchObject({ region: { line: 4, end: 6 }, partly: true });
  const first = reads();
  expect(passedAt(module, 8)).toMatchObject({ region: { line: 7, end: 9 }, partly: false });
  expect(reads() - first).toBeLessThan(first);
});

it('reads the regions that hold a line, not every region of the module for each', () => {
  const readsPerLine = (count: number): number => {
    const { module, reads } = moduleOf(count);
    passedAt(module, 1);
    const laid = reads();
    for (let index = 0; index < count; index += 1) passedAt(module, index * 3 + 2);
    return (reads() - laid) / count;
  };

  expect(readsPerLine(400)).toBe(readsPerLine(100));
});

it('reads what a mark answers with, not every region around the line, where regions nest', () => {
  // `if (…) return;` over and over: the rest of the block after each holds the next.
  const readsPerLine = (count: number): number => {
    const { module, reads } = moduleWith(count + 1, Array.from({ length: count }, (_, index) => ['continuation', index + 1, count + 1]));
    passedAt(module, 1);
    const laid = reads();
    for (let line = 1; line <= count; line += 1) passedAt(module, line);
    return (reads() - laid) / count;
  };

  expect(readsPerLine(400)).toBe(readsPerLine(100));
});

it('refuses what ran on a line of regions that do not say whether they were entered', () => {
  const layout = regionLayout([{ kind: 'function', startLine: 1, endLine: 3, source: true }]);

  expect(() => layout.ranOn(2)).toThrow('what ran on a line is asked of regions that say whether each was entered');
});

it('says a line ran beside a region it cannot place, only where the record names no owners', () => {
  const region = (kind: string, name: string | undefined, entered: boolean): NativeRanRegion =>
    ({ kind, line: 2, end: 2, entered, source: true, structure: false, function: name });
  const [ran, beside] = [region('function', 'f', true), region('branch', undefined, false)];
  const module = (ownersNamed: boolean): NativeRanModule => ({ file: 'a.ts', ownersNamed, regions: [ran, beside] });

  expect(passedAt(module(false), 2)).toEqual({ unowned: beside, beside: ran });
  expect(passedAt(module(true), 2)).toBeUndefined();
});
