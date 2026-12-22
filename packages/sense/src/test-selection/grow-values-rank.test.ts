import { describe, expect, it } from 'vitest';
import { ranked } from './grow-values-rank.js';
import type { ParameterValues, UnhandedClass } from './grow-values.js';

const row = (kind: string, tier: 1 | 2, line: number): UnhandedClass => ({ class: kind, tier, line, guard: `g${line}` });
const handed = (...classes: string[]) => classes.map((kind) => ({ class: kind, cases: 1 }));
const order = (values: readonly ParameterValues[]) => values.map((one) => `${one.site ?? one.name}: ${one.unhanded.map((x) => x.class).join(' ')}`);

describe('the order of a function\'s values', () => {
  it('ranks a value seen in more kinds first, counting each family once', () => {
    expect(order(ranked([
      { name: 'a', handed: handed('0', 'num', 'neg'), unhanded: [row('NaN', 1, 2)] },
      { name: 'b', handed: handed('str', 'undefined'), unhanded: [row('null', 2, 9)] },
    ]))).toEqual(['b: null', 'a: NaN']);
  });

  it('counts `0n` and a bigint as one kind', () => {
    expect(order(ranked([
      { name: 'a', handed: handed('0n', 'bigint'), unhanded: [row('null', 1, 2)] },
      { name: 'b', handed: handed('str', 'true'), unhanded: [row('null', 1, 3)] },
    ]))).toEqual(['b: null', 'a: null']);
  });

  it('counts a local\'s guard sites together, and each call by its own site', () => {
    expect(order(ranked([
      { name: 'p', handed: handed('true', 'Object'), unhanded: [row('null', 1, 2)] },
      { name: 'x', site: 'x@3:1', local: true, binding: 'x@2:7', handed: handed('true'), unhanded: [row('undefined', 1, 3)] },
      { name: 'x', site: 'x@5:1', local: true, binding: 'x@2:7', handed: handed('Map', 'null'), unhanded: [row('undefined', 2, 5)] },
      { name: 'f()', site: 'f@4:1', handed: handed('Map'), unhanded: [row('null', 1, 4)] },
      { name: 'f()', site: 'f@6:1', handed: handed('Map', "''"), unhanded: [row('null', 1, 6)] },
    ]))).toEqual(['x@3:1: undefined', 'p: null', 'f@6:1: null', 'x@5:1: ', 'f@4:1: null']);
  });

  it('counts two locals that share a name apart', () => {
    expect(order(ranked([
      { name: 'p', handed: handed('str', 'true'), unhanded: [row('null', 1, 2)] },
      { name: 'b', site: 'b@6:24', local: true, binding: 'b@6:11', handed: handed('true'), unhanded: [row('null', 1, 6)] },
      { name: 'b', site: 'b@7:24', local: true, binding: 'b@7:11', handed: handed('Map', 'null'), unhanded: [row('undefined', 1, 7)] },
    ]))).toEqual(['p: null', 'b@7:24: undefined', 'b@6:24: null']);
  });

  it('counts a local of no binding alone, whatever its name', () => {
    expect(order(ranked([
      { name: 'p', handed: handed('str', 'true'), unhanded: [row('null', 1, 2)] },
      { name: 'x', site: 'x@3:1', local: true, handed: handed('true'), unhanded: [row('null', 1, 3)] },
      { name: 'x', site: 'x@5:1', local: true, handed: handed('Map', 'null'), unhanded: [row('undefined', 1, 5)] },
    ]))).toEqual(['p: null', 'x@5:1: undefined', 'x@3:1: null']);
  });

  const local = (site: string, binding: string, held: string[], ...unhanded: ReturnType<typeof row>[]): ParameterValues =>
    ({ name: 'x', site, local: true, binding, handed: handed(...held), unhanded });

  it('names a class once for a local two guards read, where its first tier and line put it', () => {
    expect(order(ranked([
      local('x@3:1', 'x@2:7', ['Object'], row('undefined', 1, 3), row('null', 2, 3)),
      local('x@5:1', 'x@2:7', ['Object'], row('undefined', 1, 5), row('null', 1, 5)),
    ]))).toEqual(['x@3:1: undefined', 'x@5:1: null']);
  });

  it('keeps an entry left with no class, for what it held', () => {
    expect(order(ranked([
      local('x@3:1', 'x@2:7', ['Object'], row('null', 1, 3)),
      local('x@5:1', 'x@2:7', ['Object', 'Map'], row('null', 1, 5)),
    ]))).toEqual(['x@3:1: null', 'x@5:1: ']);
  });

  it('names a class at the later guard alone, where the local held it at the first', () => {
    expect(order(ranked([
      local('x@3:1', 'x@2:7', ['Object', 'null']),
      local('x@5:1', 'x@2:7', ['Object'], row('null', 1, 5)),
    ]))).toEqual(['x@3:1: ', 'x@5:1: null']);
  });

  it('names a class for each of two locals that share a name, and each of two calls', () => {
    expect(order(ranked([
      local('x@3:1', 'x@2:7', ['Object'], row('null', 1, 3)),
      local('x@5:1', 'x@4:7', ['Object'], row('null', 1, 5)),
      { name: 'f()', site: 'f@6:1', handed: handed('Object'), unhanded: [row('null', 1, 6)] },
      { name: 'f()', site: 'f@7:1', handed: handed('Object'), unhanded: [row('null', 1, 7)] },
    ]))).toEqual(['x@3:1: null', 'x@5:1: null', 'f@6:1: null', 'f@7:1: null']);
  });

  it('names two compared values of one class both', () => {
    const compared = (line: number, value: number) => ({ ...row('num', 1, line), arbitrary: `fc.constant(${value})` });
    expect(order(ranked([
      local('x@3:1', 'x@2:7', ['str'], compared(3, 7)),
      local('x@5:1', 'x@2:7', ['str'], compared(5, 8)),
    ]))).toEqual(['x@3:1: num', 'x@5:1: num']);
  });

  it.each([
    ['0', 'fc.constant(0)', 'fc.constantFrom(0, -0)'], ["''", 'fc.constant("")', "fc.constant('')"],
  ])('names %s once for a local one guard compares with it and another reads as a condition', (kind, literal, whole) => {
    expect(order(ranked([
      local('x@3:1', 'x@2:7', ['str'], { ...row(kind, 1, 3), arbitrary: literal }),
      local('x@5:1', 'x@2:7', ['str'], { ...row(kind, 1, 5), arbitrary: whole }),
    ]))).toEqual([`x@3:1: ${kind}`, 'x@5:1: ']);
  });

  it('names a compared value once, where one site held another value of its class and one held none', () => {
    expect(order(ranked([
      local('x@3:1', 'x@2:7', ['num'], { ...row('7', 1, 3), arbitrary: 'fc.constant(7)' }),
      local('x@5:1', 'x@2:7', ['str'], { ...row('num', 1, 5), arbitrary: 'fc.constant(7)' }),
    ]))).toEqual(['x@3:1: 7', 'x@5:1: ']);
  });

  it('keeps an entry of no class before the entry it came before, and parts an entry where another\'s class ranks between two of its own', () => {
    expect(order(ranked([
      { name: 'o', handed: handed('Object'), unhanded: [] },
      { name: 'a', handed: handed('num'), unhanded: [row('neg', 1, 8), row('0', 1, 2)] },
      { name: 'n', handed: handed('str'), unhanded: [] },
      { name: 'b', handed: handed('str'), unhanded: [row("''", 1, 4)] },
      { name: 'd', handed: handed('str'), unhanded: [] },
    ]))).toEqual(['o: ', 'a: 0', 'n: ', 'b: \'\'', 'a: neg', 'd: ']);
    // An entry ranked first brings only the entries of no class just before it.
    expect(order(ranked([
      { name: 'o', handed: handed('Object'), unhanded: [] },
      { name: 'a', handed: handed('num'), unhanded: [row('0', 1, 9)] },
      { name: 'n', handed: handed('str'), unhanded: [] },
      { name: 'b', handed: handed('str'), unhanded: [row("''", 1, 4)] },
    ]))).toEqual(['n: ', 'b: \'\'', 'o: ', 'a: 0']);
  });
});
