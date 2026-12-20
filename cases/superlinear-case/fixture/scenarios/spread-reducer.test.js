import { expect, test } from 'vitest';
import { byKey } from '../ours/spread-reducer.js';
// n pairs gathered into one object. A loop is timed between the ticks it holds, one each 256 visits: under 800 it
// holds too few, and the smallest runs cold.
for (const n of [400, 800, 1600, 3200]) {
  test(`n ${n}`, () => expect(Object.keys(byKey(Array.from({ length: n }, (_, at) => [`k${at}`, at]))).length).toBe(n));
}
