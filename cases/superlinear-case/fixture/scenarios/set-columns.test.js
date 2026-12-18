import { expect, test } from 'vitest';
import { setColumns } from '../ours/set-columns.js';
// A record of n modules of eight blocks each.
for (const n of [10, 20, 40, 80]) {
  test(`n ${n}`, () => {
    const record = { strings: 100, modules: Array.from({ length: n }, (_, at) => at % 100), blocks: Array.from({ length: 8 * n }, (_, at) => at % 100) };
    expect(setColumns(record).blockKind).toHaveLength(8 * n);
  });
}
