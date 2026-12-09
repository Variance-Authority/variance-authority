import { expect, it } from 'vitest';
import { admit, cap, later } from '../src/fine.js';

// With `limits` gone, `cap` crashes in the source before the assertion here runs.
it('caps at the limit', () => {
  expect(cap(5)).toBe(2);
});

// Only a cheap call with nothing cut is tried, so `||` for `&&` admits it all the same.
it('admits a cheap call', () => {
  expect(admit(0, true)).toBe(true);
});

// `&&` → `||` there waits on its right side, which no switch can hold back, so it is not broken.
it('loads later', async () => {
  expect(await later(true, async () => true)).toBe(true);
});
