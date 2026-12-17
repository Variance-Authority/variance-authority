// compass: variance-authority.reach.story
/**
 * The regions a story's rows stand for: each row names a module by its path and
 * the text it ran, and the coverage snapshot the story was taped beside holds
 * that module's regions by ordinal. A row the snapshot does not hold is given
 * none, and is never matched by guess.
 */

import { existsSync } from 'node:fs';
import { dirname, isAbsolute, relative } from 'node:path';
import { digestOfSha256 } from '@variance-authority/core/format';
import type { BlockKind } from '../instrument/index.js';
import { askCoverageFile } from '../test-selection/coverage-file.js';
import { BLOCK_KINDS, NO_OWNER } from '../test-selection/format-layout.js';
import type { TestCoverageView } from '../test-selection/format-view.js';
import { findModules } from '../test-selection/lookup.js';
import { nearestOwning } from '../instrument/spliced.js';
import moduleIds from '../test-selection/module-id.cjs';
import { NO_LINE } from '../test-selection/written-lines.js';
import { recordOfStories } from './directory.js';
import type stories from './format.cjs';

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

/** A function written in the call itself. One handed over by its name is a declaration like any other, and nothing on the tape says what ran it. */
export const CALLBACK = /\.arg\d+$/;

/** The entry of the function a region is in, or the module's own region where it is in none. */
export function functionAround(regions: readonly Region[], region: number): number {
  return nearestOwning(region, (each) => regions[each]!.path === 'entry', (each) => regions[each]!.owner);
}

/**
 * The entry of the function whose call a region's work belongs to: `functionAround`'s, and where that is a callback, the
 * function the callback is written in. Growth asks this, since the call handed the list pays for what its callback does.
 * Repeats asks `functionAround`, since each run of a callback is a round of its own. A callback the module itself hands
 * over is written in no function, and is its own.
 */
export function callerAround(regions: readonly Region[], region: number): number {
  const within = functionAround(regions, region);
  const { name, path, owner } = regions[within]!;
  if (path !== 'entry' || owner === undefined || !CALLBACK.test(name)) return within;
  const outer = callerAround(regions, owner);
  return regions[outer]!.path === 'entry' ? outer : within;
}

/** Regions already read from a record, so that reading many stories opens it only for modules none before them held. */
export type KnownRegions = Map<string, readonly Region[] | undefined>;

/** Every region a module holds by ordinal, for each row of `story`, where the snapshot beside it holds them. */
export function regionsOfStory(
  path: string,
  story: ReturnType<typeof stories.decodeStory>,
  known: KnownRegions = new Map(),
): { readonly files: readonly string[]; readonly regions: readonly (readonly Region[] | undefined)[] } {
  const files = story.rows.map(([id]) => moduleIds.pathOf(id));
  const snapshot = recordOfStories(dirname(path));
  const keyOf = (id: string, count: number) => `${snapshot}\0${id}\0${count}`;
  const unread = story.rows.filter(([id, count]) => !known.has(keyOf(id, count)));
  if (unread.length > 0 && existsSync(snapshot)) {
    askCoverageFile(snapshot, (view) => {
      for (const [id, count] of unread) known.set(keyOf(id, count), regionsOf(view, id, count));
    });
  }
  return { files, regions: story.rows.map(([id, count]) => known.get(keyOf(id, count))) };
}

/**
 * A module's regions by ordinal, from the snapshot row of the path and text
 * the story's row id names, holding the count of regions the story recorded.
 * An id that names no digest is matched on its path and count alone.
 */
function regionsOf(view: TestCoverageView, id: string, count: number): Region[] | undefined {
  const parts = moduleIds.ID.exec(id);
  const digest = parts === null ? undefined : digestOfSha256(parts[3]!);
  for (const row of findModules(view, parts?.[1] ?? id)) {
    if (digest !== undefined && view.string(view.moduleSource.at(row)) !== digest) continue;
    const first = view.moduleBlocks.at(row);
    const end = view.moduleBlocks.at(row + 1);
    if (end - first !== count) continue;
    const regions = Array.from<Region>({ length: count });
    for (let block = first; block < end; block += 1) {
      const start = view.blockStart.at(block);
      const owner = view.blockOwner.at(block);
      regions[view.blockOrdinal.at(block)] = {
        kind: BLOCK_KINDS[view.blockKind.at(block)]!,
        name: view.string(view.blockName.at(block)),
        path: view.string(view.blockPath.at(block)),
        ...(owner === NO_OWNER ? {} : { owner }),
        ...(start === NO_LINE ? {} : { startLine: start, endLine: view.blockEnd.at(block) }),
      };
    }
    if (regions.every((region) => region !== undefined)) return regions;
  }
  return undefined;
}

/** A module's path as it is shown: from the checkout's root where it is inside one. */
export function inCheckout(root: string, file: string): string {
  return isAbsolute(file) ? relative(root, file) : file;
}
