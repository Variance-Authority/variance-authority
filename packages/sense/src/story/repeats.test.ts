import { describe, expect, it } from 'vitest';
import type { Region } from './story-regions.js';

/** The reader as it ships: built, as `read.test.ts` takes it. */
const { repeatedRounds } = (await import('../../dist/story/repeats.js')) as typeof import('./repeats.js');
const { EVALUATING } = (await import('../../dist/story/format.cjs')).default as typeof import('./format.cjs');

/** `cart.ts`, by ordinal: a function with a loop that calls `price`, and one that hands a callback to `map`. */
const CART: Region[] = [
  { kind: 'module', name: '', path: 'module', startLine: 1, endLine: 60 },
  { kind: 'function', name: 'total', path: 'entry', owner: 0, startLine: 10, endLine: 20 },
  { kind: 'loop', name: 'total', path: 'for#0/body', owner: 1, startLine: 12, endLine: 15 },
  { kind: 'branch', name: 'total', path: 'for#0/body/if#0/then', owner: 2, startLine: 13, endLine: 13 },
  { kind: 'branch', name: 'total', path: 'for#0/after', owner: 1, startLine: 17, endLine: 19 },
  { kind: 'function', name: 'price', path: 'entry', owner: 0, startLine: 30, endLine: 34 },
  { kind: 'function', name: 'round', path: 'entry', owner: 0, startLine: 36, endLine: 38 },
  { kind: 'function', name: 'labels', path: 'entry', owner: 0, startLine: 40, endLine: 44 },
  { kind: 'function', name: 'labels/map.arg0', path: 'entry', owner: 7, startLine: 41, endLine: 43 },
];
const [, TOTAL, BODY, THEN, AFTER, PRICE, ROUND, LABELS, LABEL] = CART.keys();

const read = (...visits: (number | undefined)[]) =>
  repeatedRounds({ rows: [['src/cart.ts', CART.length]], visits: Int32Array.from(visits as number[]) }, ['src/cart.ts'], [CART]);

