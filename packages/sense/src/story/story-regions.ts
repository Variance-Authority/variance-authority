// compass: variance-authority.reach.story
/**
 * The regions a story's rows stand for: each row names a module by its path and
 * the text it ran, and the coverage snapshot the story was taped beside holds
 * that module's regions by ordinal. A row the snapshot does not hold is given
 * none, and is never matched by guess.
 */

import { dirname, isAbsolute, relative } from 'node:path';
import type { BlockKind } from '../instrument/index.js';
import { BLOCK_KINDS } from '../test-selection/format-layout.js';
import moduleIds from '../test-selection/module-id.cjs';
import { reader, type NativeModuleRegions, type Story } from './decode.js';

/** A region as the snapshot holds it, by ordinal. */
export interface Region {
  readonly kind: BlockKind;
  readonly name: string;
  /** The structure inside the declaration: `entry` or `module` on the declaration's own region. */
  readonly path: string;
  /** The ordinal of the region around it, as the record holds it; absent on the module's own. */
  readonly owner?: number;
  readonly startLine?: number;
  readonly endLine?: number;
}

/** The digest of the text a story's row ran, or the whole id where it names none. */
export function textOf(id: string): string {
  return moduleIds.ID.exec(id)?.[3] ?? id;
}

/** Regions already read from a record, so that reading many stories opens it only for modules none before them held. */
export type KnownRegions = Map<string, readonly Region[] | undefined>;

/**
 * Every region a module holds by ordinal, for each row of `story`, where the
 * snapshot beside it holds the path and text the row names with as many
 * regions as the story recorded. An id that names no digest is matched on its
 * path and count alone.
 */
export function regionsOfStory(
  path: string,
  story: Pick<Story, 'rows'>,
  known: KnownRegions = new Map(),
): { readonly files: readonly string[]; readonly regions: readonly (readonly Region[] | undefined)[] } {
  const files = story.rows.map(([id]) => moduleIds.pathOf(id));
  const directory = dirname(path);
  const keyOf = (id: string, count: number) => `${directory}\0${id}\0${count}`;
  const unread = story.rows.filter(([id, count]) => !known.has(keyOf(id, count)));
  if (unread.length > 0) {
    const read = reader('storyRegions')(directory, unread.map(([id]) => id), Uint32Array.from(unread, ([, count]) => count));
    unread.forEach(([id, count], at) => known.set(keyOf(id, count), regionsOf(read[at] ?? undefined)));
  }
  return { files, regions: story.rows.map(([id, count]) => known.get(keyOf(id, count))) };
}

/** A module's regions from the addon's columns. */
function regionsOf(columns: NativeModuleRegions | undefined): Region[] | undefined {
  if (columns === undefined) return undefined;
  return columns.name.map((name, ordinal) => {
    const [owner, start] = [columns.owner[ordinal]!, columns.startLine[ordinal]!];
    return {
      kind: BLOCK_KINDS[columns.kind[ordinal]!]!,
      name,
      path: columns.path[ordinal]!,
      ...(owner === -1 ? {} : { owner }),
      ...(start === -1 ? {} : { startLine: start, endLine: columns.endLine[ordinal]! }),
    };
  });
}

/** A module's path as it is shown: from the checkout's root where it is inside one. */
export function inCheckout(root: string, file: string): string {
  return isAbsolute(file) ? relative(root, file) : file;
}
