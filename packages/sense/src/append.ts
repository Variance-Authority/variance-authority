/**
 * Adds one item to its group in place. A group copied for every item it gains,
 * `set(key, [...get(key), item])`, takes the square of the items to build.
 */
export function append<Key, Item>(groups: Map<Key, Item[]>, key: Key, item: Item): void {
  const group = groups.get(key);
  if (group === undefined) groups.set(key, [item]);
  else group.push(item);
}
