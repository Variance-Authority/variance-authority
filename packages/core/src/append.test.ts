import { describe, expect, it } from 'vitest';
import { append, groupBy, include } from './append.js';

describe('append', () => {
  it('adds to the list a key already holds, not to a copy of it', () => {
    const groups = new Map<string, number[]>();
    append(groups, 'a', 1);
    const held = groups.get('a');
    append(groups, 'b', 9);
    append(groups, 'a', 2);
    append(groups, 'a', 3);

    expect([...groups]).toEqual([['a', [1, 2, 3]], ['b', [9]]]);
    expect(groups.get('a')).toBe(held);
  });

  it('groups under a key held weakly', () => {
    const run = {};
    const groups = new WeakMap<object, number[]>();
    append(groups, run, 1);
    append(groups, run, 2);

    expect(groups.get(run)).toEqual([1, 2]);
  });
});

describe('groupBy', () => {
  it('keeps the items of a key in order, and the keys as they first come', () => {
    expect([...groupBy(['b1', 'a1', 'b2'], (item) => item[0]!)]).toEqual([['b', ['b1', 'b2']], ['a', ['a1']]]);
  });
});

describe('include', () => {
  it('adds to the set a key already holds, once however often the item comes', () => {
    const groups = new Map<string, Set<number>>();
    include(groups, 'a', 2);
    const held = groups.get('a');
    include(groups, 'b', 9);
    include(groups, 'a', 1);
    include(groups, 'a', 2);

    expect([...groups].map(([key, items]) => [key, [...items]])).toEqual([['a', [2, 1]], ['b', [9]]]);
    expect(groups.get('a')).toBe(held);
  });
});
