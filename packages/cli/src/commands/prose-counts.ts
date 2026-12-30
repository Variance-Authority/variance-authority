/**
 * Counts and short lists in the sentences the commands print.
 *
 * One place, because the selector, the reach report and the beyond-reach
 * notes print halves of the same sentences, and two that pluralise
 * differently read as two tools that happened to agree.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';

/**
 * `1 component`, `3 components` — never `3 component(s)`, which is storage.
 * `write` spells the number where a plain one is hard to read, as `68,878` is easier.
 */
export function many(count: number, singular: string, write: (count: number) => string = String): string {
  return `${write(count)} ${singular}${count === 1 ? '' : 's'}`;
}

/** Up to three names in prose, and a count for the rest. */
export function listed(names: readonly string[]): string {
  if (names.length <= 3) {
    const head = names.slice(0, -1).join(', ');
    return head === '' ? names[0]! : `${head} and ${names[names.length - 1]!}`;
  }
  return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
}

/** Each distinct name once with how often it is named, the most frequent first. */
export function mostFirst(names: readonly string[]): readonly (readonly [name: string, times: number])[] {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].sort(([l, a], [r, b]) => b - a || codeUnitOrder(l, r));
}
