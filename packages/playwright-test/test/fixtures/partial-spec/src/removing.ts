export function remove(cart: readonly string[], item: string): readonly string[] {
  return cart.filter((held) => held !== item);
}
