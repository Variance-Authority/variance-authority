export function total(items: readonly number[]): number {
  let sum = 0;
  for (const item of items) sum += item;
  return sum;
}

export function label(amount: number): string {
  if (amount > 100) {
    return 'large';
  }
  return 'small';
}
