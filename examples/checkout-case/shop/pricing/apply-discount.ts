import { isEligible, resolveCoupon } from './coupons.ts';
import { defaultPolicy, type PricingPolicy } from './policy.ts';

export interface Discounted {
  readonly subtotalCents: number;
  readonly discountCents: number;
  readonly totalCents: number;
  readonly coupon?: string;
}

/** Applies a coupon code to a subtotal under a pricing policy. */
export function applyDiscount(
  subtotalCents: number,
  code: string | undefined,
  policy: PricingPolicy = defaultPolicy,
): Discounted {
  const coupon = code === undefined ? undefined : resolveCoupon(code);
  if (coupon === undefined || !isEligible(coupon, subtotalCents)) {
    return { subtotalCents, discountCents: 0, totalCents: subtotalCents };
  }
  const share = Math.min(coupon.share, policy.maxCouponShare);
  const discountCents = Math.round(subtotalCents * share);
  const totalCents = Math.max(policy.floorCents, subtotalCents - discountCents);
  return { subtotalCents, discountCents, totalCents, coupon: coupon.code };
}
