/**
 * Directory membership for source-record reuse and configuration text parsing.
 */

import { digestString } from './digest.js';
import { jsoncOf } from './jsonc.js';
import type { Digest } from '@variance-authority/core/format';

/**
 * Every directory in the tree, named by the entries it holds, and every stem in
 * it, named by the entries that share it: `stem_key` in `tree.rs`, where a
 * record's witnesses are written.
 */
export function directoriesOf(paths: Iterable<string>): ReadonlyMap<string, Digest> {
  const members = new Map<string, Set<string>>();
  const add = (directory: string, name: string): void => {
    let held = members.get(directory);
    if (held === undefined) members.set(directory, (held = new Set()));
    held.add(name);
  };

  for (const path of paths) {
    let at = 0;
    for (;;) {
      const slash = path.indexOf('/', at);
      const parent = at === 0 ? '' : path.slice(0, at - 1);
      if (slash === -1) {
        add(parent, path.slice(at));
        break;
      }
      add(parent, path.slice(at, slash));
      at = slash + 1;
    }
  }

  const digests = new Map<string, Digest>();
  for (const [directory, held] of members) {
    const names = [...held].sort();
    digests.set(directory, digestString(names.join('\n')));
    const stems = new Map<string, string[]>();
    for (const name of names) {
      const stem = name.split('.', 1)[0]!.toLowerCase();
      const sharing = stems.get(stem);
      if (sharing === undefined) stems.set(stem, [name]);
      else sharing.push(name);
    }
    for (const [stem, sharing] of stems) digests.set(`${directory}\0${stem}`, digestString(sharing.join('\n')));
  }

  return digests;
}

/** Every directory whose entries differ between two trees. */
export function movedDirectories(
  before: ReadonlyMap<string, Digest>,
  after: ReadonlyMap<string, Digest>,
): ReadonlySet<string> {
  const moved = new Set<string>();
  for (const [directory, digest] of after) if (before.get(directory) !== digest) moved.add(directory);
  for (const directory of before.keys()) if (!after.has(directory)) moved.add(directory);

  return moved;
}

/** A configuration file's text as an object, or nothing when it is not one. */
export function parseConfig(text: string): Record<string, unknown> | undefined {
  try {
    const value: unknown = jsoncOf('', text);
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}
