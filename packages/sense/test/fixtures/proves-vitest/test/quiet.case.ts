import { expect, it } from 'vitest';
import { checked, unchecked } from '../src/quiet.js';

// One case asserts on what its function returns; the other only calls its own.
it('checks', () => {
  expect(checked(1)).toBe(2);
});

it('only calls', () => {
  unchecked(1);
});
