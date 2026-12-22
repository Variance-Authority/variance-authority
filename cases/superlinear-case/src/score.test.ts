import { describe, expect, it } from 'vitest';
import { exponent, foundAll, judge, score, sizeOf, type Labelled } from './score.js';

const twice: Labelled = {
  id: 'twice',
  labels: [
    { id: 'walk', callee: 'Items/_update', real: true },
    { id: 'memo', caller: 'charge', callee: 'all', real: false, class: 'memoised edge, real caller' },
  ],
  marks: { 'amplifiers:quadratic': ['walk'], 'amplifiers:driven': [], 'amplifiers:growing': [], growth: [], 'growth:hidden': [], repeats: ['memo'] },
};

describe('judging one case', () => {
  it('names the label each mark matches, by the end of its name, and the caller where the label gives one', () => {
    const judged = judge(twice, [
      { signal: 'amplifiers:quadratic', callee: 'bundle.mjs/../lib/Items/_update' },
      { signal: 'repeats', caller: 'x/charge', callee: 'x/all' },
    ]);
    expect(judged).toEqual({
      marked: { 'amplifiers:quadratic': ['walk'], 'amplifiers:driven': [], 'amplifiers:growing': [], growth: [], 'growth:hidden': [], repeats: ['memo'] },
      unlabelled: [],
      differs: [],
    });
  });

  it('refuses a mark no label holds, and names the signal whose marks left the table', () => {
    const judged = judge(twice, [
      { signal: 'amplifiers:quadratic', callee: 'Items/_update' },
      { signal: 'amplifiers:growing', callee: 'Items/_update' },
      { signal: 'growth', callee: 'Other/thing' },
    ]);
    expect(judged.unlabelled).toEqual([{ signal: 'growth', callee: 'Other/thing' }]);
    expect(judged.differs).toEqual([
      { signal: 'repeats', expected: ['memo'], actual: [] },
      { signal: 'amplifiers:growing', expected: [], actual: ['walk'] },
    ]);
  });

  it('reads `repeats` as a ranking: on a case with no real label its top loop claims nothing', () => {
    const linear: Labelled = { ...twice, labels: [{ id: 'memo', callee: 'all', real: false, class: 'linear' }] };
    expect(judge(linear, [{ signal: 'repeats', callee: 'x/anything' }]).unlabelled).toEqual([]);
  });

  it('does not take a label whose caller differs', () => {
    expect(judge(twice, [{ signal: 'repeats', caller: 'other', callee: 'all' }]).unlabelled).toHaveLength(1);
  });

  it('takes a mark with a caller only on a label naming that caller, so a mark moved to another edge leaves the table', () => {
    expect(judge(twice, [{ signal: 'amplifiers:quadratic', caller: 'run', callee: 'Items/_update' }]).unlabelled).toHaveLength(1);
  });
});

describe('scoring the inventory', () => {
  it('counts marks for precision, and cases for recall: a case is found where any of its real labels is marked', () => {
    const scored = score([twice], { twice: judge(twice, [{ signal: 'amplifiers:quadratic', callee: 'Items/_update' }, { signal: 'repeats', caller: 'charge', callee: 'all' }]) });
    expect(scored['amplifiers:quadratic']).toEqual({ real: 1, falseMarks: 0, found: 1, missed: 0, precision: 1, recall: 1 });
    expect(scored.repeats).toEqual({ real: 0, falseMarks: 1, found: 0, missed: 1, precision: undefined, recall: 0 });
    expect(scored.growth).toEqual({ real: 0, falseMarks: 0, found: 0, missed: 1, precision: undefined, recall: 0 });
  });

  it('finds a case once however many of its real labels a signal marks, and leaves a case with none out of recall', () => {
    const wide: Labelled = {
      id: 'wide',
      labels: [
        { id: 'a', callee: 'a', real: true },
        { id: 'b', callee: 'b', real: true },
      ],
      marks: { growth: ['a', 'b'], repeats: [], 'amplifiers:quadratic': [], 'amplifiers:driven': [], 'amplifiers:growing': [] },
    };
    const linear: Labelled = { id: 'linear', labels: [{ id: 'c', callee: 'c', real: false, class: 'linear' }], marks: wide.marks };
    const judged = { wide: judge(wide, [{ signal: 'growth', callee: 'a' }, { signal: 'growth', callee: 'b' }]), linear: judge(linear, [{ signal: 'growth', callee: 'c' }]) };
    expect(score([wide, linear], judged).growth).toEqual({ real: 2, falseMarks: 1, found: 1, missed: 0, precision: 2 / 3, recall: 1 });
  });
});

describe('the size of a story', () => {
  it('reads the size from the name `n <size>`', () => {
    expect(sizeOf('n 800')).toBe(800);
  });
});

describe('the exponent of the work', () => {
  it('reads the step between the last doublings, so a fixed cost drops out', () => {
    const quadratic = [10, 20, 40, 80].map((n) => ({ size: n, visits: 5000 + 3 * n * n }));
    const linear = [10, 20, 40, 80].map((n) => ({ size: n, visits: 5000 + 7 * n }));
    expect(exponent(quadratic)).toBeCloseTo(2, 5);
    expect(exponent(linear)).toBeCloseTo(1, 5);
  });

  it('has none under three sizes', () => {
    expect(exponent([{ size: 1, visits: 2 }, { size: 2, visits: 4 }])).toBeUndefined();
  });
});

describe('foundAll', () => {
  const marked = (row: number) => row > 0;

  it('gives every row of an answer that left none out', () => {
    expect(foundAll({ found: [1, 2] }, '--growth', marked)).toEqual([1, 2]);
  });

  it('takes an answer cut after an unmarked row, since marked rows come first', () => {
    expect(foundAll({ found: [1, 0], more: 3 }, '--amplifiers', marked)).toEqual([1, 0]);
  });

  it('refuses an answer cut on a marked row, so a mark past the cut is never left unscored', () => {
    expect(() => foundAll({ found: [1, 2], more: 3 }, '--growth', marked)).toThrow('--growth left 3 rows out after a marked one');
  });
});
