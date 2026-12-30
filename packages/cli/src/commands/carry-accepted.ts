/**
 * What a pull request accepted, kept apart from the baselines its base saved.
 *
 * With baselines in the host cache, a pull request's run restores the newest
 * store its base saved. An accept on the pull request writes the accepted
 * subjects here too, one directory per project and pull request, and `carry`
 * saves that directory instead of the store. A later run lays it over the
 * restored store, so an accepted subject is compared with what was accepted
 * and every other subject with the base's newest baseline.
 */

// compass: variance-authority.retention

import { dirname, join } from 'node:path';
import type { RasterStore } from '@variance-authority/raster';
import { layBaselines, type Laid } from '@variance-authority/store/durable';
import type { Config } from '../config.js';
import { said } from '../here.js';
import { pullOf, type HostRun } from '../host-run.js';
import { projectSegment } from '../project-segment.js';
import { storeFor } from './resources.js';

/** Where this run's pull request keeps what it accepted, or `undefined` when it keeps nothing apart. */
export function acceptedLayer(config: Config, run: HostRun): string | undefined {
  const pull = pullOf(run);
  if (pull === undefined || config.baselines?.kind !== 'directory' || config.baselines.carry !== 'actions-cache') return undefined;
  return join(dirname(config.report), 'accepted', projectSegment(config.project), pull);
}

/** That directory as a store, for `accept` to write each accepted subject to. */
export async function acceptedStore(config: Config, run: HostRun): Promise<RasterStore | undefined> {
  const layer = acceptedLayer(config, run);
  if (layer === undefined || config.baselines?.kind !== 'directory') return undefined;
  const { records: _apart, ...baselines } = config.baselines;
  return storeFor({ ...config, baselines: { ...baselines, root: layer } });
}

/** Lay what the pull request accepted over the restored baselines, or answer `undefined` when it accepted nothing. */
export async function layAccepted(config: Config, run: HostRun): Promise<Laid | undefined> {
  const layer = acceptedLayer(config, run);
  if (layer === undefined || config.baselines?.kind !== 'directory') return undefined;
  return layBaselines(layer, config.baselines.root, config.baselines.records);
}

/** The line a run prints about it, or nothing. */
export function laidLine(laid: Laid | undefined, config: Config, run: HostRun): string {
  if (laid === undefined || laid.laid === 0) return '';
  const what = laid.laid === 1 ? '1 baseline' : `${laid.laid} baselines`;
  return `${what} accepted on this pull request, laid over the restored ones from ${said(acceptedLayer(config, run)!)}\n`;
}
