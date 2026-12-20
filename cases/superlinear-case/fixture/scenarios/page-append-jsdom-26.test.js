// @vitest-environment jsdom-26
import { afterAll, expect, test } from 'vitest';
import { appendToPage } from '../page-append.js';

// Each row costs the same at every size, recorded or not, and reads about 0.7 times the smallest size's cost
// at 16,000 rows. Twice is the bound: a recorder that made each insert rebuild a list read 5 times.
const each = [];
for (const n of [2000, 4000, 8000, 16000]) {
  test(`n ${n}`, async () => {
    const appended = await appendToPage(n);
    expect(appended.rows).toBe(n + 1);
    each.push(appended.each);
  });
}
afterAll(() => {
  expect(each.at(-1)).toBeLessThan(2 * each[0]);
});
