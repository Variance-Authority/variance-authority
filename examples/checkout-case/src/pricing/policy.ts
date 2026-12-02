/** What a pricing rule may change, and the floor no rule goes below. */
export interface PricingPolicy {
  /** The smallest total checkout may charge, in cents. */
  readonly floorCents: number;
  /** The largest share of a subtotal one coupon may take off, 0 to 1. */
  readonly maxCouponShare: number;
}

export const defaultPolicy: PricingPolicy = { floorCents: 0, maxCouponShare: 0.5 };
