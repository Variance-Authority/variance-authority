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
const BRANCH = '  if (rate <= 0) {\n    return amount;\n  }\n';

/** The regions the recorder cuts {@link RECORDED} into: one case entered each function, and none the branch. */
function recordedBlocks(): readonly ExecutionBlock[] {
  return sourceCut(RECORDED, FILE, 'presence')!.rows.flatMap(({ kind, name, path, source, startLine, endLine }) => {
    if (startLine === undefined || endLine === undefined) return [];
    const test = kind === 'module' ? [] : endLine <= 7 ? [0] : kind === 'function' ? [1] : [];
    return [{ kind, name, path, source, startLine, endLine, crossings: test.map((at) => ({ test: at, distance: 0 })), ...(kind === 'module' ? { loaded: true as const } : {}) }];
  });
}

/** The parts of `round` no case ran, the rest of its body after the early return one of them, from {@link RECORDED}'s record asked over `tree`, which no run has seen. */
async function unrunOver(tree: string) {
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
    ['--file', FILE, '--function', 'round', '--suite', 'unit', '--root', root], 'covering', flagsFor('covering'), synopsisFor('covering'),
  )));
  expect(answer.tests?.map(({ name }) => name)).toEqual(['rounds']);
  return answer.unrun?.map(({ startLine, endLine, moved }) => ({ lines: [startLine, endLine], moved: moved === true })) ?? [];
}

describe('`covering --function`, of a function edited since its recording', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  it('starts a branch no case took at its own first line, not at a function written above the edit', async () => {
    const edited = RECORDED.replace('export function round(amount: number, rate: number): number {\n  if (rate <= 0) {',
      `${HALF}export function round(amount: number, rate = 0): number {\n  if (rate <= 0 || amount === 0) {`);

    expect(await unrunOver(edited)).toEqual([{ lines: [13, 15], moved: true }, { lines: [16, 16], moved: false }]);
  });

  it('places a branch the edit left alone in its function, and no part of a function renamed', async () => {
    const above = RECORDED.replace('let sum = 0;', 'let sum = 0;\n  let seen = 0;');
    expect(await unrunOver(above)).toEqual([{ lines: [11, 13], moved: false }, { lines: [14, 14], moved: false }]);

    const renamed = RECORDED.replace('function round(', 'function lowered(');
    expect(renamed).toContain(BRANCH);
    expect(await unrunOver(renamed)).toEqual([]);
  });
});
