export interface Coupon {
  readonly code: string;
  /** Share of the subtotal taken off, 0 to 1. */
  readonly share: number;
  /** The smallest subtotal, in cents, the coupon applies to. */
  readonly minimumCents: number;
}

const coupons: Record<string, Coupon> = {
  SAVE10: { code: 'SAVE10', share: 0.1, minimumCents: 5_000 },
  HALF: { code: 'HALF', share: 0.5, minimumCents: 20_000 },
};

export function resolveCoupon(code: string): Coupon | undefined {
  return coupons[code.trim().toUpperCase()];
}

export function isEligible(coupon: Coupon, subtotalCents: number): boolean {
  return subtotalCents >= coupon.minimumCents;
}
