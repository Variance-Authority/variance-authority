import { expect, test } from 'vitest';
import { pageChanges } from '../ours/page-changes.js';
// The test chooses both: n pages of n lines each, each page scanned once.
for (const n of [10, 20, 40, 80]) {
  test(`n ${n}`, () => {
    let changed = 0;
    for (let page = 0; page < n; page += 1) changed += pageChanges(Array.from({ length: n }, (_, at) => (at % 2 === 0 ? '+a' : ' b')));
    expect(changed).toBe((n * n) / 2);
  });
}
