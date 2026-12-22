// compass: variance-authority.reach
/**
 * The code map a mainline's publish carries beside its record, for a Tribunal
 * to draw: the map `variance index` keeps, and nothing a recording adds.
 */

import { basename } from 'node:path';
import type { ShareEntry, ShareLine } from '@variance-authority/core/share';
import { encodeMap, MAP_ENTRY } from '@variance-authority/report/map';
import { readPublishedNames } from '@variance-authority/sense/published';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { workingTreeChanges } from '@variance-authority/sense/checkout';
import type { ShareConfig } from '../config-share.js';
import { messageOf } from '../config-values.js';
import { committedAt, gitIn } from '../merge-spelling.js';
import { headOf } from '../share-lines.js';
import { indexUpToCheckout } from './source-graph.js';
import { viewMap } from './view-map-read.js';

/** The map's entry, or why it is left out; nothing on a line that carries no map. */
export interface MapBeside {
  readonly entry?: ShareEntry;
  readonly unpublished?: string;
}

/**
 * What a publish to `line` carries of the map. Only a mainline's does, and only
 * over HTTP, the one share a Tribunal holds and so the one whose map is drawn.
 * What fails in the map is said beside the record, which publishes without it.
 */
export async function mapBeside(
  share: ShareConfig | undefined,
  line: ShareLine,
  root: string,
  at: { readonly commit: string; readonly head?: string },
): Promise<MapBeside> {
  if (share?.kind !== 'http' || line.kind !== 'mainline') return {};
  const map = await mapEntryOf(root, at).catch((error: unknown) => ({ unpublished: messageOf(error) }));
  return 'entry' in map ? map : { unpublished: `the map: ${map.unpublished}` };
}

/**
 * The map of the checkout at `root` as an entry of commit `at`; or why it is
 * not published: none was made, the checkout stands on another commit, or the
 * source moved since. None is made here, where a checkout nobody indexed would
 * be read whole.
 */
async function mapEntryOf(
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
  const git = gitIn(root, {});
  const edited = await editedUnder(root, (await git(['rev-parse', '--show-prefix'])).stdout.trim());
  if (edited !== undefined) return { unpublished: edited };
  const committed = await committedAt(git, at.commit);
  return { entry: { name: MAP_ENTRY, ...at, bytes: encodeMap({ committed, map }) } };
}

/**
 * Why the map may not be of `HEAD`, though it is of the checkout: a file it is
 * made from, or a manifest, that the working tree holds otherwise or no longer
 * holds. A file the index has no name for, such as a report the job wrote, is
 * in no map.
 */
async function editedUnder(root: string, prefix: string): Promise<string | undefined> {
  const changes = await workingTreeChanges(root, prefix);
  if (changes === undefined) return 'git could not say whether the source is the commit\'s';
  const { names } = await readPublishedNames(sourceIndexPath(root), changes.changed);
  const file = changes.changed.find((one) => names.has(one) || basename(one) === 'package.json') ?? changes.gone[0];
  return file === undefined ? undefined : `${file} differs from the commit published, so the map may not be of it`;
}
