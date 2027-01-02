/**
 * What a pull request accepted, kept apart from the baselines its base saved.
 *
 * With baselines in the host cache, a pull request's run restores the newest
 * store its base saved. An accept on the pull request writes its decision here
 * and nowhere else, one directory per project and pull request, and `carry`
 * saves that directory instead of the store. It is never a baseline: a later
 * run compares every subject with the base's newest one, and asks this only
 * whether a person already accepted the difference it found.
 */

// compass: variance-authority.retention

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { digestFileName, digestValue, identityDigest, type Raster, type RenderIdentity } from '@variance-authority/core/format';
import type { AcceptedPair, FindAccepted } from '@variance-authority/observe';
import { rasterFrom, sidecarFrom, type BaselineKey } from '@variance-authority/raster';
import type { Config } from '../config.js';
import { pullOf, type HostRun } from '../host-run.js';
import { projectSegment } from '../project-segment.js';
import { settle } from '../settle.js';
import type { CliObservationRecord } from './run-report.js';

/** Where this run's pull request keeps what it accepted, or `undefined` when it keeps nothing apart. */
export function acceptedLayer(config: Config, run: HostRun): string | undefined {
  const pull = pullOf(run);
  const { baselines } = config;
  if (pull === undefined || baselines?.kind !== 'directory' || baselines.carry !== 'actions-cache') return undefined;
  return join(dirname(config.report), 'accepted', projectSegment(config.project), pull);
}

/** What one pull request accepted: each decision is the drawing, and what the base held when it was accepted. */
export interface AcceptedPairs {
  readonly find: FindAccepted;
  /** Replaces the whole decision, and what it was made over with it. `undefined` when the base had no baseline. */
  keep(key: BaselineKey, before: Raster | undefined, after: Raster): Promise<void>;
}

/** That directory, for `accept` to write each decision to and a run to judge by. */
export function acceptedPairs(config: Config, run: HostRun): AcceptedPairs | undefined {
  const layer = acceptedLayer(config, run);
  if (layer === undefined) return undefined;
  return {
    find: async (key, identity) => {
      const text = await readFile(fileOf(layer, key, identity), 'utf8').catch((cause: NodeJS.ErrnoException) => {
        if (cause.code === 'ENOENT') return undefined;
        throw cause;
      });
      return text === undefined ? undefined : decisionFrom(text);
    },
    keep: async (key, before, after) =>
      settle(fileOf(layer, key, after.identity), Buffer.from(JSON.stringify({ before: before ?? null, after }))),
  };
}

/** Why a pull request keeps no decision on a difference a rule absorbed: kept, it would pass once the rule is gone. */
export const NOBODY_ASKED = 'a rule absorbed its difference, so this pull request asks nobody about it and there is nothing to accept';

/** What an accept is made over: the baseline its run compared with, as the run left it. The store can hold another by now. */
export async function comparedBaseline(
  { verdict, images }: CliObservationRecord,
  read: (image: string) => Promise<Raster>,
): Promise<Raster | undefined> {
  if (verdict === 'new') return undefined;
  if (images?.baseline === undefined) {
    throw new Error('this run did not keep the baseline it compared with, so there is no difference to accept: run it again');
  }
  return await read(images.baseline);
}

/** One decision, one file: what it was made over can never be another decision's. A renderer that moved asks again. */
function fileOf(layer: string, { subject, label, project }: BaselineKey, identity: RenderIdentity): string {
  const named = digestValue({ subject, label: label ?? null, project: project ?? null, identity: identityDigest(identity) });
  return join(layer, `${digestFileName(named)}.json`);
}

/** A record as a decision, or nothing where either side cannot be read: an accept that cannot be judged asks again. */
function decisionFrom(text: string): AcceptedPair | undefined {
  let record: { readonly before?: unknown; readonly after?: unknown } | null;
  try {
    record = JSON.parse(text) as typeof record;
  } catch {
    return undefined;
  }
  if (record === null) return undefined;
  const { before, after } = record;
  const drawing = rasterFrom(after) ?? sidecarFrom(after);
  if (drawing === null) return undefined;
  if (before === null) return { after: drawing };
  const base = rasterFrom(before) ?? sidecarFrom(before);
  return base === null ? undefined : { before: base, after: drawing };
}
