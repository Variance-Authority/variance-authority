export interface Line {
  readonly sku: string;
  readonly unitCents: number;
  readonly quantity: number;
}

export function subtotal(lines: readonly Line[]): number {
  return lines.reduce((sum, line) => sum + line.unitCents * line.quantity, 0);
}
