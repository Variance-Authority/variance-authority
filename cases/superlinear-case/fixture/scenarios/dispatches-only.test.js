import { expect, test } from 'vitest';
import { dispatchGlobal, updateRows } from '../dispatch.js';

for (const n of [16, 32, 64, 128]) {
  test(`n ${n}`, () => {
    expect(updateRows(128, n, dispatchGlobal)).toEqual(Array(n).fill({ checks: 128, renders: 1 }));
  });
}
