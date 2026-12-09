import { expect, test } from 'vitest';
import { subtotal } from './cart.ts';

test('a subtotal multiplies each line by its quantity', () => {
  const lines = [
    { sku: 'mug', unitCents: 6_000, quantity: 2 },
    { sku: 'tea', unitCents: 900, quantity: 1 },
  ];
  expect(subtotal(lines)).toBe(12_900);
});
