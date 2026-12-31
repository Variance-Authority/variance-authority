import { expect, it } from 'vitest';
import { NOW, later, onSale } from '../src/cart';

it('reads the frozen time', () => {
  expect([NOW, later(), onSale()]).toEqual([1, 4, 5]);
});
