/**
 * Adds an item to its group in place, for every place that builds a map of
 * lists or of sets. A group copied for each item it gains, `set(key, [...get(key), item])`,
 * takes the square of the items to build.
 */

/** What `append` needs of a `Map` or a `WeakMap` of lists. */
interface Groups<Key, Item> {
  get(key: Key): Item[] | undefined;
  set(key: Key, items: Item[]): unknown;
}

/** Adds `item` after those `key` already holds; a key with no group yet gets one. */
export function append<Key, Item>(groups: Groups<Key, Item>, key: Key, item: Item): void {
  const group = groups.get(key);
  if (group === undefined) groups.set(key, [item]);
  else group.push(item);
}

/** The items under the key of each, keys in the order they first come. */
export function groupBy<Item>(items: readonly Item[], keyOf: (item: Item) => string): Map<string, Item[]> {
  const groups = new Map<string, Item[]>();
  for (const item of items) append(groups, keyOf(item), item);
  return groups;
}

/** What `include` needs of a `Map` or a `WeakMap` of sets. */
interface SetGroups<Key, Item> {
  get(key: Key): Set<Item> | undefined;
  set(key: Key, items: Set<Item>): unknown;
}

/** Adds `item` to the set `key` holds, once however often it comes; a key with no group yet gets one. */
export function include<Key, Item>(groups: SetGroups<Key, Item>, key: Key, item: Item): void {
  const group = groups.get(key);
  if (group === undefined) groups.set(key, new Set([item]));
  else group.add(item);
}
