import { expect, test } from 'vitest';
import { createRows } from '../react-placement.js';

for (const n of [16, 32, 64, 128]) {
  test(`n ${n}`, () => {
    expect(createRows(n)).toEqual(Array.from({ length: n }, (_, i) => `tr ${i}`));
  });
}
