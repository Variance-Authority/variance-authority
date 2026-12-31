import { afterEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import type { Review, ReviewFile, ReviewRegion } from './review.js';
import { BEFORE, changed, DISCOUNTS } from './review-fixture.js';
import { formatReview } from './review-text.js';

// `ci-info` decides CI once, when it loads, so the module is cut: these questions are asked outside CI.
vi.mock('ci-info', () => ({ isCI: false }));

type Motion = NonNullable<NonNullable<Review['motion']>['moved']>['regions'][number];

const moved = (file: string, name: string, startLine: number, endLine: number, motion: Motion['motion'] = 'lost', kind = 'function'): Motion =>
  ({ file, name, startLine, endLine, kind, motion, before: [DISCOUNTS], now: [] });

const region = (name: string, startLine: number, endLine: number, kind = 'function'): ReviewRegion =>
  ({ kind, name, startLine, endLine, reach: 'near', edit: 'modified', cases: 1, changedLineCases: 1, tests: [], called: [] });

/** A file the run ran as the tree holds it, with the regions the change's lines meet. */
const edited = (file: string, regions: readonly ReviewRegion[], written: ReviewFile['written'], cut: ReviewFile['cut'] = []): ReviewFile =>
  ({ file, verdict: 'bodies', recorded: true, ran: true, regions, written, cut });

function comment(files: readonly ReviewFile[], regions: readonly Motion[]): string {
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
    const said = comment([{ file: 'docs/start.md' }], [moved('src/total.ts', 'applyDiscount', 1, 3, 'thinned')]);

    expect(said).toContain(`${FEWER}, in code the change did not edit: applyDiscount in src/total.ts (1 region).`);
    expect(said).not.toContain('changed region is run');
  });

  it('says a function whose caller was edited in another file is in code the change did not edit', () => {
    const said = comment([edited('src/total.ts', [region('total', 1, 4)], [{ start: 2, end: 2 }])], [moved('src/discount.ts', 'applyDiscount', 1, 3)]);

    expect(said).toContain(`${LOST}, in code the change did not edit: applyDiscount in src/discount.ts (1 region).`);
  });

  it('says which are which when the change edited some of them, a branch going with its function', () => {
    const said = comment(
      [edited('src/total.ts', [region('total', 1, 9)], [{ start: 2, end: 2 }])],
      [moved('src/total.ts', 'total', 5, 6, 'lost', 'branch'), moved('src/total.ts', 'round', 11, 13), moved('src/discount.ts', 'applyDiscount', 1, 3)],
    );

    expect(said).toContain(
      `${LOST}, in code the change edited: total in src/total.ts (1 region). In code it did not edit: round in src/total.ts; applyDiscount in src/discount.ts (2 regions).`,
    );
  });

  it('says a function the change only removed text from was edited, and one beside it was not', () => {
    const said = comment(
      [edited('src/total.ts', [], [{ start: 0, end: 0 }], [3])],
      [moved('src/total.ts', 'total', 1, 5), moved('src/total.ts', 'round', 7, 9)],
    );

    expect(said).toContain(`${LOST}, in code the change edited: total in src/total.ts (1 region). In code it did not edit: round in src/total.ts (1 region).`);
  });

  it('says it is not known where removed text could have been in the function a branch sits in', () => {
    const said = comment([edited('src/total.ts', [], [{ start: 0, end: 0 }], [3])], [moved('src/total.ts', 'total', 5, 6, 'lost', 'branch')]);

    expect(said).toContain(`${LOST}, and whether the change edited them is not known: total in src/total.ts (1 region).`);
  });

  it('says it is not known for a file no run ran as the tree holds it', () => {
    const { ran: _ran, ...stale } = edited('src/total.ts', [region('total', 1, 4)], [{ start: 2, end: 2 }]);

    expect(comment([stale], [moved('src/total.ts', 'round', 6, 8)]))
      .toContain(`${LOST}, and whether the change edited them is not known: round in src/total.ts (1 region).`);
  });

  it.each([
    ['only comments', { file: 'src/total.ts', verdict: 'none' as const }, 'in code the change did not edit'],
    ['lines a function holds', edited('src/total.ts', [region('', 1, 9, 'module'), region('total', 2, 5)], [{ start: 3, end: 3 }]), 'in code the change did not edit'],
    ['a line no function holds', edited('src/total.ts', [region('', 1, 9, 'module'), region('total', 2, 5)], [{ start: 7, end: 7 }]), 'in code the change edited'],
    ['a removal alone', edited('src/total.ts', [], [{ start: 0, end: 0 }], [3]), 'and whether the change edited them is not known'],
  ])('places the top level of a file by its own lines, for an edit of %s', (_edit, file, sort) => {
    expect(comment([file], [moved('src/total.ts', '', 1, 9, 'lost', 'module')])).toContain(`${LOST}, ${sort}: the top level in src/total.ts (1 region).`);
  });

  it('says an untouched function of an edited file is not edited, from the diff and the record', async () => {
    const tree = `${BEFORE}\nexport function round(price: number): number {\n  return Math.round(price);\n}\n`;
    const { root, first, against } = await changed({ tree, stopped: true });
    let out = '';
    await main(['review', '--since', first, '--against', against, '--root', root, '--format', 'markdown'], { out: (text) => { out += text; }, err: () => {} });

    expect(out).toContain(`${LOST}, in code the change did not edit: applyDiscount in src/total.ts (1 region).`);
  });
});
