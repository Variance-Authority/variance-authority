import { describe, expect, it } from 'vitest';
import { handedOf } from './grow-values-notes.js';
import { classOf } from './grow-values-classes.js';
import { outcome } from './grow-values-outcome.js';
import { valuesOf as valuesGiven, type ParameterGuard } from './grow-values.js';

/** The classes alone: each class's arbitrary is `grow-arbitraries.test.ts`'s to pin. */
const valuesOf = (...args: Parameters<typeof valuesGiven>): ReturnType<typeof valuesGiven> => valuesGiven(...args).map((param) => ({
  ...param,
  handed: param.handed.map(({ arbitrary: _, ...one }) => one),
  unhanded: param.unhanded.map(({ arbitrary: _, ...one }) => one),
}));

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

  it('splits by the names the function binds, so a quote and a name inside a string start no other parameter', () => {
    expect([...handedOf("handed s='a', b=1', t=2", ['s', 't'])]).toEqual([['s', "'a', b=1'"], ['t', '2']]);
  });

  it('gives the last bound parameter what reads like an earlier one inside its string, and lets nothing overwrite a value read', () => {
    expect([...handedOf("handed a=1, s='x', a=1'", ['a', 's'])]).toEqual([['a', '1'], ['s', "'x', a=1'"]]);
  });

  it('ends the last bound parameter\'s string at a path of a bound parameter that follows it', () => {
    expect([...handedOf("handed o=ref1 Object, s='x', o.a=2", ['o', 's'])]).toEqual([['o', 'ref1 Object'], ['s', "'x'"], ['o.a', '2']]);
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
    // `null` is of the handed `undefined`'s own family and goes where it went.
    expect(s!.unhanded).toEqual([{ class: "''", tier: 2, line: 3, guard: 's as a condition', conflated: 'undefined' }]);
  });

  it.each([['undefined', 'null'], ['null', 'undefined']])('names nothing at a `??` a case handed %s, though none handed %s', (given, other) => {
    const [s] = valuesOf(['s'], [{ name: 's', subject: 'value', test: 'nullish', line: 3 }], [{ case: 'a', notes: ["handed s='a'", `handed s=${given}`] }]);
    expect(s!.unhanded.map((one) => one.class)).not.toContain(other);
    expect(s!.unhanded).toEqual([]);
  });

  it.each(['false', '0', "''"])('names both nullish ones a condition reads as a handed %s', (given) => {
    const [s] = valuesOf(['s'], [NOT_S], [{ case: 'a', notes: ["handed s='a'", `handed s=${given}`] }]);
    expect(s!.unhanded.filter((one) => one.class === 'undefined' || one.class === 'null')).toEqual(['undefined', 'null'].map((kind) =>
      ({ class: kind, tier: 2, line: 3, guard: 's as a condition', conflated: given })));
  });

  it.each([
    ['undefined', 'null', 'false'], ['undefined', 'null', '0'], ['undefined', 'null', "''"], ['null', 'undefined', 'false'],
  ])('names nothing for the other nullish one where a case handed %s, though none handed %s and one handed %s goes there too', (given, other, falsy) => {
    const [s] = valuesOf(['s'], [NOT_S], [{ case: 'a', notes: ["handed s='a'", `handed s=${given}`, `handed s=${falsy}`] }]);
    expect(s!.unhanded.map((one) => one.class)).not.toContain(other);
  });

  it('names null as a handed undefined where another guard tells the two apart', () => {
    const DEFINED: ParameterGuard = { name: 's', subject: 'value', test: 'compare', operator: '!==', literal: 'undefined', line: 2 };
    const [s] = valuesOf(['s'], [DEFINED, { name: 's', subject: 'value', test: 'nullish', line: 3 }], [{ case: 'a', notes: ["handed s='a'", 'handed s=undefined'] }]);
    expect(s!.unhanded).toEqual([{ class: 'null', tier: 2, line: 3, guard: 's ?? …', conflated: 'undefined' }]);
  });

  it('names null as a held undefined where a guard of the same local at another site tells the two apart, and not for a guard of another local', () => {
    const at = (line: number, binding: string, guard: Partial<ParameterGuard>): ParameterGuard =>
      ({ name: 'x', subject: 'value', test: 'nullish', line, site: `x@${line}:3`, local: true, binding, ...guard });
    const missing = (first: string): string[] => valuesOf([], [
      at(3, first, { test: 'compare', operator: '!==', literal: 'undefined' }), at(4, 'x@2:7', {}),
    ], [{ case: 'a', notes: ["returned x@3:3='a'", 'returned x@3:3=undefined', "returned x@4:3='a'", 'returned x@4:3=undefined'] }])
      .find((one) => one.site === 'x@4:3')!.unhanded.map((one) => one.class);
    expect(missing('x@2:7')).toEqual(['null']);
    expect(missing('x@1:7')).toEqual([]);
  });

  it('names null as a handed undefined where a bound that varies may tell the two apart', () => {
    const [s] = valuesOf(['s'], [{ name: 's', subject: 'value', test: 'bound', operator: '>', literal: null, spelled: 's > limit', line: 2 }, NOT_S], [{ case: 'a', notes: ['handed s=5', 'handed s=undefined'] }]);
    expect(s!.unhanded).toContainEqual({ class: 'null', tier: 2, line: 3, guard: 's as a condition', conflated: 'undefined' });
  });

  it('names null where a guard asks for undefined alone, though a case handed undefined', () => {
    const [s] = valuesOf(['s'], [{ name: 's', subject: 'value', test: 'compare', operator: '===', literal: 'undefined', line: 3 }], [{ case: 'a', notes: ['handed s=undefined'] }]);
    expect(s!.unhanded).toContainEqual({ class: 'null', tier: 1, line: 3, guard: 's === undefined' });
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

  // remeda `zip`'s lazy path at 6d956a96: `done: index >= second.length - 1`, its bound the arrow's own `index`.
  const BOUNDED: ParameterGuard = { name: 'xs', subject: 'length', test: 'bound', operator: '<=', literal: null, spelled: 'xs.length - 1 <= index', line: 85 };

  it.each([
    ['an array', ['handed xs=ref1 Array(3)', 'handed xs=ref2 Array(2)'], 'Array(0)'],
    ['a string', ["handed xs='ab'"], "''"],
  ])('names the empty length of %s where a guard orders its length against a bound that varies', (_, notes, empty) => {
    const [xs] = valuesOf(['xs'], [BOUNDED], notes.map((note, at) => ({ case: `c${at}`, notes: [note] })));
    expect(xs!.unhanded).toEqual([{ class: empty, tier: 1, line: 85, guard: 'xs.length - 1 <= index', empty: true }]);
  });

  it.each([
    ['an empty one was handed', [BOUNDED], ['handed xs=ref1 Array(0)', 'handed xs=ref2 Array(2)'], []],
    ['no array or string was handed', [BOUNDED], ['handed xs=ref1 Object'], []],
    // The literal guard names it first, and once.
    ['a literal bound names it first', [{ ...BOUNDED, test: 'compare', literal: '0', spelled: null, operator: '===', line: 2 } as ParameterGuard, BOUNDED], ['handed xs=ref1 Array(2)'],
      [{ class: 'Array(0)', tier: 1, line: 2, guard: 'xs.length === 0' }]],
    // The literal guard's row keeps its line, though the bound reads the length first.
    ['a literal bound names it below the bound', [{ ...BOUNDED, line: 2 }, { ...BOUNDED, test: 'compare', literal: '0', spelled: null, operator: '===', line: 5 } as ParameterGuard], ['handed xs=ref1 Array(2)'],
      [{ class: 'Array(0)', tier: 1, line: 5, guard: 'xs.length === 0' }]],
  ])('names no other empty length where %s', (_, guards, notes, unhanded) => {
    const [xs] = valuesOf(['xs'], guards, notes.map((note, at) => ({ case: `c${at}`, notes: [note] })));
    expect(xs!.unhanded.filter((one) => one.class === 'Array(0)' || one.class === "''" || one.empty === true)).toEqual(unhanded);
  });

  it('names no class at a numeric compare beside a bound that varies, as before', () => {
    const NUMBER: ParameterGuard = { name: 'n', subject: 'value', test: 'compare', operator: '>', literal: '0', line: 2 };
    const [n] = valuesOf(['n', 'xs'], [NUMBER, BOUNDED], [{ case: 'a', notes: ['handed n=5, xs=ref1 Array(2)'] }]);
    expect(n!.unhanded.map((one) => one.class)).toEqual(['0', 'neg', 'NaN', 'undefined', 'null']);
  });

  it('names a compared literal of a class already offered by the value it compares with', () => {
    const FIVE: ParameterGuard = { name: 'n', subject: 'value', test: 'compare', operator: '===', literal: '5', line: 2 };
    const [n] = valuesOf(['n'], [FIVE], [{ case: 'a', notes: ['handed n=-1'] }]);
    expect(n!.unhanded).toContainEqual({ class: '5', tier: 1, line: 2, guard: 'n === 5' });
  });

  it('reads a handed class as a function to a typeof guard', () => {
    const FUNCTION: ParameterGuard = { name: 'f', subject: 'typeof', test: 'compare', operator: '===', literal: '"function"', line: 2 };
    const [f] = valuesOf(['f'], [FUNCTION], [{ case: 'a', notes: ['handed f=ref1 class Pay'] }]);
    expect(f!.unhanded.map((one) => one.class)).toEqual(['undefined', 'null']);
  });

  it('reads a huge array without building it', () => {
    const EMPTY: ParameterGuard = { name: 'xs', subject: 'length', test: 'compare', operator: '===', literal: '0', line: 2 };
    const [xs] = valuesOf(['xs'], [EMPTY], [{ case: 'a', notes: ['handed xs=ref1 Array(4294967295)'] }]);
    expect(xs!.unhanded.map((one) => one.class)).toContain('Array(0)');
  });

  it('reads a symbol a relational guard throws on as sent where it throws', () => {
    const ABOVE: ParameterGuard = { name: 'x', subject: 'value', test: 'compare', operator: '>', literal: '0', line: 2 };
    const SYMBOL: ParameterGuard = { name: 'x', subject: 'typeof', test: 'compare', operator: '===', literal: '"symbol"', line: 3 };
    const [x] = valuesOf(['x'], [ABOVE, SYMBOL], [{ case: 'a', notes: ['handed x=5'] }]);
    expect(x!.unhanded).toContainEqual({ class: 'symbol', tier: 1, line: 2, guard: 'x > 0' });
  });

  it.each([
    ['!==', ['0']], ['==', ['0']], ['!=', ['0']], ['<', ['neg', 'NaN']], ['<=', ['0', 'neg', 'NaN', 'null']], ['>=', ['neg', 'NaN', 'undefined']],
  ])('puts each class to the guard\'s own %s', (operator, classes) => {
    const GUARD: ParameterGuard = { name: 'n', subject: 'value', test: 'compare', operator, literal: '0', line: 2 };
    const [n] = valuesOf(['n'], [GUARD], [{ case: 'a', notes: ['handed n=5'] }]);
    expect(n!.unhanded.map((one) => one.class)).toEqual(classes);
  });

  it('names NaN at an ordering compare of a number, though it goes where a handed number went', () => {
    // remeda `drop`'s lazy path at f82742ba: `if (n <= 0)`, handed only numbers on both sides of 0.
    const AT_MOST_ZERO: ParameterGuard = { name: 'n', subject: 'value', test: 'compare', operator: '<=', literal: '0', line: 150 };
    const [n] = valuesOf(['n'], [AT_MOST_ZERO], [
      ...[1, 2, 3, 4].map((count) => ({ case: `num ${count}`, notes: [`handed n=${count}`] })),
      { case: 'neg', notes: ['handed n=-1'] },
    ]);
    expect(n!.unhanded).toEqual([{ class: 'NaN', tier: 1, line: 150, guard: 'n <= 0', unordered: true }]);
  });

  it('names NaN at a later guard that sends it where no handed number went, before an earlier one it is only unordered at', () => {
    const AT_MOST_ZERO: ParameterGuard = { name: 'n', subject: 'value', test: 'compare', operator: '<=', literal: '0', line: 2 };
    const AT_LEAST_ZERO: ParameterGuard = { name: 'n', subject: 'value', test: 'compare', operator: '>=', literal: '0', line: 3 };
    const [n] = valuesOf(['n'], [AT_MOST_ZERO, AT_LEAST_ZERO], [{ case: 'a', notes: ['handed n=5'] }]);
    expect(n!.unhanded.find((one) => one.class === 'NaN')).toEqual({ class: 'NaN', tier: 1, line: 3, guard: 'n >= 0' });
  });

  it.each([
    ['a length', { subject: 'length', literal: '0' }],
    ['a string', { subject: 'value', literal: '"m"' }],
  ])('names no NaN at an ordering compare of %s, though numbers were handed', (_, guard) => {
    const GUARD = { name: 'n', test: 'compare', operator: '<=', line: 2, ...guard } as ParameterGuard;
    const [n] = valuesOf(['n'], [GUARD], [{ case: 'a', notes: ['handed n=5'] }]);
    expect(n!.unhanded.map((one) => one.class)).not.toContain('NaN');
  });

  it('names the nullish two where a `??` sends them and no handed value went', () => {
    const DEFAULTED: ParameterGuard = { name: 'x', subject: 'value', test: 'nullish', line: 2 };
    const [x] = valuesOf(['x'], [DEFAULTED], [{ case: 'a', notes: ['handed x=5'] }]);
    expect(x!.unhanded).toEqual(['undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 2, guard: 'x ?? …' })));
  });

  it('reads a handed bigint by its value', () => {
    const SET: ParameterGuard = { name: 'b', subject: 'value', test: 'truthy', line: 2 };
    const [b] = valuesOf(['b'], [SET], [{ case: 'a', notes: ['handed b=5n'] }]);
    expect(b!.unhanded.map((one) => one.class)).toEqual(['0n', 'undefined', 'null']);
  });

  it('reads a string shorter than the tap clips at as whole, though it ends in an ellipsis', () => {
    const [s] = valuesOf(['s'], [NOT_S], [{ case: 'a', notes: ["handed s='…'"] }]);
    expect(s!.unhanded).toContainEqual({ class: "''", tier: 1, line: 3, guard: 's as a condition' });
  });

  it('reads an object the note shows only by its kind as loosely equal to neither nullish one', () => {
    const NULL: ParameterGuard = { name: 'd', subject: 'value', test: 'compare', operator: '==', literal: 'null', line: 2 };
    const [d] = valuesOf(['d'], [NULL], [{ case: 'a', notes: ['handed d=ref1 Object'] }]);
    expect(d!.unhanded).toEqual(['undefined', 'null'].map((kind) => ({ class: kind, tier: 1, line: 2, guard: 'd == null' })));
  });

  it('names a number past a relational literal where neither a sample nor the literal crosses it', () => {
    const ABOVE_FIVE: ParameterGuard = { name: 'n', subject: 'value', test: 'compare', operator: '>', literal: '5', line: 2 };
    const [n] = valuesOf(['n'], [ABOVE_FIVE], [{ case: 'a', notes: ['handed n=0'] }]);
    expect(n!.unhanded).toEqual([
      { class: 'NaN', tier: 1, line: 2, guard: 'n > 5', unordered: true },
      { class: '6', tier: 1, line: 2, guard: 'n > 5' },
    ]);
  });

  it('names the length past a limit no handed string crossed, at the length guard\'s line', () => {
    const IS_ABC: ParameterGuard = { name: 's', subject: 'value', test: 'compare', operator: '===', literal: '"abc"', line: 2 };
    const LIMIT: ParameterGuard = { name: 's', subject: 'length', test: 'compare', operator: '>', literal: '100', line: 4 };
    const [s] = valuesOf(['s'], [IS_ABC, LIMIT], [{ case: 'a', notes: ["handed s='abc'"] }]);
    // Any other string goes where `'abc'` did not at line 2, so only the length guard says which length matters.
    expect(s!.unhanded.filter((one) => one.class.startsWith('length'))).toEqual([{ class: 'length 101', tier: 1, line: 4, guard: 's.length > 100' }]);
  });

  it.each([
    ['===', '3', [1, 5], ['length 3']],
    ['>', '4', [1, 2], ['length 5']],
    ['<', '3', [5], ['Array(0)', 'Array(1)', 'length 2']],
    // Each of these lengths has a class of its own, which is named instead.
    ['===', '1', [2], ['Array(1)']],
    ['>', '1', [1], ['Array(n)']],
    ['>=', '2', [1], ['Array(n)']],
    // `Array(n)` is two items or more, so it does not say which of its lengths the guard asks for.
    ['===', '2', [1], ['Array(n)', 'length 2']],
    ['!==', '2', [1], ['Array(n)', 'length 2']],
    // Both ways taken already, and a length no array has.
    ['>', '4', [1, 7], []],
    ['>=', '0', [1], []],
    ['===', '-1', [1], []],
    ['===', '4294967296', [1], []],
  ])('names the array a guard on length %s %s sends where arrays of %j did not go as %j', (operator, literal, lengths, classes) => {
    const GUARD = { name: 'xs', subject: 'length', test: 'compare', operator, literal, line: 2 } as ParameterGuard;
    const [xs] = valuesOf(['xs'], [GUARD], lengths.map((length) => ({ case: `of ${length}`, notes: [`handed xs=ref1 Array(${length})`] })));
    expect(xs!.unhanded.map((one) => one.class).filter((kind) => kind !== 'undefined' && kind !== 'null')).toEqual(classes);
  });

  it.each([
    ['1', ["'abc'"], ['length 1']],
    ['1', ["''"], ['length 1']],
    ['3', ["'ab'", 'ref1 Array(2)'], ['length 3']],
    // Longer than any string, and nothing handed that has a length the note shows.
    ['536870912', ["'ab'"], []],
    ['3', ['ref1 Object'], []],
  ])('names the length %s a guard asks for where cases handed %j as %j', (literal, shown, classes) => {
    const GUARD: ParameterGuard = { name: 's', subject: 'length', test: 'compare', operator: '===', literal, line: 2 };
    const [s] = valuesOf(['s'], [GUARD], shown.map((value) => ({ case: value, notes: [`handed s=${value}`] })));
    expect(s!.unhanded.map((one) => one.class).filter((kind) => kind.startsWith('length'))).toEqual(classes);
  });

  it('names each length at the limit that asks for it, where a string is put to two', () => {
    const guards: ParameterGuard[] = [
      { name: 's', subject: 'length', test: 'compare', operator: '<', literal: '2', line: 2 },
      { name: 's', subject: 'length', test: 'compare', operator: '>', literal: '100', line: 3 },
    ];
    const [s] = valuesOf(['s'], guards, [{ case: 'a', notes: ["handed s='a'"] }]);
    expect(s!.unhanded.filter((one) => one.class.startsWith('length'))).toEqual([
      { class: 'length 2', tier: 1, line: 2, guard: 's.length < 2' },
      { class: 'length 101', tier: 1, line: 3, guard: 's.length > 100' },
    ]);
  });

  it.each([[2, 3], [3, 2]])('names a length beside a compared string of that length, with the length guard at line %i and the string\'s at line %i', (length, value) => {
    const guards: ParameterGuard[] = [
      { name: 's', subject: 'length', test: 'compare', operator: '>', literal: '3', line: length },
      { name: 's', subject: 'value', test: 'compare', operator: '===', literal: '"json"', line: value },
    ];
    const [s] = valuesOf(['s'], guards, [{ case: 'a', notes: ["handed s='x'"] }]);
    expect(s!.unhanded).toContainEqual({ class: 'length 4', tier: 1, line: length, guard: 's.length > 3' });
    expect(s!.unhanded.map((one) => one.class)).toContain("'json'");
  });

  it('tells nothing apart by a guard whose outcome on a handed value the note does not show', () => {
    const LOOSE: ParameterGuard = { name: 'd', subject: 'value', test: 'compare', operator: '==', literal: '"a"', line: 2 };
    const LONG: ParameterGuard = { name: 's', subject: 'length', test: 'compare', operator: '>', literal: '3', line: 3 };
    const [d, s] = valuesOf(['d', 's'], [LOOSE, LONG], [{ case: 'a', notes: [`handed d=ref1 Object, s='${'a'.repeat(39)}…'`] }]);
    // An object's contents and a clipped string's length are not in the note, so neither guard is read: only the nullish ones stay.
    expect(d!.unhanded.filter((one) => one.line === 2).map((one) => one.class)).toEqual([]);
    expect(s!.unhanded.filter((one) => one.line === 3).map((one) => one.class)).toEqual([]);
  });

  it('reads a string cut short by its start where the start settles the comparison', () => {
    const IS = (literal: string): ParameterGuard => ({ name: 's', subject: 'value', test: 'compare', operator: '===', literal, line: 2 });
    const named = (literal: string, shown: string): string[] => valuesOf(['s'], [IS(literal)], [{ case: 'a', notes: [`handed s=${shown}`] }])[0]!.unhanded.map((one) => one.class);
    expect(named('"json"', `'${'a'.repeat(39)}…'`)).toEqual(["'json'"]);
    expect(named('"json"', "'a\\nb'")).toEqual(["'json'"]);
    // What follows the start may spell the literal, so the guard tells nothing apart.
    expect(named(`"${'a'.repeat(50)}"`, `'${'a'.repeat(39)}…'`)).toEqual([]);
  });

  it('reads no order from the start of a string cut short, which settles only whether it equals another', () => {
    const BEFORE_B: ParameterGuard = { name: 's', subject: 'value', test: 'compare', operator: '<', literal: '"b"', line: 2 };
    expect(outcome(BEFORE_B, { class: 'string', value: 'a'.repeat(39), partly: 'clipped' })).toBe('unknown');
    expect(outcome({ ...BEFORE_B, operator: '!==' }, { class: 'string', value: 'a'.repeat(39), partly: 'clipped' })).toBe('true');
  });

  it('lists a local a call returned into after the parameters, and reads no class from a returned note cut at the tap\'s length', () => {
    const EMPTY: ParameterGuard = { name: 'parts', subject: 'length', test: 'compare', operator: '===', literal: '0', line: 3, returned: 'split(value)', site: 'parts@3:7', local: true };
    // A note of a site no guard names, or in a spelling before sites had their column, is not read.
    const notes = ["handed value='a b'", 'returned parts@3:7=ref1 Array(2)', "returned parts@3:7='abc…", 'returned parts@3:9=null', 'returned parts@3=null', 'returned parts=null'];
    const [value, parts, more] = valuesOf(['value'], [EMPTY], [{ case: 'a', notes }]);
    expect(value!.name).toBe('value');
    expect(parts).toMatchObject({ name: 'parts', site: 'parts@3:7', local: true, returned: 'split(value)', handed: [{ class: 'Array(n)', cases: 1 }] });
    expect(more).toBeUndefined();
  });
});
