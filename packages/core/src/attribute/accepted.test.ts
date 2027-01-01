import { describe, expect, it } from 'vitest';
import { acceptedCovers } from './accepted.js';
import type { ChangeMask } from './mask.js';

/** A 96×32 mask with the given 8 px cells changed, by column and row of the grid. */
function at(...cells: readonly (readonly [number, number])[]): ChangeMask {
  const data = new Uint8Array(96 * 32);
  for (const [cx, cy] of cells) data[(cy * 8 + 3) * 96 + cx * 8 + 3] = 1;
  return { width: 96, height: 32, data, changed: cells.length };
}
const none = at();

describe('a difference a person accepted, judged against a base that may have moved', () => {
  it('covers the region accepted when neither side of it moved', () => {
    expect(acceptedCovers({ shown: at([1, 1]), accepted: at([1, 1]), moved: [none, none] })).toBe(true);
  });

  it('covers it when the base moved in another region', () => {
    expect(acceptedCovers({ shown: at([1, 1]), accepted: at([1, 1]), moved: [at([8, 1]), at([8, 1])] })).toBe(true);
  });

  it('does not cover a region nobody accepted, beside one somebody did', () => {
    expect(acceptedCovers({ shown: at([1, 1], [8, 1]), accepted: at([1, 1]), moved: [none, at([8, 1])] })).toBe(false);
  });

  it('does not cover a region nobody accepted when neither side is reported as moved', () => {
    expect(acceptedCovers({ shown: at([1, 1], [8, 1]), accepted: at([1, 1]), moved: [] })).toBe(false);
  });

  it('joins places at the cell size it is given', () => {
    const difference = { shown: at([1, 1]), accepted: at([1, 1]), moved: [at([3, 1])] };
    expect(acceptedCovers(difference)).toBe(true);
    expect(acceptedCovers(difference, 32)).toBe(false);
  });

  it('does not cover an accepted region whose base moved', () => {
    expect(acceptedCovers({ shown: at([1, 1]), accepted: at([1, 1]), moved: [at([1, 1]), none] })).toBe(false);
  });

  it('does not cover an accepted region drawn differently', () => {
    expect(acceptedCovers({ shown: at([1, 1]), accepted: at([1, 1]), moved: [none, at([1, 1])] })).toBe(false);
  });

  it('judges the whole joined region, so a move at its far end is asked about', () => {
    expect(acceptedCovers({ shown: at([1, 1]), accepted: at([1, 1], [2, 1], [3, 1]), moved: [at([3, 1]), at([3, 1])] })).toBe(false);
  });

  it('covers a ring around a base change that touches none of it', () => {
    const ring = [0, 1, 2, 3].flatMap((y) => [0, 1, 2, 3, 4].filter((x) => y % 3 === 0 || x % 4 === 0).map((x) => [x, y] as const));
    const inside = [2, 1] as const;
    // The cell inside touches the ring's cells and stays outside its region: nothing shown joins them.
    expect(acceptedCovers({ shown: at(...ring), accepted: at(...ring), moved: [at(inside), at(inside)] })).toBe(true);
  });

  it('covers nothing that was not shown: no difference is no question', () => {
    expect(acceptedCovers({ shown: none, accepted: at([1, 1]), moved: [at([1, 1]), none] })).toBe(true);
  });

  it('does not judge masks of different sizes', () => {
    expect(acceptedCovers({ shown: at([1, 1]), accepted: { ...at([1, 1]), width: 48, height: 64 }, moved: [none, none] })).toBe(false);
  });
});
