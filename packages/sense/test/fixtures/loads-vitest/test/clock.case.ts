import { expect, it } from 'vitest';
import { NOW } from '../src/cart';
import { freeze } from '../src/clock';
import { SPARE } from '../src/flags';

it('freezes what it is given', () => {
  expect([freeze(NOW), SPARE]).toEqual([1, 4]);
});
