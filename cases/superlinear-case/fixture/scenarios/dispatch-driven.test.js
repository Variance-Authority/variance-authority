import { expect, test } from 'vitest';
import { dispatchGlobal } from '../dispatch.js';

for (const n of [16, 32, 64, 128]) {
  test(`n ${n}`, () => {
    const rows = Array(n).fill(0);
    const selected = rows.slice();
    const work = { checks: 0, renders: 0 };
    for (let changed = 0; changed < n; changed++) dispatchGlobal(rows, selected, changed, work);
    expect(work).toEqual({ checks: n * n, renders: n });
  });
}
