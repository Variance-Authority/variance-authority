// compass: variance-authority.reach
/**
 * The code map a mainline's publish carries beside its record, for a Tribunal
 * to draw: the map `variance index` keeps, and nothing a recording adds.
 */

import type { ShareEntry } from '@variance-authority/core/share';
import { encodeMap, MAP_ENTRY } from '@variance-authority/report/map';
import { committedAt } from '../share-lines.js';
import { indexUpToCheckout } from './source-graph.js';
import { headOf } from './suite-share.js';
import { viewMap } from './view-map-read.js';

/**
 * The map of the checkout at `root` as an entry of commit `at`; or why it is
 * not published: none was made, the checkout stands on another commit, or the
 * source moved since. None is made here, where a checkout nobody indexed would
 * be read whole.
 */
export async function mapEntryOf(
  root: string,
  at: { readonly commit: string; readonly head?: string },
): Promise<{ readonly entry: ShareEntry } | { readonly unpublished: string }> {
  const head = await headOf(root);
  if (head !== at.commit) return { unpublished: `this checkout is at ${head ?? 'no commit'}, and what is published is of ${at.commit}` };
  const behind = await indexUpToCheckout(root, true);
  if (behind !== undefined) return { unpublished: behind };
  const map = viewMap(root);
  if ('unread' in map) return { unpublished: map.unread };
  if (!map.current) return { unpublished: 'the source moved after it was made; `variance index` makes it again' };
  const committed = await committedAt(at.commit, root);
  if (committed === undefined) return { unpublished: `git does not say when ${at.commit} was committed` };
  return { entry: { name: MAP_ENTRY, ...at, bytes: encodeMap({ committed, map }) } };
}
