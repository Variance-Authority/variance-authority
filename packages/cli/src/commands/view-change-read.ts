// compass: variance-authority.reach.relations
/** What this checkout changed since it left its mainline, by package of the code map, for the page of `variance view`. */

import { realpathSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { ViewChange, ViewMap } from '@variance-authority/report/map';
import { changedAndNew, packageOwner } from '@variance-authority/sense';
import { messageOf } from '../config-values.js';
import type { MainlineRead } from './mainline-selected.js';
import { topLevel } from './since.js';
import { ownerSpelled } from './view-map-read.js';

/** The change of the checkout at `root` over the packages of `map`, measured from `line`; or why there is none. */
export async function readChange(root: string, line: MainlineRead, map: ViewMap): Promise<ViewChange> {
  if ('unread' in map) return { unread: map.unread };
  if ('unread' in line) return { unread: line.unread };
  const { base, spoken: mainline } = line;
  if (base === undefined) return { unread: `this clone holds no commit that HEAD and ${mainline} share` };
  try {
    const top = (await topLevel(root)) ?? root;
    const here = realpathSync(root);
    // A file taken out of the index and left on disk is both deleted and untracked.
    const files = [...new Set(await changedAndNew(top, base, { movesApart: true }))].map((file) => relative(here, join(top, file)));
    const ownerOf = packageOwner(map.packages.map(({ directory }) => directory));
    // A file above `root` is changed, and in none of the map's packages: the owner would name the root one.
    const owners = files.map((file) => (file.startsWith('../') ? undefined : ownerOf(file)));
    const held = map.packages.map(({ directory }) => ({ directory, files: owners.filter((owner) => owner === ownerSpelled(directory)).length })).filter((one) => one.files > 0);
    return { base, mainline, files: files.length, outside: files.length - held.reduce((sum, one) => sum + one.files, 0), edited: held.map(({ directory }) => directory) };
  } catch (error) {
    return { unread: messageOf(error) };
  }
}
