// The waits of a case a flag picks: broken, the first outlasts the case's deadline yet gives the 1 the case expects, and the second gives a value it rejects.
export function waits(quick: boolean): { readonly first: number; readonly second: number; readonly value: number } {
  if (quick) return { first: 1, second: 1, value: 1 };
  return { first: 1050, second: 600, value: 2 };
}
