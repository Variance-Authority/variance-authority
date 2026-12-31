import { expect, it } from 'vitest';
import { NOW } from '../src/cart';
import { freeze } from '../src/clock';

it('freezes what it is given', () => {
  expect(freeze(NOW)).toBe(1);
});
