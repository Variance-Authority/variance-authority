export function add(cart: readonly string[], item: string): readonly string[] {
  return [...cart, item];
}
