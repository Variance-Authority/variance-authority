import { expect, it } from 'vitest';
import { admit, binding, cap, later } from '../src/fine.js';

// With `limits` gone, `cap` crashes in the source before the assertion here runs.
it('caps at the limit', () => {
  expect(cap(5)).toBe(2);
});

// Only a cheap call with nothing cut is tried, so `||` for `&&` admits it all the same.
it('admits a cheap call', () => {
  expect(admit(0, true)).toBe(true);
});

// With `||`, the true left operand skips the call and the case still passes.
it('loads later', async () => {
  expect(await later(true, async () => true)).toBe(true);
});

it('reads the original scope', () => {
  expect(binding(true)).toBe('undefined');
});
