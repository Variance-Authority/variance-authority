import { expect, test } from 'vitest';
import { applyDiscount } from './apply-discount.ts';

test('no coupon takes more than the policy allows', () => {
  const capped = applyDiscount(40_000, 'HALF', { floorCents: 0, maxCouponShare: 0.25 });
  expect(capped.discountCents).toBe(10_000);
});
