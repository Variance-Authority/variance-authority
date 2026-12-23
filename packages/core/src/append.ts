/**
 * Adds items to their group in place, for every place that builds a map of
 * lists. A group copied for each item it gains, `set(key, [...get(key), item])`,
 * takes the square of the items to build.
 */

/** What `append` needs of a `Map` or a `WeakMap` of lists. */
interface Groups<Key, Item> {
  get(key: Key): Item[] | undefined;
  set(key: Key, items: Item[]): unknown;
}

/** Adds `items` after those `key` already holds; a key with no group yet gets one. */
export function append<Key, Item>(groups: Groups<Key, Item>, key: Key, ...items: readonly Item[]): void {
  const group = groups.get(key);
  if (group === undefined) groups.set(key, [...items]);
  else for (const item of items) group.push(item);
}
