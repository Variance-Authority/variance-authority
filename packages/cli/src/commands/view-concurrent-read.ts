// compass: variance-authority.reach.relations
/** Every change of the repository active within the window, by package of the code map, for the page of `variance view --concurrent`. */

import { sinceIn, unmergedOf } from '@variance-authority/help/tools';
import type { ViewConcurrent, ViewMap } from '@variance-authority/report/map';
import { messageOf } from '../config-values.js';
import type { MainlineRead } from './mainline-selected.js';
import { spelledFrom, topLevel } from './since.js';
import { filesHeld } from './view-map-read.js';

/** The worktrees and remote branches moved within the default window, read beside `line` at the moment `now`, over the packages of `map`; or why none were. */
export async function readConcurrent(root: string, line: MainlineRead, now: number, map: ViewMap): Promise<ViewConcurrent> {
  if ('unread' in map) return { unread: map.unread };
  if ('unread' in line) return { unread: line.unread };
  try {
    const { changes, missed } = unmergedOf(root, line, sinceIn(undefined, now), now);
    const spelled = spelledFrom(root, (await topLevel(root)) ?? root);
    const edited = changes.map(({ places, here, files }) => ({ places: here ? [...places, 'this checkout'] : places, files: files.map(spelled) }));
    return {
      at: new Date(now).toISOString(),
      mainline: line.spoken,
      changes: edited.map(({ places, files }) => ({ places, files: Object.fromEntries(filesHeld(map, files).held) })),
      outside: filesHeld(map, [...new Set(edited.flatMap(({ files }) => files))]).outside,
      missed,
    };
  } catch (error) {
    return { unread: messageOf(error) };
  }
}
