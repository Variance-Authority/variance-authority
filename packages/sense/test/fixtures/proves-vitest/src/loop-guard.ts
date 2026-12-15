export function firstNegative(values: number[]): number {
  for (const value of values) {
    if (value < 0) {
      return value;
    }
  }
  return 0;
}

export function fromChoice(xs: number[], choose: boolean): number {
  const values = choose ? xs.map(
    (x) => {
      if (x < 0) {
        return -1;
      }
      return 0;
    }
  ) : xs.map(
    (x) => {
      if (x < 0) {
        return -2;
      }
      return 0;
    }
  );
  return values[0] ?? 0;
}

// Both functions have branch regions at the same lines.
export function a(x: number) { if (x > 0) return 1; if (x === 0) return 0; return -1; } export function b(x: number) { if (x > 0) return 5; if (x === 0) return 0; return -5; }
