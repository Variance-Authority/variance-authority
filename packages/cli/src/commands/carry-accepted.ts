/**
 * What a pull request accepted, kept apart from the baselines its base saved.
 *
 * With baselines in the host cache, a pull request's run restores the newest
 * store its base saved. An accept on the pull request writes the accepted
 * subjects here too, one directory per project and pull request, and `carry`
 * saves that directory instead of the store. A later run lays it over the
 * restored store, so an accepted subject is compared with what was accepted
 * and every other subject with the base's newest baseline.
 *
 * Laid as files, not read through a second store: a lookup falls back from the
 * subject's own path to an old layout's and to another engine's, and two stores
 * asked in turn would answer with the first one's fallback over the second
 * one's own baseline.
 */

// compass: variance-authority.retention

import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import type { RasterStore } from '@variance-authority/raster';
import { createDurableStore, KEPT } from '@variance-authority/store/durable';
import type { Config } from '../config.js';
import { pullOf, type HostRun } from '../host-run.js';
import { projectSegment } from '../project-segment.js';

/** Where this run's pull request keeps what it accepted, or `undefined` when it keeps nothing apart. */
export function acceptedLayer(config: Config, run: HostRun): string | undefined {
  const pull = pullOf(run);
  if (pull === undefined || config.baselines?.kind !== 'directory' || config.baselines.carry !== 'actions-cache') return undefined;
  return join(dirname(config.report), 'accepted', projectSegment(config.project), `pr-${pull}`);
}

/** That directory as a store, for `accept` to write each accepted subject to. */
export async function acceptedStore(config: Config, run: HostRun): Promise<RasterStore | undefined> {
  const layer = acceptedLayer(config, run);
  const path = config.baselines?.kind === 'directory' ? config.baselines.path : undefined;
  return layer === undefined ? undefined : createDurableStore(layer, path === undefined ? {} : { path });
}

/**
 * Lay what the pull request accepted over the restored baselines, and answer
 * the store to read them with. Nothing accepted, nothing done.
 *
 * That store says whether it held anything before the accepts went in, so a
 * base whose baselines are gone still reads as empty.
 */
export async function layAccepted(store: RasterStore, config: Config, run: HostRun): Promise<RasterStore> {
  const layer = acceptedLayer(config, run);
  if (layer === undefined || config.baselines?.kind !== 'directory') return store;
  const { root, records = root } = config.baselines;

  let files: ReadonlySet<string>;
  try {
    // bound: the records and images of the subjects accepted on one pull request.
    const entries = await readdir(layer, { recursive: true, withFileTypes: true });
    // A title such as `package.json` makes a directory that ends like a record.
    files = new Set(entries.filter((entry) => entry.isFile()).map(({ parentPath, name }) => relative(layer, join(parentPath, name))));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return store;
    throw error;
  }
  const held = store.holdsAny?.();
  await held?.catch(() => undefined);
  const place = async (file: string, under: string): Promise<void> => {
    await mkdir(dirname(join(under, file)), { recursive: true });
    await copyFile(join(layer, file), join(under, file));
  };
  for (const record of files) {
    if (!record.endsWith('.json')) continue;
    const stem = record.slice(0, -'.json'.length);
    for (const as of KEPT) {
      const image = `${stem}.${as}`;
      // An accepted subject may have no image, or one in another format, and a
      // base's image left beside the accepted record would contradict it.
      if (files.has(image)) await place(image, root);
      else await rm(join(root, image), { force: true });
    }
    await place(record, records);
  }
  return held === undefined ? store : { ...store, holdsAny: () => held };
}
