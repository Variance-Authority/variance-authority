import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterEach, describe, expect, it } from 'vitest';
import { AFTER, AFTER_LINES, changed } from './review-fixture.js';
import { placedRecord } from './review-placed.js';

/** What the run ran over: a comment left the function on line 9 out of the recording. */
const RAN = `${AFTER}/* variance-disable -- runs in the page */\nfunction page() {}\n/* variance-enable */\n`;
const HEAD = 'const RATE = 1;\nvoid RATE;\n';

describe('a record placed at the lines of the tree', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  const recorded = async () => {
    const { root } = await changed({ suites: ['unit'], text: RAN, lines: AFTER_LINES, tree: `${HEAD}${RAN}` });
    return { root, place: (file: string) => placedRecord(testCoverageFile(root, { suite: 'unit' }), root, new Map([[file, [{ start: 1, end: 2 }]]])) };
  };
  const lines = ({ modules }: Awaited<ReturnType<typeof placedRecord>>['index']) =>
    modules.flatMap(({ blocks }) => blocks.map(({ name, startLine, endLine }) => [name, startLine, endLine]));

  it('moves the regions and the functions a comment left out by the lines written above them, and keeps the record\'s own numbers beside', async () => {
    const placed = await (await recorded()).place('src/total.ts');

    expect(lines(placed.index)).toEqual([['applyDiscount', 3, 5], ['round', 7, 9]]);
    expect(lines(placed.cases)).toEqual([['applyDiscount', 1, 3], ['round', 5, 7]]);
    expect([...placed.leftOut]).toEqual([['src/total.ts', [[11, 11]]]]);
    expect([...placed.unplaced]).toEqual([]);
  });

  it('places nothing of a changed file the tree no longer holds, or the record holds no case of', async () => {
    const { root, place } = await recorded();
    expect([...(await place('config.json')).leftOut]).toEqual([]);

    await rm(join(root, 'src/total.ts'));
    const gone = await place('src/total.ts');
    expect(gone.index).toBe(gone.cases);
    expect([...gone.leftOut, ...gone.unplaced]).toEqual([]);
  });
});
