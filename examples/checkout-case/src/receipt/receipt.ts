import type { Order } from '../checkout/checkout.ts';

const money = (cents: number): string => `$${(cents / 100).toFixed(2)}`;

/** The lines printed on a receipt for an order. */
export function receipt(order: Order): string[] {
  const rows = order.lines.map(
    (line) => `${line.sku} x${line.quantity}  ${money(line.unitCents * line.quantity)}`,
  );
  rows.push(`subtotal  ${money(order.subtotalCents)}`);
  if (order.coupon !== undefined) rows.push(`${order.coupon}  -${money(order.discountCents)}`);
  rows.push(`total  ${money(order.totalCents)}`);
  return rows;
}
