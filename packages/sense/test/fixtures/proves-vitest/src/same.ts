// More breaks than one group holds, then a step a test loops on: its branch skipped, the loop never ends.
export function f0(): number { return 0; }
export function f1(): number { return 1; }
export function f2(): number { return 2; }
export function f3(): number { return 3; }
export function f4(): number { return 4; }
export function unread(): number { return 5; }
export function step(n: number): number {
  if (n < 3) return n + 1;
  return n;
}
