// compass: variance-authority.reach.relations
/** Every change of the repository active within the window, by package of the code map, for the page of `variance view --concurrent`. */

import { realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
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
    const top = (await topLevel(root)) ?? root;
    const spelled = spelledFrom(root, top);
    // A quiet worktree is asked about this checkout's files and the packages that hold them, never the root package, which is the whole tree.
    const fromTop = relative(top, realpathSync(root));
    const around = (own: readonly string[]): readonly string[] => [
      ...own,
      ...[...filesHeld(map, own.map(spelled)).held.keys()].filter((directory) => directory !== '').map((directory) => join(fromTop, directory)),
    ];
    const { changes, missed } = unmergedOf(root, line, sinceIn(undefined, now), now, around);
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
