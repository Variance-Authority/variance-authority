import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ExecutionBlock } from '@variance-authority/sense/execution';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterEach, describe, expect, it } from 'vitest';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import { parseReviewArgs } from '../review-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { covering } from './covering.js';
import { review, type Review } from './review.js';
import { formatHandover } from './review-handover.js';
import { formatReview } from './review-text.js';
import { AFTER, AFTER_LINES, DISCOUNTS, ROUNDS, block, changed, git, recordTotal, roundedBy, type TotalLines } from './review-fixture.js';

/** Six lines above everything, longer than `applyDiscount` and reaching `round`'s recorded lines. */
const RATES = '// Rates by tier.\nexport const RATES = [\n  0.8,\n  0.7,\n  0.6,\n];\n';

/** The two functions of `AFTER`, at its lines, each entered by one case. */
const BLOCKS = [block('applyDiscount', ...AFTER_LINES.applyDiscount, [0]), block('round', ...AFTER_LINES.round, [1])];

/**
 * The record was made at the commit under the base, which holds `AFTER`: its snapshot was cut from `ran`, at `lines`,
 * and its case index holds `blocks`.
 * With `committed`, that commit holds `ran` instead. The base holds `held`, and `tree` is written over it and not run,
 * unless by the suite `beside`.
 */
