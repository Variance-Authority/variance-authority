import { expect, test } from 'vitest';
import { extents } from '../ours/run-cache.js';
// n words read one by one through the run cache.
for (const n of [100, 200, 400, 800]) test(`n ${n}`, () => expect(extents(Array.from({ length: n }, () => 1))).toBe(n));
