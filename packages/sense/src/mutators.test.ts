import { describe, expect, it } from 'vitest';

import mutators from '../native/instrument/src/mutators.json' with { type: 'json' };

/** The methods of a collection's prototype that leave `make()` other than it was, called with one of `calls`. */
function changing(make: () => object, calls: readonly (readonly unknown[])[]): string[] {
  const prototype = Object.getPrototypeOf(make()) as object;
  return Object.getOwnPropertyNames(prototype).filter((name) => {
    const method = Object.getOwnPropertyDescriptor(prototype, name)!.value as unknown;
    if (typeof method !== 'function' || name === 'constructor') return false;
    return calls.some((args) => {
      const collection = make();
      try {
        method.apply(collection, args);
      } catch {
        // A method that takes other arguments is judged by the calls it takes.
      }
      return JSON.stringify([...(collection as Iterable<unknown>)]) !== JSON.stringify([...(make() as Iterable<unknown>)]);
    });
  });
}

/** `names` without the ones this Node has no method for: `Map.prototype.getOrInsert` is in Node 26 and later. */
const here = (names: readonly string[], prototype: object) => names.filter((name) => name in prototype).sort();

describe('the methods that change a collection in place', () => {
  it('are every method of an array that does', () => {
    expect(changing(() => [2, 3, 1], [[], [0, 1], [7]]).sort()).toEqual(here([...mutators.length, ...mutators.order], Array.prototype));
  });

  it('are every method of a Map that does', () => {
    expect(changing(() => new Map([['a', 1]]), [['a'], ['b', 2], ['b', () => 2]]).sort()).toEqual(here(mutators.map, Map.prototype));
  });

  it('are every method of a Set that does', () => {
    expect(changing(() => new Set(['a']), [['a'], ['b']]).sort()).toEqual(here(mutators.set, Set.prototype));
  });
});