describe('the rounds of a loop that did the same again', () => {
  it('names the loop, its rounds, what every round made, and the fewest and most a round made before the last', () => {
    expect(read(TOTAL, BODY, PRICE, ROUND, BODY, THEN, PRICE, ROUND, BODY, PRICE, ROUND, AFTER, ROUND)).toEqual([
      { at: 'src/cart.ts#total/for#0/body', file: 'src/cart.ts', name: 'total', startLine: 12, endLine: 15, rounds: 3, same: 3, again: 6, fewest: 3, most: 4 },
    ]);
  });

  it('lists no loop that went round once, and none whose rounds share only the loop itself', () => {
    expect(read(TOTAL, BODY, PRICE, AFTER)).toEqual([]);
    expect(read(TOTAL, BODY, PRICE, BODY, ROUND, AFTER)).toEqual([]);
    expect(read(TOTAL, BODY, BODY, BODY, AFTER)).toEqual([]);
  });

  it('ends the last round where its function goes on past the loop', () => {
    expect(read(TOTAL, BODY, BODY, AFTER, PRICE)).toEqual([]);
    expect(read(TOTAL, BODY, PRICE, BODY, AFTER, PRICE)).toEqual([]);
  });

  it('counts the rounds of one run of the function, not of every time it was called', () => {
    expect(read(TOTAL, BODY, PRICE, AFTER, TOTAL, BODY, PRICE, AFTER)).toEqual([]);
    expect(read(TOTAL, BODY, PRICE, BODY, PRICE, AFTER, TOTAL, BODY, PRICE, BODY, PRICE, BODY, PRICE, AFTER)).toMatchObject([{ rounds: 3, again: 4 }]);
  });

  it('can read the rounds of two calls as one, where a function calls itself, since the tape does not say a call ended', () => {
    // Two rounds in each call: the outer one's second is read as the inner one's third.
    expect(read(TOTAL, BODY, PRICE, TOTAL, BODY, PRICE, BODY, PRICE, BODY, PRICE)).toMatchObject([{ rounds: 3, same: 2 }]);
  });

  it('reads a callback that ran again as a round, and puts what was made again most first', () => {
    expect(read(TOTAL, BODY, PRICE, BODY, PRICE, AFTER, LABELS, LABEL, PRICE, ROUND, LABEL, PRICE, ROUND)).toMatchObject([
      { at: 'src/cart.ts#labels/map.arg0/entry', name: 'labels/map.arg0', rounds: 2, same: 3, again: 3 },
      { at: 'src/cart.ts#total/for#0/body', rounds: 2, same: 2, again: 2 },
    ]);
  });

  it('gives a loop nothing that ran after it was left, though code around it ran it again', () => {
    const inner: Region[] = [
      { kind: 'module', name: '', path: 'module' },
      { kind: 'function', name: 'each', path: 'entry', owner: 0 },
      { kind: 'loop', name: 'each', path: 'for#0/body', owner: 1 },
      { kind: 'loop', name: 'each', path: 'for#0/body/for#0/body', owner: 2 },
      { kind: 'branch', name: 'each', path: 'for#0/body/for#0/after', owner: 2 },
      { kind: 'function', name: 'each/map.arg0', path: 'entry', owner: 4 },
      { kind: 'function', name: 'heavy', path: 'entry', owner: 0 },
      { kind: 'function', name: 'parse', path: 'entry', owner: 0 },
    ];
    const [, EACH, OUTER, INNER, LEFT, CELL, HEAVY, PARSE] = inner.keys();
    const rows = (...visits: number[]) =>
      repeatedRounds({ rows: [['src/each.ts', inner.length]], visits: Int32Array.from(visits) }, ['src/each.ts'], [inner]).map(({ name, at, rounds, same, most }) => [at.slice(at.indexOf('#') + 1), name, rounds, same, most].join(' '));
    expect(rows(EACH!, OUTER!, LEFT!, CELL!, PARSE!, HEAVY!, OUTER!, LEFT!, CELL!, PARSE!, HEAVY!)).toEqual(['each/for#0/body each 2 5 5']);
    expect(rows(EACH!, OUTER!, INNER!, PARSE!, INNER!, PARSE!, LEFT!, HEAVY!, HEAVY!, OUTER!, INNER!, PARSE!, INNER!, PARSE!, LEFT!, HEAVY!)).toEqual([
      'each/for#0/body each 2 7 8', 'each/for#0/body/for#0/body each 2 2 2',
    ]);
  });

  it('reads a loop whose condition has a branch as one loop', () => {
    const regions: Region[] = [
      { kind: 'module', name: '', path: 'module' },
      { kind: 'function', name: 'next', path: 'entry', owner: 0 },
      { kind: 'branch', name: 'next', path: 'and#0/right', owner: 1 },
      { kind: 'loop', name: 'next', path: 'while#0/body', owner: 1 },
      { kind: 'function', name: 'step', path: 'entry', owner: 0 },
    ];
    expect(repeatedRounds({ rows: [['src/next.ts', 5]], visits: Int32Array.from([1, 2, 3, 4, 2, 3, 4, 2]) }, ['src/next.ts'], [regions])).toMatchObject([{ rounds: 2, same: 3, most: 3 }]);
  });

  it('names no callback whose function the test did not enter, such as one a module keeps', () => {
    const kept: Region[] = [
      { kind: 'module', name: '', path: 'module' },
      { kind: 'function', name: 'memo.arg0', path: 'entry', owner: 0 },
      { kind: 'function', name: 'other', path: 'entry', owner: 0 },
    ];
    expect(repeatedRounds({ rows: [['src/kept.ts', 3]], visits: Int32Array.from([0 | EVALUATING, 1, 2, 1, 2]) }, ['src/kept.ts'], [kept])).toEqual([]);
  });

  it('leaves out what ran while a module was loading, which happens once whatever round asks for it', () => {
    expect(read(TOTAL, BODY, PRICE, PRICE! | EVALUATING, BODY, PRICE, AFTER)).toMatchObject([{ same: 2, fewest: 2, most: 2 }]);
  });

  it('counts visits in a file the record does not hold, and names no loop there', () => {
    const visits = Int32Array.from([1, 2, 9, 2, 9, 4]);
    expect(repeatedRounds({ rows: [['src/cart.ts', 9], ['src/tax.ts', 1]], visits }, ['src/cart.ts', 'src/tax.ts'], [CART, undefined])).toMatchObject([
      { at: 'src/cart.ts#total/for#0/body', rounds: 2, same: 2 },
    ]);
  });
});
