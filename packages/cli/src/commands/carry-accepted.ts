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
import type { FindAccepted } from '@variance-authority/observe';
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

/** What one pull request accepted: each decision is the drawing, and what the base held when it was accepted. */
export interface AcceptedPairs {
  readonly find: FindAccepted;
  /** Replaces the whole decision, and what it was made over with it. `undefined` when the base had no baseline. */
  keep(key: BaselineKey, before: Raster | undefined, after: Raster): Promise<void>;
}

/** What the record of a baseline says when there was none, so an accept over nothing replaces one over a picture. */
const NO_BASELINE = 'no baseline';

/** That directory, for `accept` to write each decision to and a run to judge by. */
export async function acceptedPairs(config: Config, run: HostRun): Promise<AcceptedPairs | undefined> {
  const kept = apart(config, run);
  if (kept === undefined) return undefined;
  const { records: _apart, ...baselines } = kept.baselines;
  const at = (side: string): Promise<RasterStore> =>
    storeFor({ ...config, baselines: { ...baselines, root: join(kept.from, side) } });
  const [befores, afters] = await Promise.all([at('before'), at('after')]);

  return {
    find: async (key, identity) => {
      const after = (await afters.find(key, identity))?.raster;
      const before = after && (await befores.find(key, after.identity))?.raster;
      if (after === undefined || before === undefined) return undefined;
      return before.documentDigest === NO_BASELINE ? { after } : { before, after };
    },
    // Both under the drawing's identity, whatever painted the baseline: a picture is found by it.
    keep: async (key, before, after) => {
      const over = before ?? { documentDigest: NO_BASELINE, missingFonts: [] };
      await befores.put(key, { ...over, identity: after.identity });
      await afters.put(key, after);
    },
  };
}
