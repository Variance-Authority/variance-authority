import { expect, test } from 'vitest';
import { checkout } from './checkout.ts';

const cart = [{ sku: 'mug', unitCents: 6_000, quantity: 2 }];

test('a coupon over its minimum takes its share off the total', () => {
  expect(checkout(cart, 'SAVE10').totalCents).toBe(10_800);
});

test('a coupon code is read whatever its case and spacing', () => {
  expect(checkout(cart, ' save10 ').coupon).toBe('SAVE10');
});

test('an unknown coupon leaves the total alone', () => {
  expect(checkout(cart, 'NOPE').totalCents).toBe(12_000);
});
