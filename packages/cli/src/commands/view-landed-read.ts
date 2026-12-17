// compass: variance-authority.reach.relations
/** How many commits changed each package of the code map since a moment, for the page of `variance view`. */

import { packageChanges } from '@variance-authority/help/tools';
import type { ViewLanded, ViewMap } from '@variance-authority/report/map';
import { messageOf } from '../config-values.js';
import type { MainlineRead } from './mainline-selected.js';
import { ownerSpelled } from './view-map-read.js';

/** The commits that landed on `line` since the day `from` falls on, over the packages of `map`; or why none were read. */
export function readLanded(root: string, line: MainlineRead, from: number, map: ViewMap): ViewLanded {
  if ('unread' in map) return { unread: map.unread };
  if ('unread' in line) return { unread: line.unread };
  const spelled = new Map(map.packages.map(({ directory }) => [ownerSpelled(directory), directory]));
  try {
    const { after, shallow, read, counted, changes } = packageChanges(root, line.ref, new Date(from).toISOString().slice(0, 10), [...spelled.keys()]);
    return { mainline: line.spoken, after, shallow, read, counted, commits: Object.fromEntries([...changes].map(([owner, commits]) => [spelled.get(owner)!, commits])) };
  } catch (error) {
    return { unread: messageOf(error) };
  }
}
