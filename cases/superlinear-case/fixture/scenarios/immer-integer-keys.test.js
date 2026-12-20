import { expect, test } from 'vitest';
import { produce } from '../pinned/immer.mjs';
// Edit one entity of a record keyed by numeric id, after other shapes of object have been copied.
for (let shape = 0; shape < 10; shape += 1) produce({ [`k${shape}`]: 1, other: { a: shape } }, (draft) => { draft.other.a += 1; });
for (const n of [10, 20, 40, 80]) {
  test(`n ${n}`, () => {
    const entities = Object.fromEntries(Array.from({ length: n }, (_, id) => [id, { id, done: false }]));
    const next = produce(entities, (draft) => { draft[1].done = true; });
    expect(next[1].done).toBe(true);
  });
}
