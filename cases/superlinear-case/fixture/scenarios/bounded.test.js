import { expect, test } from 'vitest';
import { generated } from '../ours/bounded.js';
// A history asked n steps long.
for (const n of [10, 20, 40, 80]) test(`n ${n}`, () => expect(generated(n).length).toBeLessThanOrEqual(8));