async function editedSince(tree: string, ran: string = AFTER, lines: TotalLines = AFTER_LINES, beside?: string, held: string = AFTER, { blocks = BLOCKS, committed = false } = {}) {
  const { root } = await changed({ suites: ['unit', ...(beside === undefined ? [] : [beside])] });
  if (committed) await writeFile(join(root, 'src/total.ts'), ran);
  git(root, ['commit', '--quiet', '--allow-empty', '-am', 'recorded']);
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
      modules: [{ file: 'src/total.ts', blocks }],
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
const coveringOf = (root: string) => covering(parseCoveringArgs(readFlags(
  ['--file', 'src/total.ts', '--suite', 'unit', '--root', root],
  'covering', flagsFor('covering'), synopsisFor('covering'),
)));

/** The ranges `covering --file` says an edit touched and a case entered. */
async function movedRanges(root: string) {
  const asked = await coveringOf(root);
  return asked.ranges?.flatMap(({ moved, tests, startLine, endLine }) => (moved === true ? tests.map(({ name }) => [name, startLine, endLine]) : []));
}

describe('a review of a change its record was cut before', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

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

  it('gives an edited function its own lines, not those of a function written against its edge', async () => {
    const half = 'export function half(price: number): number {\n  return price / 2;\n}\n';
    const signature = AFTER.replace('round(price: number)', 'round(price: number, step = 1)');

    const above = await editedSince(signature.replace('}\n\n', `}\n\n${half}`));
    expect(regions(above.answer)).toEqual([['round', 8, 10, 'modified', 1]]);

    const under = 'export function round(price: number): number {\n  return Math.round(price); }\n';
    const below = await editedSince(`${AFTER.slice(0, AFTER.indexOf('export function round'))}${under}${half}`);
    expect(regions(below.answer)).toEqual([['round', 5, 6, 'modified', 1]]);
  });

  it('names no function left alone when the change put it above one it edited', async () => {
    const at = AFTER.indexOf('export function round');
    const [discount, round] = [AFTER.slice(0, at).trimEnd(), AFTER.slice(at).trimEnd()];

    const { answer } = await editedSince(`${round}\n\n${discount.replace('0.8', '0.7')}\n`);

    expect(regions(answer)).toEqual([]);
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
    const said = '`src/total.ts`: the change wrote what may be code of `round`, and the record does not say which code of src/total.ts as it is now is the recorded one';
    for (const text of [formatReview(answer, 'text'), formatReview(answer, 'markdown'), formatHandover([{ review: answer }])]) {
      expect(text).toContain(said);
      expect(text).not.toContain('`applyDiscount`');
    }
  });

  it('heads the comment with what is not known, and not with every region having a case, when an edited function could not be placed', async () => {
    const { answer } = await editedSince(AFTER.replace('0.8', '0.7').replace('Math.round(price)', 'Math.floor(price'));

    const comment = formatReview(answer, 'markdown');
    expect(comment).toContain('> [!NOTE]\n> Some of the changed code could not be placed, so whether a case ran it is not known.');
    expect(comment).not.toContain('Every one of the');
  });

  it('names the edited function it can place beside the one it leaves out', async () => {
    const twice = 'export const a = { round(price: number) { return price + 1; } };\nexport const b = { round(price: number) { return price + 2; } };\n';
    const { answer } = await editedSince(`${AFTER.slice(0, AFTER.indexOf('export function round')).replace('0.8', '0.7')}${twice}`);

    expect(regions(answer)).toEqual([['applyDiscount', 1, 3, 'modified', 1]]);
    expect(formatReview(answer, 'text')).toContain('the change wrote what may be code of `round`');
    expect(formatHandover([{ review: answer }])).toContain('the change wrote what may be code of `round`');
  });

  it('says, in every format, which recorded functions are no longer where it saw them, when the change wrote code outside every function that is', async () => {
    const at = AFTER.indexOf('export function round');
    const [discount, round] = [AFTER.slice(0, at).trimEnd(), AFTER.slice(at).trimEnd()];
    const trees = {
      renamedAndEdited: AFTER.replace('function round(', 'function roundUp(').replace('Math.round', 'Math.floor'),
      movedAndEdited: `${round}\n\n${discount.replace('0.8', '0.7')}\n`,
      replaced: `${discount}\n\nexport const CAP = 3;\n`,
      movedAlone: `${round}\n\n${discount}\n`,
    };
    for (const [change, tree] of Object.entries(trees)) {
      const { answer } = await editedSince(tree);
      const name = change.startsWith('moved') ? 'applyDiscount' : 'round';
      expect({ change, regions: regions(answer) }).toEqual({ change, regions: [] });
      for (const text of [formatReview(answer, 'text'), formatReview(answer, 'markdown'), formatHandover([{ review: answer }])]) {
        expect(text, change).toContain(`\`src/total.ts\`: the change wrote what may be code of \`${name}\``);
      }
      expect(formatHandover([{ review: answer }]), change).not.toMatch(/: no changed function</);
    }
    expect((await editedSince(`${discount}\n`)).answer.unplaced, 'a deletion wrote no code').toBeUndefined();
  });

  it('says an untouched function another was moved above may be what the change wrote, in a file that does not parse', async () => {
    const at = AFTER.indexOf('export function round');
    const { answer } = await editedSince(`${AFTER.slice(at).trimEnd().replace('Math.round(', 'Math.round((')}\n\n${AFTER.slice(0, at).trimEnd()}\n`);

    for (const text of [formatReview(answer, 'text'), formatReview(answer, 'markdown'), formatHandover([{ review: answer }])]) {
      expect(text).toMatch(/the change wrote what may be code of .*`applyDiscount`/);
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

    expect(formatHandover([unit])).toContain('the change wrote what may be code of `round`');
    const both = formatHandover([unit, web]);
    expect(both).toContain('1 changed function');
    expect(both).not.toContain('the change wrote what may be code of `round`');
  });

  it('sums up a function one older record cannot place, though another older record holds the file and names none', async () => {
    const { answer } = await editedSince(AFTER.replace('Math.round(price)', 'Math.floor(price'));
    const { unplaced, ...rest } = answer;
    const [lost, silent] = [{ suite: 'unit', review: answer }, { suite: 'web', review: rest }];
    expect(unplaced).toHaveLength(1);

    for (const sections of [[lost, silent], [silent, lost]]) {
      const handed = formatHandover(sections);
      expect(handed).toContain('<summary>🧭 Coverage of the changed area: no changed function named, 1 changed file with recorded lines that could not be placed</summary>');
      expect(handed).toContain('`unit`: `src/total.ts`: the change wrote what may be code of `round`');
    }
  });

  it('names each file left out for one reason, in every format, and says where the rest are past a dozen', async () => {
    const { answer } = await editedSince(`${RATES}${AFTER}`, `${AFTER}// lost\n`);
    const { reason } = answer.unplaced![0]!;
    const said = (count: number) => {
      const unplaced = Array.from({ length: count }, (_, at) => ({ file: `src/f${at}.ts`, reason }));
      const review = { ...answer, unplaced };
      return [formatReview(review, 'text'), formatReview(review, 'markdown'), formatHandover([{ review }])];
    };

    for (const text of said(3)) expect(text).toContain(`\`src/f0.ts\`, \`src/f1.ts\`, \`src/f2.ts\`: ${reason}.`);
    for (const text of said(14)) {
      expect(text).toContain(`\`src/f11.ts\` and 2 more (\`--format json\` lists every file): ${reason}.`);
      expect(text).not.toContain('src/f12.ts');
    }
  });

  it('leaves unsaid a function only the base had edited', async () => {
    const base = AFTER.replace('Math.round', 'Math.floor');
    const { answer } = await editedSince(base.replace('price * 0.8', 'price * (0.8'), AFTER, AFTER_LINES, undefined, base);

    expect(formatReview(answer, 'text')).toContain('the change wrote what may be code of `applyDiscount`,');
    expect(formatReview(answer, 'text')).not.toContain('`round`');
  });

  it('leaves unsaid a function the base had already deleted or renamed', async () => {
    const at = AFTER.indexOf('export function round');
    for (const base of [AFTER.slice(0, at), AFTER.replace('function round(', 'function roundUp(').replace('Math.round', 'Math.floor')]) {
      const { answer } = await editedSince(base.replace('0.8', '0.7'), AFTER, AFTER_LINES, undefined, base);

      expect(regions(answer)).toEqual([['applyDiscount', 1, 3, 'modified', 1]]);
      expect(answer.unplaced).toBeUndefined();
    }
  });

  it('leaves unsaid a function the base had deleted, though another of its name still stands', async () => {
    const rounding = (name: string, step: number) => `export const ${name} = { round(price: number) { return price + ${step}; } };\n`;
    const base = `export function cap(price: number): number {\n  return price;\n}\n${rounding('b', 2)}`;
    const { answer } = await editedSince(base.replace('return price;', 'return price + 1;'), `${rounding('a', 1)}${base}`, { applyDiscount: [2, 4], round: [5, 5] }, undefined, base,
      { blocks: [block('round', 1, 1, [0]), block('cap', 2, 4, [0]), block('round', 5, 5, [1])], committed: true });

    expect(regions(answer)).toEqual([['cap', 1, 3, 'modified', 1]]);
    expect(formatReview(answer, 'text')).not.toContain('what may be code of');
  });

  it('names no function between two edits when git joins their hunks', async () => {
    const base = `${AFTER}export const CAP = 3;\n`;
    const { root, answer } = await editedSince(base.replace('0.8', '0.7').replace('CAP = 3', 'CAP = 4'), AFTER, AFTER_LINES, undefined, base);
    git(root, ['config', 'diff.interHunkContext', '10']);
    const joined = await review(parseReviewArgs(readFlags(['--since', answer.from, '--suite', 'unit', '--root', root], 'review', flagsFor('review'), synopsisFor('review'))));

    expect(regions(joined)).toEqual([['applyDiscount', 1, 3, 'modified', 1]]);
  });

  it('says nothing more when it names every function the change edited', async () => {
    const { answer } = await editedSince(AFTER.replace('0.8', '0.7'));

    expect(answer.unplaced).toBeUndefined();
    expect(formatReview(answer, 'text')).not.toContain('what may be code of');
  });

  it('says nothing of a record it cannot place where another suite ran the change and names its regions', async () => {
    const { answer } = await editedSince(AFTER.replace('Math.round', 'Math.floor'), `${AFTER}// lost\n`, AFTER_LINES, 'web');

    expect(regions(answer)).toEqual([['round', 5, 7, 'modified', 1]]);
    expect(answer.unplaced).toBeUndefined();
    expect(formatReview(answer, 'text')).not.toContain('could not be found');
  });
  it('says a part of an edited function no case ran could not be placed, and does not sum the function up as reached', async () => {
    const guard = '  if (price < 0) {\n    return 0;\n  }\n';
    const text = AFTER.replace('  return Math.round', `${guard}  return Math.round`);
    const blocks = [BLOCKS[0]!, block('round', 5, 10, [1]), { ...block('round', 6, 8, []), kind: 'branch' as const, path: 'if' }];
    const over = (tree: string) => editedSince(tree, text, { ...AFTER_LINES, round: [5, 10] }, undefined, text, { blocks, committed: true });

    const { answer } = await over(text.replace(`${guard}  return Math.round(price);`, '  return price < 0 ? 0 : Math.round(price);'));
    expect(regions(answer)).toEqual([['round', 5, 7, 'modified', 1]]);
    expect(formatReview(answer, 'text')).toContain('the change wrote what may be code of `round`');
    const comment = formatReview(answer, 'markdown');
    expect(comment).toContain('> [!NOTE]\n> **1 of 1 changed function has code no case in the record is known to have run:** `round`.');
    expect(comment).toContain('· 1 place no case is known to have run');
    const handed = formatHandover([{ review: answer }]);
    expect(handed).toContain('1 with code no case in the record is known to have run');
    expect(handed).toContain('`round` in `src/total.ts` — a part no case in the record is known to have run; the rest 1 case, near');

    const beside = (await over(text.replace('Math.round', 'Math.ceil'))).answer;
    expect(beside.unplaced).toBeUndefined();
    expect(formatHandover([{ review: beside }])).toContain('Every one reached by a case');
  });

  it('says so of a function in a module the same cases ran, when the change edited both', async () => {
    const guard = '  if (price < 0) {\n    return 0;\n  }\n';
    const text = `${AFTER.replace('  return Math.round', `${guard}  return Math.round`)}export let mode = 'a';\n`;
    const last = text.split('\n').length - 1;
    const blocks = [{ ...block('', 1, last, [1]), kind: 'module' as const, path: 'module' }, BLOCKS[0]!, block('round', 5, 10, [1]), { ...block('round', 6, 8, []), kind: 'branch' as const, path: 'if' }];
    const tree = text.replace(`${guard}  return Math.round(price);`, '  return price < 0 ? 0 : Math.round(price);').replace("mode = 'a'", "mode = 'b'");
    const { answer } = await editedSince(tree, text, { ...AFTER_LINES, round: [5, 10] }, undefined, text, { blocks, committed: true });

    const near = answer.files[0]!.regions.filter(({ reach }) => reach === 'near');
    expect(near.map(({ kind, name, partUnplaced }) => [kind, name, partUnplaced])).toEqual([['module', '', undefined], ['function', 'round', true]]);
    expect(formatReview(answer, 'markdown')).toContain('code no case in the record is known to have run:** `round`.');
  });

  it.each([['before', 'log(price);\n  return Math.round(price);'], ['after', 'return Math.round(price);\n  log(price);']])(
    'credits no case with a line written %s the only one of a part no case ran', async (_side, written) => {
      const text = AFTER.replace('  return Math.round', '  if (price < 0) {\n    return 0;\n  }\n  return Math.round');
      const rest = { ...block('round', 9, 9, []), kind: 'continuation' as const, path: 'if#0/after' };
      const { answer } = await editedSince(text.replace('return Math.round(price);', written), text, { ...AFTER_LINES, round: [5, 10] }, undefined, text, {
        blocks: [BLOCKS[0]!, block('round', 5, 10, [1]), rest], committed: true,
      });

      expect(answer.files[0]!.regions.map(({ kind, startLine, endLine, cases, changedLineCases }) => [kind, startLine, endLine, cases, changedLineCases]))
        .toEqual([['function', 5, 11, 1, 0], ['continuation', 9, 10, 0, 0]]);
      expect(formatHandover([{ review: answer }])).not.toContain('Every one reached by a case');
    });

  it('sums a function up by the older record whose cases ran the part it cannot place, whichever suite is read first', async () => {
    const guard = '  if (price < 0) {\n    return 0;\n  }\n';
    const text = AFTER.replace('  return Math.round', `${guard}  return Math.round`);
    const tree = text.replace(`${guard}  return Math.round(price);`, '  return price < 0 ? 0 : Math.round(price);');
    const by = async (suite: string, ran: readonly number[]) => ({
      suite,
      review: (await editedSince(tree, text, { ...AFTER_LINES, round: [5, 10] }, undefined, text, {
        blocks: [BLOCKS[0]!, block('round', 5, 10, [1]), { ...block('round', 6, 8, ran), kind: 'branch' as const, path: 'if' }], committed: true,
      })).answer,
    });
    const [ran, missed] = [await by('unit', [1]), await by('web', [])];

    for (const sections of [[ran, missed], [missed, ran]]) expect(formatHandover(sections)).toContain('1 changed function, reached by a case');
    for (const sections of [[missed], [missed, { ...missed, suite: 'other' }]]) expect(formatHandover(sections)).toContain('1 with code no case in the record is known to have run');
  });

  it('says a part of the top level no case ran could not be placed', async () => {
    const branch = "if (limit > 20) {\n  mode = 'b';\n}\n";
    const text = `${AFTER}export const limit = 10;\nexport let mode = 'a';\n${branch}`;
    const at = AFTER.split('\n').length + 2;
    const blocks = [{ ...block('', 1, at + 2, []), kind: 'module' as const, path: 'module', loaded: true as const }, ...BLOCKS, { ...block('', at, at + 2, []), kind: 'branch' as const, path: 'if#0/then' }];
    const { answer } = await editedSince(text.replace(branch, "mode = limit > 20 ? 'b' : mode;\n"), text, AFTER_LINES, undefined, text, { blocks, committed: true });

    expect(formatReview(answer, 'text')).toContain('the change wrote what may be code of the top level');
    expect(formatHandover([{ review: answer }])).toContain('❔ the top level in `src/total.ts` — a part no case in the record is known to have run');

    const ranWith = async (how: Partial<ExecutionBlock>) => (await editedSince(text.replace(branch, "mode = limit > 20 ? 'b' : mode;\n"), text, AFTER_LINES, undefined, text, {
      blocks: blocks.map((one) => (one.kind === 'branch' ? { ...one, ...how } : one)), committed: true,
    })).answer;
    // A part that ran while the module loaded holds no crossing.
    expect(formatReview(await ranWith({ loaded: true }), 'text')).not.toContain('what may be code of');
    const ran = await ranWith({ crossings: [{ test: 0, distance: 0 }] });
    const [missed, walked] = [{ suite: 'unit', review: answer }, { suite: 'web', review: ran }];
    for (const sections of [[missed, walked], [walked, missed]]) expect(formatHandover(sections)).not.toContain('❔');
  });
});
