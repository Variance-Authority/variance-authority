import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import { parseReviewArgs } from '../review-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { covering } from './covering.js';
import { formatCovering } from './covering-text.js';
import { review, type Review } from './review.js';
import { formatHandover } from './review-handover.js';
import { formatReview } from './review-text.js';
import { AFTER, AFTER_LINES, DISCOUNTS, ROUNDS, block, changed, git, recordTotal, roundedBy, type TotalLines } from './review-fixture.js';

/** Six lines above everything, longer than `applyDiscount` and reaching `round`'s recorded lines. */
const RATES = '// Rates by tier.\nexport const RATES = [\n  0.8,\n  0.7,\n  0.6,\n];\n';

/**
 * The record was made at the commit under the base, which holds `AFTER`: its snapshot was cut from `ran`, at `lines`,
 * and its case index stands at that text's lines. The base holds `held`, and `tree` is written over it and not run,
 * unless by the suite `beside`.
 */
async function editedSince(tree: string, ran: string = AFTER, lines: TotalLines = AFTER_LINES, beside?: string, held: string = AFTER) {
  const { root } = await changed({ suites: ['unit', ...(beside === undefined ? [] : [beside])] });
  git(root, ['commit', '--quiet', '-am', 'recorded']);
  const recorded = git(root, ['rev-parse', 'HEAD']);
  await writeFile(join(root, 'src/total.ts'), held);
  git(root, ['commit', '--quiet', '--allow-empty', '-am', 'base']);
  const base = git(root, ['rev-parse', 'HEAD']);
  await recordTotal(testCoverageFile(root, { suite: 'unit' }), {
    commit: recorded,
    text: ran,
    lines,
    tests: [{ file: 'test/total.test.ts', complete: true, preconditions: [] }],
    entered: { applyDiscount: ['test/total.test.ts'], round: ['test/total.test.ts'] },
    index: {
      tests: [DISCOUNTS, ROUNDS],
      modules: [{ file: 'src/total.ts', blocks: [block('applyDiscount', ...AFTER_LINES.applyDiscount, [0]), block('round', ...AFTER_LINES.round, [1])] }],
    },
  });
  await writeFile(join(root, 'src/total.ts'), tree);
  if (beside !== undefined) await roundedBy(root, base, beside, tree);
  await updateSourceIndex(root);
  const flags = ['--since', base, '--suite', 'unit', '--root', root, ...(beside === undefined ? [] : ['--coverage'])];
  const answer = await review(parseReviewArgs(readFlags(flags, 'review', flagsFor('review'), synopsisFor('review'))));
  return { root, answer };
}

const total = (answer: Review) => answer.files.find((file) => file.file === 'src/total.ts');
const regions = (answer: Review) => total(answer)?.regions?.map(({ name, startLine, endLine, edit, cases }) => [name, startLine, endLine, edit, cases]);

/** `covering --file`, over the same record and tree. */
const coveringOf = (root: string, ...more: string[]) => covering(parseCoveringArgs(readFlags(
  ['--file', 'src/total.ts', '--suite', 'unit', '--root', root, ...more],
  'covering', flagsFor('covering'), synopsisFor('covering'),
)));

/** The ranges `covering --file` says an edit touched and a case entered. */
async function movedRanges(root: string) {
  const asked = await coveringOf(root);
  return asked.ranges?.flatMap(({ moved, tests, startLine, endLine }) => (moved === true ? tests.map(({ name }) => [name, startLine, endLine]) : []));
}

