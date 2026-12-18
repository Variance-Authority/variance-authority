import { expect, test } from 'vitest';
import { candidates } from '../ours/grow-candidates.js';
// A guard that compares one parameter with n literals.
for (const n of [10, 20, 40, 80]) test(`n ${n}`, () => expect(candidates(new Set(), Array.from({ length: n }, (_, at) => at))).toHaveLength(n));
