import { join } from 'node:path';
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

  it('moves the functions a comment left out of the recorded text the same way', () => {
    const apart = (name: string) => `/* variance-disable -- runs in the page */\nfunction ${name}() {}\n/* variance-enable */\n`;
    const recorded = `${apart('total')}${'\n'.repeat(6)}${apart('gone')}`;

    expect([...placedLeftOut(new Map([['src/moved.ts', { ...drifted.get('src/moved.ts')!, recorded }]]))]).toEqual([['src/moved.ts', [[8, 8]]]]);
    expect([...placedLeftOut(drifted)]).toEqual([['src/moved.ts', []]]);
  });

  it('asks nothing of a changed file the tree no longer holds', async () => {
    const { root } = await changed({ suites: ['unit'] });
    const now = new Map([['src/removed.ts', [{ start: 1, end: 3 }]]]);

    expect([...await driftedIn(testCoverageFile(root, { suite: 'unit' }), root, now, { tests: [], modules: [{ file: 'src/removed.ts', blocks: [] }] })]).toEqual([]);
  });

  it('does not read the record for a changed file it holds no case of', async () => {
    const { root } = await changed({ suites: ['unit'] });
    const now = new Map([['src/total.ts', [{ start: 1, end: 3 }]]]);

    expect([...await driftedIn(join(root, 'no-record.vatc'), root, now, { tests: [], modules: [] })]).toEqual([]);
  });
});
