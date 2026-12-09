import { expect, it } from 'vitest';
import { alone, both } from '../src/shared.js';

// One case asserts on a function both call; the other runs no assertion, and fails where the run it is asked in says so.
it('checks', () => {
  expect(both(1)).toBe(3);
});

it('only calls', () => {
  alone(1);
  both(1);
  if (process.env['PROVES_FIXTURE_LEAVE'] === '1') throw new Error('asked to fail');
});
