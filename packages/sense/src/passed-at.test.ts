import { expect, it } from 'vitest';
import type { NativeRanModule, NativeRanRegion } from './native-journeys.js';
import { passedAt } from './passed-at.js';

/** A module of `count` three-line functions the test entered none of, counting every read of a region's kind. */
function moduleOf(count: number): { module: NativeRanModule; reads: () => number } {
  let reads = 0;
  const region = (kind: string, line: number, end: number, entered: boolean): NativeRanRegion => ({
    get kind() {
      reads += 1;
      return kind;
    },
    line, end, entered, source: true, structure: false,
  });
  const functions = Array.from({ length: count }, (_, index) => region('function', index * 3 + 1, index * 3 + 3, false));
  const module = { file: 'a.ts', ownersNamed: true, regions: [region('module', 1, count * 3, true), ...functions] };
  return { module, reads: () => reads };
}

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