describe('a review of a change its record was cut before', () => {
  const cwd = process.cwd();
  afterEach(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  it('names an edited function under lines the change wrote above it, at its lines in the tree, and no other', async () => {
    const { root, answer } = await editedSince(`${RATES}${AFTER.replace('0.8', 'RATES[0]!')}`);

    expect(answer.record).toBe('before');
    expect(regions(answer)).toEqual([['applyDiscount', 7, 9, 'modified', 1]]);
    expect(total(answer)?.regions?.[0]?.changedLineCases).toBe(1);

    expect(await movedRanges(root)).toEqual([['discounts', 7, 9]]);

    const linked = formatReview({ ...answer, head: { ...answer.head!, blob: 'https://example.test/blob/head' } }, 'markdown');
    expect(linked).toContain('src/total.ts:7-9');
    expect(linked).toContain('src/total.ts#L7-L9');
  });

  it('names no function when the change only wrote lines above and between functions it left alone', async () => {
    const above = await editedSince(`${RATES}${AFTER}`);
    expect(regions(above.answer)).toEqual([]);

    const between = await editedSince(AFTER.replace('}\n\n', `}\n\n${RATES}\n`));
    expect(regions(between.answer)).toEqual([]);

    const added = await editedSince(AFTER.replace('}\n\n', '}\n\nexport function half(price: number): number {\n  return price / 2;\n}\n\n'));
    expect(regions(added.answer)).toEqual([]);
  });

  it('gives an edited function its own lines, not those of a function written against its edge, as `covering --file` does', async () => {
    const half = 'export function half(price: number): number {\n  return price / 2;\n}\n';
    const signature = AFTER.replace('round(price: number)', 'round(price: number, step = 1)');

    const above = await editedSince(signature.replace('}\n\n', `}\n\n${half}`));
    expect(regions(above.answer)).toEqual([['round', 8, 10, 'modified', 1]]);
    expect(await movedRanges(above.root)).toEqual([['rounds', 8, 10]]);

    const under = 'export function round(price: number): number {\n  return Math.round(price); }\n';
    const below = await editedSince(`${AFTER.slice(0, AFTER.indexOf('export function round'))}${under}${half}`);
    expect(regions(below.answer)).toEqual([['round', 5, 6, 'modified', 1]]);
    expect(await movedRanges(below.root)).toEqual([['rounds', 5, 6]]);
  });

  it('names no function left alone when the change put it above one it edited', async () => {
    const at = AFTER.indexOf('export function round');
    const [discount, round] = [AFTER.slice(0, at).trimEnd(), AFTER.slice(at).trimEnd()];

    const { answer } = await editedSince(`${round}\n\n${discount.replace('0.8', '0.7')}\n`);

    expect(regions(answer)).toEqual([]);
  });

  it('names no function left alone between two edits when git is set to print nearby hunks as one', async () => {
    vi.stubEnv('GIT_CONFIG_COUNT', '1');
    vi.stubEnv('GIT_CONFIG_KEY_0', 'diff.interHunkContext');
    vi.stubEnv('GIT_CONFIG_VALUE_0', '20');

    const { answer } = await editedSince(`${AFTER.replace('0.8', '0.7')}\nexport const CAP = 3;\n`);

    expect(regions(answer)).toEqual([['applyDiscount', 1, 3, 'modified', 1]]);
  });

  it('names no function the base had already edited when the change wrote another against its edge', async () => {
    const base = AFTER.replace('Math.round(price);\n}', 'Math.round(price); }');
    const { answer } = await editedSince(`${base}export function half(price: number): number {\n  return price / 2;\n}\n`, AFTER, AFTER_LINES, undefined, base);

    expect(answer.unplaced).toBeUndefined();
    expect(regions(answer)).toEqual([]);
  });

  it('names no function by a recorded line, and says so, when the text the record ran over is gone', async () => {
    const { answer } = await editedSince(`${RATES}${AFTER}`, `${AFTER}// lost\n`);

    expect(regions(answer)).toEqual([]);
    expect(total(answer)?.recorded).toBe(true);
    for (const format of ['text', 'markdown'] as const) {
      expect(formatReview(answer, format)).toContain('src/total.ts');
      expect(formatReview(answer, format)).toContain('could not be found');
    }
    const handed = formatHandover([{ review: answer }]);
    expect(handed).toContain('<summary>🧭 Coverage of the changed area: no changed function named, 1 changed file with recorded lines that could not be placed</summary>');
    expect(handed).toContain('could not be found');
  });

  it('says which edited function it leaves out, in every format, when the tree does not say where it is', async () => {
    const { answer } = await editedSince(AFTER.replace('Math.round(price)', 'Math.floor(price'));

    expect(regions(answer)).toEqual([]);
    expect(answer.unplaced?.map(({ file }) => file)).toEqual(['src/total.ts']);
    const said = '`src/total.ts`: an edit reached the lines where the record saw `round`, and which lines are its own now is not known';
    for (const text of [formatReview(answer, 'text'), formatReview(answer, 'markdown'), formatHandover([{ review: answer }])]) {
      expect(text).toContain(said);
      expect(text).not.toContain('`applyDiscount`');
    }
  });

  it('names the edited function it can place beside the one it leaves out', async () => {
    const twice = 'export const a = { round(price: number) { return price + 1; } };\nexport const b = { round(price: number) { return price + 2; } };\n';
    const { answer } = await editedSince(`${AFTER.slice(0, AFTER.indexOf('export function round')).replace('0.8', '0.7')}${twice}`);

    expect(regions(answer)).toEqual([['applyDiscount', 1, 3, 'modified', 1]]);
    expect(formatReview(answer, 'text')).toContain('an edit reached the lines where the record saw `round`');
    expect(formatHandover([{ review: answer }])).toContain('an edit reached the lines where the record saw `round`');
  });

  it('says, in every format, which recorded functions are no longer found, and claims no edit of them', async () => {
    const at = AFTER.indexOf('export function round');
    const [discount, round] = [AFTER.slice(0, at).trimEnd(), AFTER.slice(at).trimEnd()];
    const trees = {
      renamedAndEdited: AFTER.replace('function round(', 'function roundUp(').replace('Math.round', 'Math.floor'),
      movedAndEdited: `${round}\n\n${discount.replace('0.8', '0.7')}\n`,
      replaced: `${discount}\n\nexport const CAP = 3;\n`,
      deleted: `${discount}\n`,
      movedAlone: `${round}\n\n${discount}\n`,
    };
    for (const [change, tree] of Object.entries(trees)) {
      const { answer } = await editedSince(tree);
      const name = change.startsWith('moved') ? 'applyDiscount' : 'round';
      expect({ change, regions: regions(answer) }).toEqual({ change, regions: [] });
      for (const text of [formatReview(answer, 'text'), formatReview(answer, 'markdown'), formatHandover([{ review: answer }])]) {
        expect(text, change).toContain(`\`src/total.ts\`: the record holds \`${name}\`, which can no longer be found where it saw it`);
        expect(text, change).not.toContain('an edit');
      }
      expect(formatHandover([{ review: answer }]), change).not.toMatch(/: no changed function</);
    }
  });

  it('claims no edit of an untouched function another was moved above, in a file that does not parse', async () => {
    const at = AFTER.indexOf('export function round');
    const { answer } = await editedSince(`${AFTER.slice(at).trimEnd().replace('Math.round(', 'Math.round((')}\n\n${AFTER.slice(0, at).trimEnd()}\n`);

    for (const text of [formatReview(answer, 'text'), formatReview(answer, 'markdown'), formatHandover([{ review: answer }])]) {
      expect(text).toMatch(/an edit reached the lines where the record saw .*`applyDiscount`/);
      expect(text).not.toContain('an edit touched');
    }
  });

  it('hands over a function one suite cannot place by the suite that ran the change, and says nothing more', async () => {
    const tree = AFTER.replace('Math.round(price)', 'Math.floor(price');
    const { root, answer } = await editedSince(tree, AFTER, AFTER_LINES, 'web');
    const of = async (suite: string) => ({
      suite,
      review: await review(parseReviewArgs(readFlags(['--since', answer.from, '--suite', suite, '--root', root], 'review', flagsFor('review'), synopsisFor('review')))),
    });
    const [unit, web] = [await of('unit'), await of('web')];

    expect(formatHandover([unit])).toContain('an edit reached the lines where the record saw `round`');
    const both = formatHandover([unit, web]);
    expect(both).toContain('1 changed function');
    expect(both).not.toContain('an edit reached the lines where the record saw `round`');
  });

  it('leaves unsaid a function only the base had edited', async () => {
    const base = AFTER.replace('Math.round', 'Math.floor');
    const { answer } = await editedSince(base.replace('price * 0.8', 'price * (0.8'), AFTER, AFTER_LINES, undefined, base);

    expect(formatReview(answer, 'text')).toContain('an edit reached the lines where the record saw `applyDiscount`,');
    expect(formatReview(answer, 'text')).not.toContain('`round`');
  });

  it('says nothing more when it names every function the change edited', async () => {
    const { answer } = await editedSince(AFTER.replace('0.8', '0.7'));

    expect(answer.unplaced).toBeUndefined();
    expect(formatReview(answer, 'text')).not.toContain('an edit');
  });

  it('says nothing of a record it cannot place where another suite ran the change and names its regions', async () => {
    const { answer } = await editedSince(AFTER.replace('Math.round', 'Math.floor'), `${AFTER}// lost\n`, AFTER_LINES, 'web');

    expect(regions(answer)).toEqual([['round', 5, 7, 'modified', 1]]);
    expect(answer.unplaced).toBeUndefined();
    expect(formatReview(answer, 'text')).not.toContain('could not be found');
  });

  it('names no function by a line of the case index, and says so, when the index was cut from another text than the snapshot', async () => {
    const tree = `${RATES}${AFTER}`;
    const { root, answer } = await editedSince(tree, tree, { applyDiscount: [7, 9], round: [11, 13] });

    expect(regions(answer)).toEqual([]);
    expect(answer.record).toBe('before');
    expect(formatReview(answer, 'text')).toContain('`src/total.ts`: the record\'s cases were cut from another text than its rows');
    expect(formatReview(answer, 'text')).not.toContain('could not be found');
    expect(formatHandover([{ review: answer }])).toContain('no changed function named, 1 changed file with recorded lines that could not be placed');

    const asked = await coveringOf(root);
    expect(asked.ranges).toBeUndefined();
    expect(asked.tests?.map(({ name }) => name).sort()).toEqual(['discounts', 'rounds']);
    const said = formatCovering(asked, 'text', Date.now());
    expect(said).toContain("The record's cases of src/total.ts were cut from another text than its rows, so no recorded line is a place in it.");
    expect(said).not.toContain('could not be found');

    const named = await coveringOf(root, '--function', 'round');
    expect(named).toMatchObject({ frame: 'stale', cutApart: true });
    expect(named.tests?.map(({ name }) => name)).toEqual(['rounds']);
    const why = formatCovering(named, 'text', Date.now());
    expect(why).toContain("The record's cases of src/total.ts were cut from another text than its rows");
    expect(why).not.toContain('could not be found');
  });
});
