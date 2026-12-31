import { afterEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import type { Review } from './review.js';
import { BEFORE, changed, DISCOUNTS, type TotalLines } from './review-fixture.js';
import { formatReview } from './review-text.js';

// `ci-info` decides CI once, when it loads, so the module is cut: these questions are asked outside CI.
vi.mock('ci-info', () => ({ isCI: false }));

type Motion = NonNullable<NonNullable<Review['motion']>['moved']>['regions'][number];

const moved = (file: string, name: string, edited: boolean, motion: Motion['motion'] = 'lost', kind = name === '' ? 'module' : 'function'): Motion =>
  ({ file, name, startLine: 1, endLine: 3, kind, motion, edited, before: [DISCOUNTS], now: [] });

function comment(files: Review['files'], regions: readonly Motion[]): string {
  const count = (motion: Motion['motion']): number => regions.filter((one) => one.motion === motion).length;
  const counts = { lost: count('lost'), hidden: count('hidden'), thinned: count('thinned'), gained: count('gained') };
  return formatReview({
    from: 'f'.repeat(40), base: 'since', record: 'ran', files, suite: 1,
    motion: { base: { from: 'a'.repeat(40), kind: 'record' }, moved: { regions, counts, testFiles: [], unread: [], unplaced: [] }, unwritten: [] },
  }, 'markdown');
}

const LOST = '▼ No longer run by any case that ran them at the base';
const FEWER = '▽ Run by fewer cases than at the base';

describe('regions that lost cases, said as edited by the change or not', () => {
  const cwd = process.cwd();
  afterEach(() => {
    process.chdir(cwd);
  });

  it('calls no region changed when the change edited only documentation', () => {
    const said = comment([{ file: 'docs/start.md' }], [moved('src/total.ts', 'applyDiscount', false, 'thinned')]);

    expect(said).toContain(`${FEWER}, in code the change did not edit: applyDiscount in src/total.ts (1 region).`);
    expect(said).not.toContain('changed region is run');
  });

  it('says which are which when the change edited some of them, each method and the top level by its own name', () => {
    const said = comment([], [
      moved('src/cart.ts', 'Cart/add', true), moved('src/cart.ts', 'Cart/add', true, 'lost', 'branch'),
      moved('src/cart.ts', 'Cart/removeItem', false), moved('src/discount.ts', '', false),
    ]);

    expect(said).toContain(
      `${LOST}, in code the change edited: Cart/add in src/cart.ts (2 regions). In code it did not edit: Cart/removeItem in src/cart.ts; the top level in src/discount.ts (2 regions).`,
    );
  });

  it('names functions of both sorts however many lost their cases, and counts the rest', () => {
    const six = (edited: boolean) => Array.from({ length: 6 }, (_, at) => moved('src/total.ts', `${edited ? 'own' : 'other'}${at + 1}`, edited));

    expect(comment([], [...six(true), ...six(false)])).toContain(
      `${LOST}, in code the change edited: own1, own2, own3, own4 in src/total.ts and 2 more functions (6 regions). In code it did not edit: other1, other2, other3, other4 in src/total.ts and 2 more functions (6 regions).`,
    );
  });

  it('says it is not known, for a review.json kept before each region said whether it was edited', () => {
    const { edited: _, ...kept } = moved('src/total.ts', 'total', true);

    expect(comment([{ file: 'src/total.ts' }], [kept as Motion]))
      .toContain(`${LOST}, and whether the change edited them is not known: total in src/total.ts (1 region).`);
  });

  const ARROW = 'export const applyDiscount = (prices: number[]) =>\n  prices\n    .filter(Boolean)\n    .map((p) => p * 0.9)\nexport const other = 1\n';
  const CUT = ARROW.replace('    .map((p) => p * 0.9)\n', '');
  const lines: TotalLines = { applyDiscount: [1, 3], round: [4, 4] };
  const NOTED = BEFORE.replace('  return', '  // Ten percent off.\n  return');

  it.each([
    ['an untouched function of an edited file', { tree: `${BEFORE}\nexport function round(price: number): number {\n  return Math.round(price);\n}\n` }, 'did not edit'],
    ['a function whose last line is removed', { base: { text: ARROW, last: 4 }, tree: CUT, lines }, 'edited'],
    ['a function whose last line is removed beside an edited line', { base: { text: ARROW, last: 4 }, tree: CUT.replace('other = 1', 'other = 2'), lines }, 'edited'],
    ['only a comment inside a function', { base: { text: NOTED, last: 4 }, tree: NOTED.replace('Ten', 'A tenth'), lines: { applyDiscount: [1, 4], round: [5, 5] } }, 'edited'],
    ['a file git is told not to show the lines of', { others: { '.gitattributes': ['src/total.ts -diff\n', 'src/total.ts -diff\n'] } }, 'not known'],
  ])('reads from the diff and the record whether the change edited %s', async (_name, options, sort) => {
    const { root, first, against } = await changed({ ...options, stopped: true });
    const review = async (format: string): Promise<string> => {
      let out = '';
      await main(['review', '--since', first, '--against', against, '--root', root, '--format', format], { out: (text) => { out += text; }, err: () => {} });
      return out;
    };

    expect(await review('markdown')).toContain(`${LOST}, ${sort === 'not known' ? 'and whether the change edited them is not known' : `in code the change ${sort}`}: applyDiscount in src/total.ts (1 region).`);
    expect((JSON.parse(await review('json')) as Review).motion?.moved?.regions.map((region) => [region.name, region.edited]))
      .toEqual([['applyDiscount', sort === 'not known' ? undefined : sort === 'edited']]);
  });
});
