import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterEach, describe, expect, it } from 'vitest';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import { parseReviewArgs } from '../review-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { covering } from './covering.js';
import { review, type Review } from './review.js';
import { formatReview } from './review-text.js';
import { AFTER, AFTER_LINES, DISCOUNTS, ROUNDS, block, changed, git, recordTotal } from './review-fixture.js';

/** Six lines above everything, longer than `applyDiscount` and reaching `round`'s recorded lines. */
const RATES = '// Rates by tier.\nexport const RATES = [\n  0.8,\n  0.7,\n  0.6,\n];\n';

/** The base holds both functions and the record was cut from the base's own text; `tree` is written over it and not run. */
async function editedSince(tree: string, ran: string = AFTER) {
  const { root } = await changed({ suites: ['unit'] });
  git(root, ['commit', '--quiet', '-am', 'base']);
  const base = git(root, ['rev-parse', 'HEAD']);
  await recordTotal(testCoverageFile(root, { suite: 'unit' }), {
    commit: base,
    text: ran,
    tests: [{ file: 'test/total.test.ts', complete: true, preconditions: [] }],
    entered: { applyDiscount: ['test/total.test.ts'], round: ['test/total.test.ts'] },
    index: {
      tests: [DISCOUNTS, ROUNDS],
      modules: [{ file: 'src/total.ts', blocks: [block('applyDiscount', ...AFTER_LINES.applyDiscount, [0]), block('round', ...AFTER_LINES.round, [1])] }],
    },
  });
  await writeFile(join(root, 'src/total.ts'), tree);
  await updateSourceIndex(root);
  const flags = ['--since', base, '--suite', 'unit', '--root', root];
  const answer = await review(parseReviewArgs(readFlags(flags, 'review', flagsFor('review'), synopsisFor('review'))));
  return { root, answer };
}

const total = (answer: Review) => answer.files.find((file) => file.file === 'src/total.ts');
const regions = (answer: Review) => total(answer)?.regions?.map(({ name, startLine, endLine, edit, cases }) => [name, startLine, endLine, edit, cases]);

describe('a review of a change its record was cut before', () => {
  const cwd = process.cwd();
  afterEach(() => process.chdir(cwd));

  it('names an edited function under lines the change wrote above it, at its lines in the tree, and no other', async () => {
    const { root, answer } = await editedSince(`${RATES}${AFTER.replace('0.8', 'RATES[0]!')}`);

    expect(answer.record).toBe('before');
    expect(regions(answer)).toEqual([['applyDiscount', 7, 9, 'modified', 1]]);
    expect(total(answer)?.regions?.[0]?.changedLineCases).toBe(1);

    const asked = await covering(parseCoveringArgs(readFlags(
      ['--file', 'src/total.ts', '--suite', 'unit', '--root', root],
      'covering', flagsFor('covering'), synopsisFor('covering'),
    )));
    expect(asked.ranges?.filter((range) => range.moved === true).map(({ startLine, endLine }) => [startLine, endLine])).toEqual([[7, 9]]);

    const linked = formatReview({ ...answer, head: { ...answer.head!, blob: 'https://example.test/blob/head' } }, 'markdown');
    expect(linked).toContain('src/total.ts:7-9');
    expect(linked).toContain('src/total.ts#L7-L9');
  });

  it('names no function when the change only wrote lines above and between functions it left alone', async () => {
    const above = await editedSince(`${RATES}${AFTER}`);
    expect(regions(above.answer)).toEqual([]);

    const between = await editedSince(AFTER.replace('}\n\n', `}\n\n${RATES}\n`));
    expect(regions(between.answer)).toEqual([]);
  });

  it('names no function by a recorded line, and says so, when the text the record ran over is gone', async () => {
    const { answer } = await editedSince(`${RATES}${AFTER}`, `${AFTER}// lost\n`);

    expect(regions(answer)).toEqual([]);
    expect(total(answer)?.recorded).toBe(true);
    for (const format of ['text', 'markdown'] as const) {
      expect(formatReview(answer, format)).toContain('src/total.ts');
      expect(formatReview(answer, format)).toContain('could not be found');
    }
  });
});
