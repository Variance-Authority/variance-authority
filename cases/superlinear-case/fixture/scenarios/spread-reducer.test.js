import { expect, test } from 'vitest';
import { byKey } from '../ours/spread-reducer.js';
// n pairs gathered into one object. Under 200 the loop takes too few milliseconds to time.
for (const n of [200, 400, 800, 1600]) {
  test(`n ${n}`, () => expect(Object.keys(byKey(Array.from({ length: n }, (_, at) => [`k${at}`, at]))).length).toBe(n));
}
