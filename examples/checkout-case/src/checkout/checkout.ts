import { applyDiscount, type Discounted } from '../pricing/apply-discount.ts';
import { subtotal, type Line } from './cart.ts';

export interface Order extends Discounted {
  readonly lines: readonly Line[];
}

/** Prices a cart, with an optional coupon, into the order payment charges. */
export function checkout(lines: readonly Line[], couponCode?: string): Order {
  return { lines, ...applyDiscount(subtotal(lines), couponCode) };
}
