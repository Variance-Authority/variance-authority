import { describe, expect, it } from 'vitest';
import { ranked } from './grow-values-rank.js';
import type { ParameterValues } from './grow-values.js';

const row = (kind: string, tier: 1 | 2, line: number) => ({ class: kind, tier, line, guard: `g${line}` });
const handed = (...classes: string[]) => classes.map((kind) => ({ class: kind, cases: 1 }));
const order = (values: readonly ParameterValues[]) => values.map((one) => `${one.site ?? one.name}: ${one.unhanded.map((x) => x.class).join(' ')}`);

describe('the order of a function\'s values', () => {
  it('ranks a value seen in more kinds first, counting each family once', () => {
    expect(order(ranked([
      { name: 'a', handed: handed('0', 'num', 'neg'), unhanded: [row('NaN', 1, 2)] },
      { name: 'b', handed: handed('str', 'undefined'), unhanded: [row('null', 2, 9)] },
    ]))).toEqual(['b: null', 'a: NaN']);
  });

  it('counts a local\'s guard sites together, and each call by its own site', () => {
    expect(order(ranked([
      { name: 'p', handed: handed('true', 'Object'), unhanded: [row('null', 1, 2)] },
      { name: 'x', site: 'x@3:1', local: true, handed: handed('true'), unhanded: [row('undefined', 1, 3)] },
      { name: 'x', site: 'x@5:1', local: true, handed: handed('Map', 'null'), unhanded: [row('undefined', 2, 5)] },
      { name: 'f()', site: 'f@4:1', handed: handed('Map'), unhanded: [row('null', 1, 4)] },
      { name: 'f()', site: 'f@6:1', handed: handed('Map', "''"), unhanded: [row('null', 1, 6)] },
    ]))).toEqual(['x@3:1: undefined', 'x@5:1: undefined', 'p: null', 'f@6:1: null', 'f@4:1: null']);
  });

  it('lists an entry of no class first, then parts an entry where another\'s class ranks between two of its own', () => {
    expect(order(ranked([
      { name: 'a', handed: handed('num'), unhanded: [row('neg', 1, 8), row('0', 1, 2)] },
      { name: 'b', handed: handed('str'), unhanded: [row("''", 1, 4)] },
      { name: 'c', handed: handed('str'), unhanded: [] },
    ]))).toEqual(['c: ', 'a: 0', 'b: \'\'', 'a: neg']);
  });
});
