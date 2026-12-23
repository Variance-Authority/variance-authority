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
import { DISCOUNTS, ROUNDS, changed, git, recordTotal, type TotalLines } from './review-fixture.js';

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
/** `round` edited, with {@link HALF} directly above it: git joins the two into one hunk. */
const EDITED = RECORDED.replace('export function round(amount: number, rate: number): number {\n  if (rate <= 0) {',
  `${HALF}export function round(amount: number, rate = 0): number {\n  if (rate <= 0 || amount === 0) {`);
const BRANCH = '  if (rate <= 0) {\n    return amount;\n  }\n';

/** A function of three lines, to stand above another. */
const FIRST = 'export function applyDiscount(price: number): number {\n  return price;\n}\n';

/** The regions the recorder cuts `text` into, each called by the cases `ran` numbers. */
function blocksOf(text: string, ran: (block: Pick<ExecutionBlock, 'kind' | 'path' | 'endLine'>) => readonly number[]): readonly ExecutionBlock[] {
  return sourceCut(text, FILE, 'presence')!.rows.flatMap(({ kind, name, path, source, startLine, endLine }) => {
    if (startLine === undefined || endLine === undefined) return [];
    const test = kind === 'module' ? [] : ran({ kind, path, endLine });
    return [{ kind, name, path, source, startLine, endLine, crossings: test.map((at) => ({ test: at, distance: 0 })), ...(kind === 'module' ? { loaded: true as const } : {}) }];
  });
}

/** {@link RECORDED}'s regions: one case entered each function, and none the branch. */
const recordedBlocks = () => blocksOf(RECORDED, ({ kind, endLine }) => (endLine <= 7 ? [0] : kind === 'function' ? [1] : []));

/** What `covering` says of the file, or of one function of it, from {@link RECORDED}'s record asked over `tree`, which no run has seen. */
const askedOver = (tree: string, ...question: string[]) =>
  askedOf(RECORDED, { applyDiscount: [1, 7], round: [9, 14] }, recordedBlocks(), tree, ...question);

/** The same, from a record of `text` holding `blocks`. */
async function askedOf(text: string, lines: TotalLines, blocks: readonly ExecutionBlock[], tree: string, ...question: string[]) {
  const { root } = await changed({ suites: ['unit'] });
  await writeFile(join(root, FILE), text);
  git(root, ['commit', '--quiet', '-am', 'recorded']);
  await recordTotal(testCoverageFile(root, { suite: 'unit' }), {
    commit: git(root, ['rev-parse', 'HEAD']),
    text,
    lines,
    tests: [{ file: 'test/total.test.ts', complete: true, preconditions: [] }],
    entered: Object.fromEntries(Object.keys(lines).map((name) => [name, ['test/total.test.ts']])),
    index: { tests: [DISCOUNTS, ROUNDS], modules: [{ file: FILE, blocks }] },
  });
  await writeFile(join(root, FILE), tree);
  await updateSourceIndex(root);
  return covering(parseCoveringArgs(readFlags(
    ['--file', FILE, ...question, '--suite', 'unit', '--root', root], 'covering', flagsFor('covering'), synopsisFor('covering'),
  )));
}

/** The parts of `round` no case ran, the rest of its body after the early return one of them. */
async function unrunOver(tree: string) {
  const answer = await askedOver(tree, '--function', 'round');
  expect(answer.tests?.map(({ name }) => name)).toEqual(['rounds']);
  return answer.unrun?.map(({ startLine, endLine, moved }) => ({ lines: [startLine, endLine], moved: moved === true })) ?? [];
}

const linesOf = (runs: readonly { readonly startLine: number; readonly endLine: number }[]) =>
  runs.flatMap(({ startLine, endLine }) => Array.from({ length: endLine - startLine + 1 }, (_, at) => startLine + at));

