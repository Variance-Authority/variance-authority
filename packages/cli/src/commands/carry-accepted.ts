/**
 * What a pull request accepted, kept apart from the baselines its base saved.
 *
 * With baselines in the host cache, a pull request's run restores the newest
 * store its base saved. An accept on the pull request writes the accepted
 * pictures here and nowhere else, one directory per project and pull request,
 * and `carry` saves that directory instead of the store. They are never a
 * baseline: a later run compares every subject with the base's newest one, and
 * asks these only whether a person already accepted the difference it found.
 */

// compass: variance-authority.retention

import { dirname, join } from 'node:path';
import type { Raster } from '@variance-authority/core/format';
import { againstAccepted, type CompareInputs, type Observation } from '@variance-authority/observe';
import type { BaselineKey, RasterStore } from '@variance-authority/raster';
import type { Config } from '../config.js';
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

/** The two pictures of each decision: what the base held then, and the drawing a person accepted over it. */
export interface AcceptedPairs {
  readonly before: RasterStore;
  readonly after: RasterStore;
}

/** That directory as stores, for `accept` to write each decision to and a run to judge by. */
export async function acceptedPairs(config: Config, run: HostRun): Promise<AcceptedPairs | undefined> {
  const kept = apart(config, run);
  if (kept === undefined) return undefined;
  const { records: _apart, ...baselines } = kept.baselines;
  const at = (side: string): Promise<RasterStore> =>
    storeFor({ ...config, baselines: { ...baselines, root: join(kept.from, side) } });
  const [before, after] = await Promise.all([at('before'), at('after')]);
  return { before, after };
}

/** Answer a difference with what this pull request accepted for the subject, when it accepted anything. */
export async function judgedByAccepted(
  observation: Observation,
  key: BaselineKey,
  drawn: Raster | null,
  { store, accepted }: { readonly store: RasterStore; readonly accepted?: AcceptedPairs },
  options: CompareInputs,
): Promise<Observation> {
  if (accepted === undefined || drawn === null) return observation;
  if (observation.verdict !== 'changed' && observation.verdict !== 'new') return observation;
  const after = (await accepted.after.find(key, drawn.identity))?.raster;
  if (after === undefined) return observation;
  const [before, base] = await Promise.all([accepted.before.find(key, drawn.identity), store.find(key, drawn.identity)]);
  const pair = before === null ? { after } : { before: before.raster, after };
  return againstAccepted(observation, pair, { before: base?.raster ?? null, after: drawn }, options);
}
