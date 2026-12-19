// compass: variance-authority.reach.story
/**
 * What one story says the functions it stopped at were handed, for `variance grow --values`: the addon walks the route
 * (`native/src/story_handed.rs`), so only the notes come back, never the route.
 */

import { reader } from './decode.js';

/** What one story says the functions it stopped at were handed. */
export interface Handed {
  /** Whether the story dropped visits or notes, or lost a page. */
  readonly partial: boolean;
  /** Whether the case ran in two or more pages, each numbering its instances and objects from one. */
  readonly pages?: true;
  /** Each place two of whose steps one folded loop holds, so its notes stand by step and not in the order they were said. */
  readonly unordered: ReadonlySet<string>;
  /** Every `handed` and `returned` note by the place it stands on, `file\0name\0startLine`: none under a place it stopped at and said nothing of, and no entry for one it never stopped at. */
  readonly handed: ReadonlyMap<string, readonly string[]>;
}

/** The handed notes of the story at `path`, read from its route drawn whole or, where `said`, only as far as what was said. */
export function readHanded(root: string, path: string, said: boolean): Handed {
  const told = reader('storyHanded')(path, root, said);
  return {
    partial: told.partial,
    ...(told.pages ? { pages: true as const } : {}),
    unordered: new Set(told.unordered),
    handed: new Map(told.handed.map(({ key, notes }) => [key, notes])),
  };
}
