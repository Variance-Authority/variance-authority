import { expect, test } from 'vitest';
import { drawConstruct } from '../ours/arm-name.js';
// A construct of n arms.
const KINDS = ['if', 'else', 'case', 'catch'];
for (const n of [10, 20, 40, 80]) test(`n ${n}`, () => expect(drawConstruct(Array.from({ length: n }, (_, at) => ({ kind: KINDS[at % 4], line: at }))).split('\n')).toHaveLength(n));
