import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterEach, describe, expect, it } from 'vitest';
import { AFTER, AFTER_LINES, changed } from './review-fixture.js';
import { placedCases, recordedRegions, removedText, type RecordAnswer } from './review-region.js';
import { sourceGraphFor } from './source-graph.js';

const HEAD = 'const RATE = 1;\nvoid RATE;\n';

describe('the regions of a record made before two lines were written at the top of the file', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  const recorded = async () => {
    const { root } = await changed({ suites: ['unit'], committed: true, text: AFTER, lines: AFTER_LINES, tree: `${HEAD}${AFTER}` });
    const record = testCoverageFile(root, { suite: 'unit' });
    const { relations } = await sourceGraphFor(root, ['.']);
    const ask = async (file: string, start: number, end = start) => {
      const now = new Map([[file, [{ start, end }]]]);
      const read = await placedCases(record, now, root);
      return { cases: read.cases, ...(await recordedRegions(record, read, now, relations, root, removedText(''))) };
    };
    return { root, ask };
  };
  const named = ({ regions }: Pick<RecordAnswer, 'regions'>) =>
    regions.get('src/total.ts')?.regions.map(({ name, startLine, endLine }) => [name, startLine, endLine]);

  it('names the function a written line stands in now, and none for the lines above it', async () => {
    const { ask } = await recorded();
    const total = await ask('src/total.ts', 4);
    expect(named(total)).toEqual([['applyDiscount', 3, 5]]);
    expect([...total.unplaced]).toEqual([]);
    expect(named(await ask('src/total.ts', 1, 2))).toEqual([]);
  });

  it('keeps the case index as the record numbers it', async () => {
    const { ask } = await recorded();
    const { cases } = await ask('src/total.ts', 4);
    expect(cases.modules.flatMap(({ blocks }) => blocks.map(({ name, startLine, endLine }) => [name, startLine, endLine])))
      .toEqual([['applyDiscount', 1, 3], ['round', 5, 7]]);
  });

  it('calls nothing unplaced of a file the record holds no case of, or the tree no longer holds', async () => {
    const { root, ask } = await recorded();
    expect([...(await ask('config.json', 1)).unplaced]).toEqual([]);

    await rm(join(root, 'src/total.ts'));
    expect([...(await ask('src/total.ts', 4)).unplaced]).toEqual([]);
  });
});
