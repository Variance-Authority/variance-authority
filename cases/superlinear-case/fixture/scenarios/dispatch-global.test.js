import { expect, test } from 'vitest';
import { dispatchGlobal, updateRows } from '../dispatch.js';

for (const n of [16, 32, 64, 128]) {
  test(`n ${n}`, () => {
    expect(updateRows(n, n, dispatchGlobal)).toEqual(Array(n).fill({ checks: n, renders: 1 }));
  });
}
