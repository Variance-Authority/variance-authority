import { describe, expect, it } from 'vitest';
import type { Region } from './story-regions.js';

/** The reader as it ships: built, as `read.test.ts` takes it. The rounds themselves are the addon's (`native/src/story_walks_tests.rs`). */
const { toldOf } = (await import('../../dist/story/repeats.js')) as typeof import('./repeats.js');

/** `cart.ts`, by ordinal: a function with a loop, and one that hands a callback to `map`. */
const CART: Region[] = [
  { kind: 'module', name: '', path: 'module', startLine: 1, endLine: 60 },
  { kind: 'function', name: 'total', path: 'entry', owner: 0, startLine: 10, endLine: 20 },
  { kind: 'loop', name: 'total', path: 'for#0/body', owner: 1, startLine: 12, endLine: 15 },
  { kind: 'function', name: 'labels', path: 'entry', owner: 0 },
  { kind: 'function', name: 'labels/map.arg0', path: 'entry', owner: 3 },
];

const loop = (row: number, ordinal: number, again: number) => ({ row, ordinal, rounds: 2, same: again, again, fewest: again, most: again });

describe('the loops whose rounds did the same again', () => {
  it('names each by its coordinate, its declaration and its lines, the most made again first', () => {
    expect(toldOf([loop(0, 2, 2), loop(0, 4, 3)], ['src/cart.ts'], [CART])).toEqual([
      { at: 'src/cart.ts#labels/map.arg0/entry', file: 'src/cart.ts', name: 'labels/map.arg0', rounds: 2, same: 3, again: 3, fewest: 3, most: 3 },
      { at: 'src/cart.ts#total/for#0/body', file: 'src/cart.ts', name: 'total', startLine: 12, endLine: 15, rounds: 2, same: 2, again: 2, fewest: 2, most: 2 },
    ]);
  });

  it('puts loops made again as much in the order of their coordinates', () => {
    expect(toldOf([loop(1, 2, 2), loop(0, 2, 2)], ['src/z.ts', 'src/a.ts'], [CART, CART]).map(({ at }) => at)).toEqual([
      'src/a.ts#total/for#0/body', 'src/z.ts#total/for#0/body',
    ]);
  });
});
