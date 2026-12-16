import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import storyHanded from '../instrument/story-handed.cjs';
import { arbitraryOf } from './grow-arbitraries.js';
import { classOf } from './grow-values-classes.js';
import { valuesOf, type ParameterGuard } from './grow-values.js';

/** The arbitrary's source text, run against fast-check as an agent's test would. */
function generator(source: string): fc.Arbitrary<unknown> {
  return new Function('fc', `return ${source}`)(fc) as fc.Arbitrary<unknown>;
}

/** The class a value reads as once the tap has spelled it in a `handed` note. */
function readAs(value: unknown): string {
  const [said] = storyHanded.createHanded().said(['x'], [value]);
  return classOf(said!.slice('x='.length));
}

const CLASSES = [
  '0', 'neg', 'num', 'NaN', "''", 'str', 'Array(0)', 'Array(1)', 'Array(n)', 'false', 'true', '0n', 'bigint',
  'undefined', 'null', 'function', 'symbol', 'Object', 'Date', 'Map', 'Set',
];

describe('arbitraryOf', () => {
  it.each(CLASSES)('generates %s and no other class', (kind) => {
    const source = arbitraryOf({ class: kind, value: undefined });
    expect(source).toBeTypeOf('string');
    fc.assert(fc.property(generator(source!), (value) => readAs(value) === kind), { numRuns: 200, seed: 1 });
  });

  it('gives a compared literal as itself', () => {
    expect(arbitraryOf({ class: "'auto'", value: 'auto', compared: true })).toBe('fc.constant("auto")');
    expect(arbitraryOf({ class: '101', value: 101, compared: true })).toBe('fc.constant(101)');
  });

  it('gives a length as a string or an array of exactly that length, as its cases were handed', () => {
    fc.assert(fc.property(generator(arbitraryOf({ class: 'length 3', value: 'aaa', partly: 'length' })!), (value) => typeof value === 'string' && value.length === 3), { seed: 1 });
    fc.assert(fc.property(generator(arbitraryOf({ class: 'length 3', value: Array.from({ length: 3 }), partly: 'length' })!), (value) => Array.isArray(value) && value.length === 3), { seed: 1 });
  });

  it('generates strings past ASCII, and a length in the code units `.length` counts', () => {
    const past = (source: string) => fc.sample(generator(source), { numRuns: 500, seed: 1 }).some((value) => [...(value as string)].some((unit) => unit.charCodeAt(0) > 0x7f));
    expect(past(arbitraryOf({ class: 'str', value: undefined })!)).toBe(true);
    const length = arbitraryOf({ class: 'length 3', value: 'aaa', partly: 'length' })!;
    expect(past(length)).toBe(true);
    fc.assert(fc.property(generator(length), (value) => (value as string).length === 3), { numRuns: 500, seed: 1 });
  });

  it('generates every string, one holding a lone surrogate among them', () => {
    const lone = (source: string) => fc.sample(generator(source), { numRuns: 500, seed: 1 }).some((value) => !(value as string).isWellFormed());
    expect(lone(arbitraryOf({ class: 'str', value: undefined })!)).toBe(true);
    expect(lone(arbitraryOf({ class: 'length 3', value: 'aaa', partly: 'length' })!)).toBe(true);
  });

  it('gives no arbitrary for a kind fast-check has no exact one of', () => {
    expect(arbitraryOf({ class: 'Request', value: {} })).toBeUndefined();
    expect(arbitraryOf({ class: 'class', value: Function.prototype })).toBeUndefined();
  });
});

describe('a parameter\'s values with their arbitraries', () => {
  it('gives each class handed and each none handed its arbitrary', () => {
    const [n] = valuesOf(['n'], [{ name: 'n', subject: 'value', test: 'compare', operator: '>', literal: '0', line: 2 }], [{ case: 'a', notes: ['handed n=5'] }]);
    const given = n!;
    expect(given.handed).toEqual([{ class: 'num', cases: 1, arbitrary: 'fc.double({ min: Number.MIN_VALUE, noNaN: true })' }]);
    expect(given.unhanded.slice(0, 2)).toMatchObject([
      { class: '0', arbitrary: 'fc.constant(0)' },
      { class: 'neg', arbitrary: 'fc.double({ max: -Number.MIN_VALUE, noNaN: true })' },
    ]);
  });

  it('gives a length none handed as a string where only strings were handed, and a compared value as itself', () => {
    const guards: ParameterGuard[] = [
      { name: 's', subject: 'length', test: 'compare', operator: '>', literal: '100', line: 3 },
      { name: 's', subject: 'value', test: 'compare', operator: '===', literal: '"auto"', line: 4 },
    ];
    const [s] = valuesOf(['s'], guards, [{ case: 'a', notes: ["handed s='ab'"] }]);
    expect(s!.unhanded).toEqual(expect.arrayContaining([
      expect.objectContaining({ class: 'length 101', arbitrary: 'fc.string({ unit: fc.integer({ min: 0, max: 0xffff }).map((code) => String.fromCharCode(code)), minLength: 101, maxLength: 101 })' }),
      expect.objectContaining({ class: "'auto'", arbitrary: 'fc.constant("auto")' }),
    ]));
  });

  it('leaves a kind with no exact arbitrary without one', () => {
    const [r] = valuesOf(['r'], [{ name: 'r', subject: 'value', test: 'nullish', line: 2 }], [{ case: 'a', notes: ['handed r=ref1 Request'] }]);
    expect(r!.handed).toEqual([{ class: 'Request', cases: 1 }]);
  });

  it('gives a compared value its own constant where no case handed its class, so it goes the guard\'s way', () => {
    const [n] = valuesOf(['n'], [{ name: 'n', subject: 'value', test: 'compare', operator: '===', literal: '7', line: 2 }], [{ case: 'a', notes: ["handed n='a'"] }]);
    expect(n!.unhanded).toContainEqual(expect.objectContaining({ class: 'num', guard: 'n === 7', arbitrary: 'fc.constant(7)' }));
  });

  it('gives a compared value its own constant where a family sample already holds that value', () => {
    const [n] = valuesOf(['n'], [{ name: 'n', subject: 'value', test: 'compare', operator: '===', literal: '1', line: 2 }], [{ case: 'a', notes: ['handed n=0'] }]);
    expect(n!.unhanded).toContainEqual(expect.objectContaining({ class: 'num', guard: 'n === 1', arbitrary: 'fc.constant(1)' }));
  });

  it('gives a compared number as a number where the cases handed bigints too', () => {
    const notes = [{ case: 'a', notes: ['handed n=5'] }, { case: 'b', notes: ['handed n=3n'] }];
    const [n] = valuesOf(['n'], [{ name: 'n', subject: 'value', test: 'compare', operator: '===', literal: '7', line: 2 }], notes);
    expect(n!.unhanded).toContainEqual(expect.objectContaining({ class: '7', arbitrary: 'fc.constant(7)' }));
  });
});
