import { expect, it } from 'vitest';
import { double, two } from '../src/loaded.js';

it('doubles', () => {
  expect(double(3)).toBe(6);
});

it('only calls', () => {
  double(two);
});
