import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterEach, describe, expect, it } from 'vitest';
import { DISCOUNTS, block, changed } from './review-fixture.js';
import { driftedIn, placedIndex, placedLeftOut, type Drifted } from './review-placed.js';

/** `src/moved.ts` stands six lines down, and lost everything it held below line 9. */
const drifted: Drifted = new Map([['src/moved.ts', {
  place: ({ startLine, endLine }) => startLine > 9 ? undefined : { lines: { startLine: startLine + 6, endLine: endLine + 6 }, moved: false },
}]]);

describe('a record placed at the lines of the tree', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  it('moves the regions of a drifted file, drops the ones with no place, and leaves the file beside it alone', () => {
    const still = { file: 'src/still.ts', blocks: [block('kept', 1, 3, [0])] };
    const index = { tests: [DISCOUNTS], modules: [{ file: 'src/moved.ts', blocks: [block('total', 1, 3, [0]), block('gone', 10, 12, [0])] }, still] };

    expect(placedIndex(index, drifted).modules).toEqual([{ file: 'src/moved.ts', blocks: [block('total', 7, 9, [0])] }, still]);
  });

  it('moves the functions a comment leaves out the same way', () => {
    const leftOut = new Map([['src/moved.ts', [[1, 3], [10, 12]] as const], ['src/still.ts', [[1, 3]] as const]]);

    expect([...placedLeftOut(leftOut, drifted)]).toEqual([['src/moved.ts', [[7, 9]]], ['src/still.ts', [[1, 3]]]]);
  });

  it('asks nothing of a changed file the tree no longer holds', async () => {
    const { root } = await changed({ suites: ['unit'] });
    const now = new Map([['src/removed.ts', [{ start: 1, end: 3 }]]]);

    expect([...await driftedIn(testCoverageFile(root, { suite: 'unit' }), root, now, { tests: [], modules: [] })]).toEqual([]);
  });
});
