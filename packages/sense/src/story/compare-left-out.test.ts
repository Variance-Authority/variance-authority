import { describe, expect, it } from 'vitest';
import type { Loaded } from './compare.js';
import type { Region } from './story-regions.js';
import { CART, passed, reading, ROOT, threw } from './__fixtures__/readings.js';

/**
 * The comparison as it ships: built, because the story format it reads
 * `require`s its neighbours by the names the build gives them.
 */
const { compareLoaded } = (await import('../../dist/story/compare.js')) as typeof import('./compare.js');

describe('a file the sides ran at two texts of', () => {
  it('meet one region across two texts of its file, as a reading from before an edit meets one after it', () => {
    // The edit added a helper above `removeItem`: every ordinal after it moved,
    // and the module holds a region more, but the arm each side took is the
    // same arm.
    const edited: Region[] = [
      CART[0]!,
      { kind: 'function', name: 'round', path: 'entry', startLine: 2, endLine: 4 },
      ...CART.slice(1).map((region) => ({ ...region, startLine: region.startLine! + 4, endLine: region.endLine! + 4 })),
    ];
    const after = (visits: number[], stopped: boolean): Loaded => ({
      story: { ...reading([], [], stopped).story, rows: [['src/cart.ts@1f', 6], ['src/format.ts', 2]], visits: Int32Array.from(visits) },
      files: ['src/cart.ts', 'src/format.ts'],
      regions: [edited, undefined],
    });
    const comparison = compareLoaded(ROOT, [
      passed(reading([1, 2, 3, 4]), reading([1, 2, 3, 4])),
      threw(after([2, 3, 4, 5], true), after([2, 3, 4, 5], true)),
    ]);
    expect(comparison.only).toEqual([]);
    expect(comparison.orders).toEqual([]);
    expect(comparison.leftOut).toEqual([]);
  });

  it('list no region of a file whose text before an edit the record cannot name, and name the file', () => {
    // The record holds `cart.ts` at the text after the edit only: the readings
    // before it ran a text whose regions nobody can name, so nothing says which
    // of them is `removeItem`, and none of them is a difference.
    const before = (visits: number[]): Loaded => ({
      story: { ...reading([]).story, rows: [['src/cart.ts@0a', 5], ['src/format.ts', 2]], visits: Int32Array.from(visits) },
      files: ['src/cart.ts', 'src/format.ts'],
      regions: [undefined, undefined],
    });
    const comparison = compareLoaded(ROOT, [
      passed(before([1, 2, 3, 4, 5]), before([1, 2, 3, 4, 5])),
      threw(reading([1, 2, 3, 4, 6], [], true), reading([1, 2, 3, 4, 6], [], true)),
    ]);
    expect(comparison.only).toEqual([{ sides: ['passed'], places: [expect.objectContaining({ place: expect.objectContaining({ file: 'src/format.ts' }), path: 'region 0' })], said: [] }, { sides: ['threw'], places: [expect.objectContaining({ place: expect.objectContaining({ file: 'src/format.ts' }), path: 'region 1' })], said: [] }]);
    expect(comparison.orders).toEqual([]);
    expect(comparison.leftOut).toEqual(['src/cart.ts']);
  });

  it('list no region of a file every reading ran at two texts of, one the record cannot name', () => {
    // Both sides loaded `cart.ts` before the edit and after it: one entered a
    // function in the text before, the other its counterpart in the text after.
    const both = (visits: number[], stopped = false): Loaded => {
      const read = reading([], [], stopped);
      return { ...read, story: { ...read.story, rows: [['src/cart.ts@0a', 5], ['src/cart.ts@1f', 5]], visits: Int32Array.from(visits) }, files: ['src/cart.ts', 'src/cart.ts'], regions: [undefined, CART] };
    };
    const comparison = compareLoaded(ROOT, [passed(both([0, 1, 5]), both([0, 1, 5])), threw(both([0, 5, 6], true), both([0, 5, 6], true))]);

    expect(comparison.only).toEqual([]);
    expect(comparison.leftOut).toEqual(['src/cart.ts']);
  });

  it('list no guard\'s value named by its place in a left-out file, and still one in a file it keeps', () => {
    // Only the text after the edit has a guard in `cart.ts`: its value is named
    // by a line and column the text before has no counterpart for.
    const both = (visits: number[], said: [number, string][], stopped = false): Loaded => {
      const read = reading([], said, stopped);
      return {
        ...read,
        story: { ...read.story, rows: [['src/cart.ts@0a', 5], ['src/cart.ts@1f', 5], ['src/format.ts', 2]], visits: Int32Array.from(visits) },
        files: ['src/cart.ts', 'src/cart.ts', 'src/format.ts'],
        regions: [undefined, CART, undefined],
      };
    };
    const after = (): Loaded => both([0, 6, 10], [[2, 'returned base@4:9=1'], [3, 'returned size@2:3=2']], true);
    const comparison = compareLoaded(ROOT, [passed(both([0, 6, 10], []), both([0, 6, 10], [])), threw(after(), after())]);

    expect(comparison.only).toEqual([{ sides: ['threw'], places: [], said: ['returned size@2:3=2'] }]);
    expect(comparison.leftOut).toEqual(['src/cart.ts']);
  });

  it('order no moment of a left-out file, its loading included', () => {
    // Each side loaded `cart.ts` at its own text, one the record cannot name,
    // and said the same line before it on one side and after it on the other.
    const EVALUATING = -2147483648;
    const at = (text: string, said: [number, string][], stopped = false): Loaded => {
      const read = reading([EVALUATING | 1], said, stopped);
      return { ...read, story: { ...read.story, rows: [[`src/cart.ts@${text}`, 5], ['src/format.ts', 2]] }, regions: [text === '0a' ? undefined : CART, undefined] };
    };
    const comparison = compareLoaded(ROOT, [
      passed(at('0a', [[1, 'ready']]), at('0a', [[1, 'ready']])),
      threw(at('1f', [[0, 'ready']], true), at('1f', [[0, 'ready']], true)),
    ]);

    expect(comparison.leftOut).toEqual(['src/cart.ts']);
    expect(comparison.orders).toEqual([]);
  });

  it('leave out no file when every reading ran one text of it', () => {
    expect(compareLoaded(ROOT, [passed(reading([1, 4])), threw(reading([4, 1], [], true))]).leftOut).toEqual([]);
  });

  it('leave out no file when one reading probed a text another only marked as loaded, or ran it at two texts the record names', () => {
    const as = (ids: string[], stopped = false): Loaded => {
      const read = reading([], [], stopped);
      return {
        story: { ...read.story, rows: ids.map((id) => [id, 5] as [string, number]), visits: Int32Array.from(ids.map((_, row) => row * 5 + 1)) },
        files: ids.map(() => 'src/cart.ts'),
        regions: ids.map(() => CART),
      };
    };
    expect(compareLoaded(ROOT, [passed(as(['src/cart.ts@0a']), as(['src/cart.ts@0a'])), threw(as(['src/cart.ts@~0a'], true), as(['src/cart.ts@~0a'], true))]).leftOut).toEqual([]);
    expect(compareLoaded(ROOT, [passed(as(['src/cart.ts@0a', 'src/cart.ts@1f']), as(['src/cart.ts@1f', 'src/cart.ts@0a'])), threw(as(['src/cart.ts@0a', 'src/cart.ts@1f'], true), as(['src/cart.ts@0a', 'src/cart.ts@1f'], true))]).leftOut).toEqual([]);
  });
});
