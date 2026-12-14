export function add(n: number): number { return n + 1; }
export function pick(n: number): { at: number } { return [{ at: 7 }][n - 1]!; }
export function take(n: number): number { return n - 3; }
