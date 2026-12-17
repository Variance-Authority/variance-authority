// compass: variance-authority.reach.relations
/** How many commits changed each package of the code map since a moment, for the page of `variance view`. */

import { packageChanges } from '@variance-authority/help/tools';
import type { ViewLanded, ViewMap } from '@variance-authority/report/map';
import { messageOf } from '../config-values.js';

/** The commits on `HEAD`'s line since the day `from` falls on, over the packages of `map`; or why none were read. */
export function readLanded(root: string, from: number, map: ViewMap): ViewLanded {
  if ('unread' in map) return { unread: map.unread };
  // The map spells a package at the root as `.` or as nothing, and the owner of its files is `.`.
  const spelled = new Map(map.packages.map(({ directory }) => [directory === '' ? '.' : directory, directory]));
  try {
    const { after, shallow, read, counted, changes } = packageChanges(root, new Date(from).toISOString().slice(0, 10), [...spelled.keys()]);
    return { after, shallow, read, counted, commits: Object.fromEntries([...changes].map(([owner, commits]) => [spelled.get(owner)!, commits])) };
  } catch (error) {
    return { unread: messageOf(error) };
  }
}
