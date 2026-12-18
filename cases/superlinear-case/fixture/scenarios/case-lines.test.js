import { expect, test } from 'vitest';
import { valuesOverIndex } from '../ours/case-lines.js';
// n modules of eight values each.
for (const n of [10, 20, 40, 80]) test(`n ${n}`, () => expect(valuesOverIndex(Array.from({ length: n }, (_, module) => Array.from({ length: 8 }, (_, at) => module + at)))).toHaveLength(n));
