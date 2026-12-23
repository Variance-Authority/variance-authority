import { describe, expect, it } from 'vitest';
import { append } from './append.js';

describe('append', () => {
  it('adds to the list a key already holds, not to a copy of it', () => {
    const groups = new Map<string, number[]>();
    append(groups, 'a', 1);
    const held = groups.get('a');
    append(groups, 'b', 9);
    append(groups, 'a', 2, 3);

    expect([...groups]).toEqual([['a', [1, 2, 3]], ['b', [9]]]);
    expect(groups.get('a')).toBe(held);
  });

  it('gives a key a group when it is handed nothing to add', () => {
    const groups = new Map<string, number[]>();
    append(groups, 'a');

    expect([...groups]).toEqual([['a', []]]);
  });

  it('groups under a key held weakly', () => {
    const run = {};
    const groups = new WeakMap<object, number[]>();
    append(groups, run, 1);
    append(groups, run, 2);

    expect(groups.get(run)).toEqual([1, 2]);
  });
});
