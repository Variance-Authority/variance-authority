import { describe, expect, it } from 'vitest';
import { classOf, handedOf, valuesOf, type ParameterGuard } from './grow-values.js';

const ABOVE_ZERO: ParameterGuard = { name: 'n', subject: 'value', test: 'compare', operator: '>', literal: '0', line: 2 };
const NOT_S: ParameterGuard = { name: 's', subject: 'value', test: 'truthy', line: 3 };

describe('a handed note', () => {
  it('gives each name its value as shown, with a string\'s own comma kept in it', () => {
    expect([...handedOf("handed n=5, s='a, b', d=ref1 Object")]).toEqual([['n', '5'], ['s', "'a, b'"], ['d', 'ref1 Object']]);
  });

  it('keeps in a string what reads like the next name inside it', () => {
    expect([...handedOf("handed s='a, b=c', n=1")]).toEqual([['s', "'a, b=c'"], ['n', '1']]);
  });

  it('leaves out the last value of a note cut at the tap\'s length', () => {
    expect([...handedOf("handed n=5, s='abc…")]).toEqual([['n', '5']]);
  });

  it('gives nothing for a note of another kind', () => {
    expect(handedOf('returned 5').size).toBe(0);
  });
});

describe('a shown value\'s class', () => {
  it.each([
    ['0', '0'], ['-3', 'neg'], ['5', 'num'], ['NaN', 'NaN'], ["''", "''"], ["'a'", 'str'], ['0n', '0n'], ['5n', 'bigint'],
    ['true', 'true'], ['undefined', 'undefined'], ['null', 'null'], ['ref1 Array(0)', 'Array(0)'], ['ref2 Array(7)', 'Array(n)'],
    ['ref3 function pay', 'function'], ['ref4 Map', 'Map'], ['Symbol(a)', 'symbol'],
  ])('reads %s as %s', (shown, kind) => {
    expect(classOf(shown)).toBe(kind);
  });
});

describe('the values of a function\'s parameters', () => {
  it('names what no case handed that a guard sends where no handed value went, at that guard\'s line', () => {
    const values = valuesOf(['n', 's'], [ABOVE_ZERO, NOT_S], [
      { case: 'a', notes: ["handed n=5, s='a'"] },
      { case: 'b', notes: ["handed n=7, s='bc'"] },
    ]);
    expect(values).toEqual([
      {
        name: 'n',
        handed: [{ class: 'num', cases: 2 }],
        unhanded: ['0', 'neg', 'NaN', 'undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 2, guard: 'n > 0' })),
      },
      {
        name: 's',
        handed: [{ class: 'str', cases: 2 }],
        unhanded: ["''", 'undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 3, guard: 's as a condition' })),
      },
    ]);
  });

  it('names a falsy class a condition reads as a handed falsy value of another family second', () => {
    const [s] = valuesOf(['s'], [NOT_S], [{ case: 'a', notes: ["handed s='a'", 'handed s=undefined'] }]);
    // `null` goes where the handed `undefined` went, and is not told apart from it: nullish values are one kind to a condition.
    expect(s!.unhanded).toEqual([{ class: "''", tier: 2, line: 3, guard: 's as a condition', conflated: 'undefined' }]);
  });

  it('lists only what was handed for a parameter no guard reads', () => {
    expect(valuesOf(['n'], [], [{ case: 'a', notes: ['handed n=5'] }])).toEqual([{ name: 'n', handed: [{ class: 'num', cases: 1 }], unhanded: [] }]);
  });

  it('names a parameter no note says, with nothing handed and nothing unhanded', () => {
    expect(valuesOf(['n', 'm'], [], [{ case: 'a', notes: ['handed n=5'] }])[1]).toEqual({ name: 'm', handed: [], unhanded: [] });
  });

  it('names a symbol no case handed where a typeof guard asks for one', () => {
    const SYMBOL: ParameterGuard = { name: 'x', subject: 'typeof', test: 'compare', operator: '===', literal: '"symbol"', line: 2 };
    const [x] = valuesOf(['x'], [SYMBOL], [{ case: 'a', notes: ["handed x='a'"] }]);
    expect(x!.unhanded).toContainEqual({ class: 'symbol', tier: 1, line: 2, guard: 'typeof x === "symbol"' });
  });

  it('reads a handed array by the length the note shows it with', () => {
    const LONG: ParameterGuard = { name: 'xs', subject: 'length', test: 'compare', operator: '>', literal: '1', line: 4 };
    const [xs] = valuesOf(['xs'], [LONG], [{ case: 'a', notes: ['handed xs=ref1 Array(3)'] }]);
    // `Array(n)` was handed, and each length above 1 goes where it went; `Array(0)` and `Array(1)` do not.
    expect(xs!.unhanded.filter((one) => one.class.startsWith('Array'))).toEqual(['Array(0)', 'Array(1)'].map((kind) => ({ class: kind, tier: 1, line: 4, guard: 'xs.length > 1' })));
  });
});
