export function double(n: number): number {
  return n * 2;
}

// Called as the module loads, as a library builds a default from its own function.
export const two = double(1);
