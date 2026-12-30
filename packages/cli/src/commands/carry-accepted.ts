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

type Directory = Extract<NonNullable<Config['baselines']>, { kind: 'directory' }>;

function apart(config: Config, run: HostRun): { readonly from: string; readonly baselines: Directory } | undefined {
  const pull = pullOf(run);
  const { baselines } = config;
  if (pull === undefined || baselines?.kind !== 'directory' || baselines.carry !== 'actions-cache') return undefined;
  return { from: join(dirname(config.report), 'accepted', projectSegment(config.project), pull), baselines };
}

/** Where this run's pull request keeps what it accepted, or `undefined` when it keeps nothing apart. */
export function acceptedLayer(config: Config, run: HostRun): string | undefined {
  return apart(config, run)?.from;
}

/** That directory as a store, for `accept` to write each accepted subject to. */
export async function acceptedStore(config: Config, run: HostRun): Promise<RasterStore | undefined> {
  const kept = apart(config, run);
  if (kept === undefined) return undefined;
  const { records: _apart, ...baselines } = kept.baselines;
  return storeFor({ ...config, baselines: { ...baselines, root: kept.from } });
}

/** What was laid, and the directory it came from. */
export interface LaidAccepted extends Laid {
  readonly from: string;
}

/** Lay what the pull request accepted over the restored baselines, or answer `undefined` when it accepted nothing. */
export async function layAccepted(config: Config, run: HostRun): Promise<LaidAccepted | undefined> {
  const kept = apart(config, run);
  const laid = kept === undefined ? undefined : await layBaselines(kept.from, kept.baselines.root, kept.baselines.records);
  return laid === undefined ? undefined : { ...laid, from: kept!.from };
}

/** The line a run prints about it, or nothing. */
export function laidLine(accepted: LaidAccepted | undefined): string {
  if (accepted === undefined || accepted.laid === 0) return '';
  const what = accepted.laid === 1 ? '1 baseline' : `${accepted.laid} baselines`;
  return `${what} accepted on this pull request, laid over the restored ones from ${said(accepted.from)}\n`;
}
