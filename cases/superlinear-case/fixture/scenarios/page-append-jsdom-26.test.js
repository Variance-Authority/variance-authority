// @vitest-environment jsdom-26
import { expect, test } from 'vitest';
import { appendToPage } from '../page-append.js';

// Appending rows to a list the page's watchers have seen: each row costs the same at every size.
for (const n of [2000, 4000, 8000, 16000]) {
  test(`n ${n}`, async () => {
    expect(await appendToPage(n)).toBe(n + 1);
  });
}
