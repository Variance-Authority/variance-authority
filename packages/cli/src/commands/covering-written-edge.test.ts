import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sourceCut } from '@variance-authority/sense/coverage';
import type { ExecutionBlock } from '@variance-authority/sense/execution';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterEach, describe, expect, it } from 'vitest';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { covering } from './covering.js';
import { DISCOUNTS, ROUNDS, changed, git, recordTotal } from './review-fixture.js';

const FILE = 'src/total.ts';
const RECORDED = `export function applyDiscount(prices: number[]): number {
  let sum = 0;
  for (const price of prices) {
    sum += price;
  }
  return sum;
}

export function round(amount: number, rate: number): number {
  if (rate <= 0) {
    return amount;
  }
  return amount - amount * rate;
}
`;
/** A function no run has seen, written with no blank line between it and its neighbour. */
const HALF = 'export function half(price: number): number {\n  return price / 2;\n}\n';

/** The regions the recorder cuts {@link RECORDED} into: one case entered each function, and none the branch. */
function recordedBlocks(): readonly ExecutionBlock[] {
  return sourceCut(RECORDED, FILE, 'presence')!.rows.flatMap(({ kind, name, path, source, startLine, endLine }) => {
    if (startLine === undefined || endLine === undefined) return [];
    const test = kind === 'module' ? [] : endLine <= 7 ? [0] : kind === 'function' ? [1] : [];
    return [{ kind, name, path, source, startLine, endLine, crossings: test.map((at) => ({ test: at, distance: 0 })), ...(kind === 'module' ? { loaded: true as const } : {}) }];
  });
}

/** `covering --file` of {@link RECORDED}'s record, asked over `tree`, which no run has seen. */
async function askedOver(tree: string) {
  const { root } = await changed({ suites: ['unit'] });
  await writeFile(join(root, FILE), RECORDED);
  git(root, ['commit', '--quiet', '-am', 'recorded']);
  await recordTotal(testCoverageFile(root, { suite: 'unit' }), {
    commit: git(root, ['rev-parse', 'HEAD']),
    text: RECORDED,
    lines: { applyDiscount: [1, 7], round: [9, 14] },
    tests: [{ file: 'test/total.test.ts', complete: true, preconditions: [] }],
    entered: { applyDiscount: ['test/total.test.ts'], round: ['test/total.test.ts'] },
    index: { tests: [DISCOUNTS, ROUNDS], modules: [{ file: FILE, blocks: recordedBlocks() }] },
  });
  await writeFile(join(root, FILE), tree);
  await updateSourceIndex(root);
  const answer = await covering(parseCoveringArgs(readFlags(
    ['--file', FILE, '--suite', 'unit', '--root', root], 'covering', flagsFor('covering'), synopsisFor('covering'),
  )));
  return answer.ranges!.map(({ startLine, endLine, tests, moved, unentered }) => ({
    lines: [startLine, endLine], cases: tests.filter(({ loaded }) => loaded !== true).map(({ name }) => name), moved: moved === true,
    unentered: unentered?.map((region) => [region.startLine, region.endLine]) ?? [],
  }));
}

/** The lines the answer gives a case of its own call, apart from the module's. */
const linesOf = (ranges: Awaited<ReturnType<typeof askedOver>>, name: string) =>
  ranges.filter(({ cases }) => cases.includes(name)).map(({ lines }) => lines);

describe('a file edited since its recording, with a function written against an edited one', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  it('ends the edited function at its own last line when the new one stands under it', async () => {
    const ranges = await askedOver(RECORDED.replace('  return sum;\n}\n', `  return Math.max(sum, 0);\n}\n${HALF}`));
    const named = ranges.filter(({ cases }) => cases.includes('discounts'));

    expect(named.flatMap(({ lines }) => lines)).toEqual([1, 1, 2, 6, 7, 7]);
    expect(named.some(({ lines, moved }) => moved && lines[0]! <= 6 && lines[1]! >= 6)).toBe(true);
    expect(ranges.find(({ lines }) => lines[0] === 8)).toMatchObject({ lines: [8, 11], cases: [] });
  });

  it('starts the edited function and its branch at their own first lines when the new one stands above it', async () => {
    const ranges = await askedOver(RECORDED
      .replace('export function round(amount: number, rate: number): number {\n  if (rate <= 0) {',
        `${HALF}export function round(amount: number, rate = 0): number {\n  if (rate <= 0 || amount === 0) {`));
    const named = ranges.filter(({ cases }) => cases.includes('rounds'));

    expect(Math.min(...named.map(({ lines }) => lines[0]!))).toBe(12);
    expect(named.flatMap(({ unentered }) => unentered)).toEqual([[13, 15]]);
  });

  it('marks a recorded range moved when the edit only removed one of its lines, inside it or at its edge', async () => {
    const movedOf = async (tree: string, name: string) => (await askedOver(tree)).filter(({ cases, moved }) => moved && cases.includes(name)).map(({ lines }) => lines);

    expect(await movedOf(RECORDED.replace('    sum += price;\n', ''), 'discounts')).toEqual([[2, 5]]);
    expect(await movedOf(RECORDED.replace('  let sum = 0;\n', ''), 'discounts')).toEqual([[2, 5]]);
  });

  it('marks the range that holds a line written between two recorded ranges', async () => {
    const ranges = await askedOver(RECORDED.replace('  if (rate <= 0) {', '  const kept = 1 - rate;\n  if (rate <= 0) {'));

    expect(ranges.filter(({ cases, moved }) => cases.length > 0 && moved).map(({ lines }) => lines)).toEqual([[10, 10]]);
  });

  it('marks neither neighbour moved when only the blank line between them was removed', async () => {
    const ranges = await askedOver(RECORDED.replace('}\n\nexport', '}\nexport'));

    expect(ranges.find(({ cases }) => cases.includes('rounds'))).toMatchObject({ lines: [8, 8] });
    expect(ranges.filter(({ cases, moved }) => cases.length > 0 && moved)).toEqual([]);
  });

  it('gives a renamed function only the loop the edit left alone in it, and none of the lines of the one written under it', async () => {
    const ranges = await askedOver(RECORDED
      .replace('applyDiscount', 'totalOf')
      .replace('  return sum;\n}\n', `  return Math.max(sum, 0);\n}\n${HALF}`));

    expect(linesOf(ranges, 'discounts')).toEqual([[3, 3], [4, 5]]);
    expect(linesOf(ranges, 'rounds')).not.toEqual([]);
  });

  it('gives a deleted function none of the lines of the one written in its place', async () => {
    const ranges = await askedOver(`${HALF}${RECORDED.slice(RECORDED.indexOf('\nexport function round'))}`);

    expect(linesOf(ranges, 'discounts')).toEqual([]);
    expect(linesOf(ranges, 'rounds')).not.toEqual([]);
  });
});
