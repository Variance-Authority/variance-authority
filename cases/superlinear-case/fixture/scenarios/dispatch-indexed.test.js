import { expect, test } from 'vitest';
import { dispatchIndexed, updateRows } from '../dispatch.js';

for (const n of [16, 32, 64, 128]) {
  test(`n ${n}`, () => {
    expect(updateRows(n, n, dispatchIndexed)).toEqual(Array(n).fill({ checks: 1, renders: 1 }));
  });
}
