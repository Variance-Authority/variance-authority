import { expect, test } from 'vitest';
import { checkout } from '../checkout/checkout.ts';
import { receipt } from './receipt.ts';

test('a receipt names the coupon and the amount it took off', () => {
  const order = checkout([{ sku: 'mug', unitCents: 6_000, quantity: 2 }], 'SAVE10');
  expect(receipt(order)).toEqual([
    'mug x2  $120.00',
    'subtotal  $120.00',
    'SAVE10  -$12.00',
    'total  $108.00',
  ]);
});

test('a receipt without a coupon prints no discount line', () => {
  expect(receipt(checkout([{ sku: 'tea', unitCents: 900, quantity: 1 }]))).toHaveLength(3);
});