describe('`covering --function`, of a function edited since its recording', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  it('starts a branch no case took at its own first line, not at a function written above the edit', async () => {
    expect(await unrunOver(EDITED)).toEqual([{ lines: [13, 15], moved: true }, { lines: [16, 16], moved: false }]);
  });

  it('places a branch the edit left alone in its function, and no part of a function renamed', async () => {
    const above = RECORDED.replace('let sum = 0;', 'let sum = 0;\n  let seen = 0;');
    expect(await unrunOver(above)).toEqual([{ lines: [11, 13], moved: false }, { lines: [14, 14], moved: false }]);

    const renamed = RECORDED.replace('function round(', 'function lowered(');
    expect(renamed).toContain(BRANCH);
    expect(await unrunOver(renamed)).toEqual([]);
  });

  it('gives the arm no case took its own lines when both arms were recorded on one line', async () => {
    const arms = (then: string, otherwise: string) => `${FIRST}export function round(amount: number, rate: number): number {\n${then}${otherwise}}\n`;
    const recorded = arms('  if (rate <= 0) { return amount; } ', 'else { return amount - amount * rate; }\n');
    const split = arms('  if (rate <= 0) {\n    return amount;\n  } ', 'else {\n    return amount - amount * rate;\n  }\n');
    const branches = blocksOf(recorded, () => []).filter(({ kind }) => kind === 'branch');
    expect(branches).toHaveLength(2);
    const unrunWhen = async (ran: string) => (await askedOf(recorded, { applyDiscount: [1, 3], round: [4, 6] },
      blocksOf(recorded, ({ kind, path }) => (kind === 'function' || (kind === 'branch' && path === ran) ? [1] : [])), split, '--function', 'round')).unrun?.map(({ startLine, endLine }) => [startLine, endLine]);

    expect(await unrunWhen(branches[1]!.path)).toEqual([[5, 7]]);
    expect(await unrunWhen(branches[0]!.path)).toEqual([[7, 9]]);
  });

  it('says the run of a part no case took is not known when the edit leaves its lines unknown', async () => {
    const guarded = RECORDED.replace('  if (rate <= 0) {', '  if (amount < 0) {\n    return 0;\n  }\n  if (rate <= 0 || rate > 1) {');
    const ternary = RECORDED.replace(`${BRANCH}  return amount - amount * rate;`, '  return rate <= 0 ? amount : amount - amount * rate;');
    const renamed = RECORDED.replace('function round(', 'function lowered(');
    const notKnown = async (tree: string) => linesOf((await askedOver(tree, '--function', 'round')).unknown?.lines ?? []);

    expect(await notKnown(guarded)).toEqual([10, 11, 12, 13, 14, 15]);
    expect(await notKnown(ternary)).toEqual([10]);
    expect(await notKnown(renamed)).toEqual([9, 10, 11, 12, 13, 14]);
    expect(await notKnown(RECORDED.replace('let sum = 0;', 'let sum = 1;'))).toEqual([]);
  });
});

describe('`covering --line`, of a function edited since its recording', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  it('credits no case with a line of a renamed function, as `--file` and `--function` do not', async () => {
    const renamed = RECORDED.replace('function round(', 'function lowered(');
    for (const line of [10, 13]) {
      const answer = await askedOver(renamed, '--line', String(line));
      expect(answer.tests).toEqual([]);
      expect(answer.state).toBeUndefined();
      expect(answer.unknown?.lines).toEqual([{ startLine: line, endLine: line }]);
    }
    const across = await askedOver(renamed, '--line', '3-13');
    // The blank line between the two is the module's, which both cases loaded.
    expect(across.tests?.map(({ name, loaded }) => [name, loaded === true])).toEqual([['discounts', false], ['rounds', true]]);
    expect(across.unknown?.lines).toEqual([{ startLine: 9, endLine: 13 }]);
  });
});

describe('`covering --file`, of a function edited since its recording', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  it('credits the cases of an edited function with no line of one written above it, and starts its unrun branch where `--function` does', async () => {
    const { ranges } = await askedOver(EDITED);
    const rounds = ranges!.filter(({ tests }) => tests.some(({ name, loaded }) => name === 'rounds' && loaded !== true));

    expect(rounds[0]).toMatchObject({ startLine: 12, moved: true });
    expect(ranges!.flatMap(({ unentered }) => unentered ?? []).map(({ startLine, endLine }) => [startLine, endLine])).toContainEqual([13, 15]);
  });

  it('says whether a case ran a renamed function is not known, and lists none of its lines', async () => {
    const answer = await askedOver(RECORDED.replace('function round(', 'function lowered('));

    expect(linesOf(answer.unknown!.lines)).toEqual([9, 10, 11, 12, 13, 14]);
    expect(answer.unknown!.why).toContain('the record does not say which code of src/total.ts as it is now is the recorded one');
    expect(linesOf(answer.ranges!).filter((line) => line >= 9)).toEqual([]);
    expect(linesOf(answer.ranges!.filter(({ tests }) => tests.some(({ name }) => name === 'discounts')))).toContain(3);
  });

  it('credits no case with the body of a branch whose condition the edit removed', async () => {
    const answer = await askedOver(RECORDED.replace(BRANCH, '    return amount;\n'));

    expect(linesOf(answer.unknown!.lines)).toEqual([10]);
    expect(linesOf(answer.ranges!)).not.toContain(10);
  });

  it('keeps a case on the last line of its function when the edit removed the next one', async () => {
    const answer = await askedOver(RECORDED.slice(0, RECORDED.indexOf('\nexport function round')));

    expect(answer.unknown).toBeUndefined();
    expect(linesOf(answer.ranges!)).toContain(7);
  });
  it('lists a function written since the recording in no range, not as code the module ran while loading', async () => {
    const answer = await askedOver(RECORDED.replace('\nexport function round', `\n${HALF}\nexport function round`));

    expect(linesOf(answer.ranges!).filter((line) => line >= 9 && line <= 11)).toEqual([]);
    expect(linesOf([...answer.written ?? [], ...answer.unknown?.lines ?? []])).toEqual(expect.arrayContaining([9, 10, 11]));
  });
});
