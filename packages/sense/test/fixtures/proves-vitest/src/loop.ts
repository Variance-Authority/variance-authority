// A step a test loops on until it reaches its end: its branch skipped, the loop never ends.
export function step(n: number): number {
  if (n < 3) return n + 1;
  return n;
}
export function label(n: number): string { return `#${n}`; }
