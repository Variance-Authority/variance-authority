import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterEach, describe, expect, it } from 'vitest';
import { readExecutionFor } from './execution-input.js';
import { AFTER, AFTER_LINES, changed } from './review-fixture.js';
import { recordedRegions, removedText } from './review-region.js';
import { sourceGraphFor } from './source-graph.js';

/** What the run ran over: the comment on line 4 leaves `round`, below it, out of the recording. */
const RAN = AFTER.replace('\n\nexport function round', '\n/* variance-disable -- runs in the page */\nexport function round') + '/* variance-enable */\n';
const HEAD = 'const RATE = 1;\nvoid RATE;\n';

describe('the regions of a record made before two lines were written at the top of the file', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  const recorded = async () => {
    const { root } = await changed({ suites: ['unit'], text: RAN, lines: AFTER_LINES, tree: `${HEAD}${RAN}` });
    const record = testCoverageFile(root, { suite: 'unit' });
    const { relations } = await sourceGraphFor(root, ['.']);
    const ask = async (file: string, start: number, end = start) => {
      const now = new Map([[file, [{ start, end }]]]);
      const { index } = await readExecutionFor(record, now);
      return recordedRegions(record, index, now, relations, root, removedText(''));
    };
    return { root, ask };
  };
  const named = ({ regions }: Awaited<ReturnType<typeof recordedRegions>>) =>
    regions.get('src/total.ts')?.regions.map(({ name, startLine, endLine }) => [name, startLine, endLine]);

  it('names the function a written line stands in now, and none for the lines above it', async () => {
    const { ask } = await recorded();
    const total = await ask('src/total.ts', 4);
    expect(named(total)).toEqual([['applyDiscount', 3, 5]]);
    expect([...total.unplaced]).toEqual([]);
    expect(named(await ask('src/total.ts', 1, 2))).toEqual([]);
  });

  it('says a comment left the written function out of the recording, by the line that function stands on now', async () => {
    const { ask } = await recorded();
    const { regions } = await ask('src/total.ts', 8);
    expect(regions.get('src/total.ts')?.regions.map(({ name, startLine, endLine, reach }) => [name, startLine, endLine, reach])).toEqual([['round', 7, 9, 'left-out']]);
  });

  it('says what ran in a left-out function is not known when an edit reached it, and calls it neither left out nor untested', async () => {
    const { root, ask } = await recorded();
    await writeFile(join(root, 'src/total.ts'), `${HEAD}${RAN.replace('Math.round(price)', 'Math.floor(price)')}`);
    const { regions, unplaced } = await ask('src/total.ts', 8);

    expect(regions.get('src/total.ts')?.regions).toEqual([]);
    expect([...unplaced]).toEqual([['src/total.ts', 'a comment left `round` out of the recording and an edit reached it, so what ran there is not known']]);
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

describe('a function written directly under one a comment leaves out, both edited in one hunk', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  /** `applyDiscount` left out by a comment, `tail` after it, and `round` on the next line, which no case entered. */
  const page = (tail: string, rounding: string) => [
    '/* variance-disable -- page */ export function applyDiscount(price: number): number {',
    '  return price * 0.8;',
    `} /* variance-enable */${tail}`,
    `export function round(price: number): number { return Math.${rounding}(price); }`,
    '',
  ].join('\n');

  it('does not say the comment left out the function under it', async () => {
    const { root } = await changed({ suites: ['unit'], text: page('', 'round'), tree: page(' // here', 'ceil'), lines: { applyDiscount: [1, 3], round: [4, 4] } });
    const record = testCoverageFile(root, { suite: 'unit' });
    const { relations } = await sourceGraphFor(root, ['.']);
    const now = new Map([['src/total.ts', [{ start: 3, end: 4 }]]]);
    const { index } = await readExecutionFor(record, now);
    const { regions } = await recordedRegions(record, index, now, relations, root, removedText(''));
    expect(regions.get('src/total.ts')?.regions.filter(({ name }) => name === 'round').map(({ startLine, endLine, reach }) => [startLine, endLine, reach]))
      .toEqual([[4, 4, 'unwalked']]);
  });

  it('says so of left-out code the record has no name for', async () => {
    const { root } = await changed({ suites: ['unit'], text: page('', 'round'), tree: page(' // here', 'ceil'), lines: { applyDiscount: [4, 4], round: [4, 4] } });
    const record = testCoverageFile(root, { suite: 'unit' });
    const { relations } = await sourceGraphFor(root, ['.']);
    const now = new Map([['src/total.ts', [{ start: 3, end: 4 }]]]);
    const { index } = await readExecutionFor(record, now);
    const { unplaced } = await recordedRegions(record, index, now, relations, root, removedText(''));
    expect(unplaced.get('src/total.ts')).toContain('a comment left code the record has no name for out of the recording and an edit reached it, so what ran there is not known');
  });
});
