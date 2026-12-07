import { expect, it } from 'vitest';
import { left, right } from '../src/pair.js';

// One case after the other, each the only one to reach its function.
it('reads left', () => {
  expect(left(1)).toBe(0);
});

it('reads right', () => {
  expect(right(1)).toBe(2);
});
