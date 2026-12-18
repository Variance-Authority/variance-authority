import { expect, test } from 'vitest';
import { nearTests } from '../ours/near-tests.js';
// n changed files, and a record of n tests that each ran every file.
const record = (n) => Array.from({ length: n * n }, (_, at) => `t${at % n} f${Math.floor(at / n)} direct`).join('\n');
for (const n of [10, 20, 40, 80]) test(`n ${n}`, () => expect(nearTests(record(n), Array.from({ length: n }, (_, at) => `f${at}`)).size).toBe(n));
