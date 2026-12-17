/**
 * The order a run starts its test files in: one rule for Vitest, Jest,
 * Playwright and `node:test`. Rstest has no sequencer to say it to.
 *
 * The times are of an earlier run on some other machine and the distances of the
 * source index held: either being wrong costs time and never a test.
 */

// compass: variance-authority.reach

import { longestFirst, priced } from '@variance-authority/core/shard';
import type { ChangeHops } from './change-hops.js';
import { recordedAt, untimedWhy } from './shard-placement.js';
import type { SuiteTimes } from './suite-selection.js';

export interface OrderAsked<T> {
  readonly times: SuiteTimes;
  /** The path the record and the index name a file by. */
  readonly path: (file: T) => string;
  /** Imports between each file and the change (`change-hops.ts`); where they could not be read, the files start in order of time alone and the line says why. */
  readonly hops?: ChangeHops;
  /** Whether the runner remembers the file failing last time. */
  readonly failed?: (file: T) => boolean;
}

/** The files in the order to start them, and the line that tells the run's reader. */
export interface RunOrder<T> {
  /** Each group handed in, in its order; as it came where the record times none of it. */
  readonly groups: readonly (readonly T[])[];
  /** What was decided and from what, for the run to say once. */
  readonly line: string;
}

/**
 * Each of `groups` in the order to start its files; a group is what the runner
 * keeps together, such as one project. A failed file goes first. Then three
 * tiers, a file the record does not time priced at the median of its group,
 * each longest first: what is at most one import from the change, what is two
 * away, and every other file. The near tiers fail early, and the slow files of
 * the last start in the middle of the run, so the short ones are what its tail
 * is made of.
 */
export function runOrder<T>(groups: readonly (readonly T[])[], { times, path, hops, failed }: OrderAsked<T>): RunOrder<T> {
  const none = { groups, line: `variance-authority: files start in the runner's own order; ${untimedWhy(times)}` };
  if ('unread' in times) return none;

  const away = typeof hops === 'function' ? hops : undefined;
  let timed = false;
  let near = false;
  const ordered = groups.map((files) => {
    const paths = files.map(path);
    const cost = priced(paths.map((key) => ({ key, costs: [times.times.get(key)] })));
    if (cost === undefined) return files;
    timed = true;
    const tiers: [T[], T[], T[], T[]] = [[], [], [], []];
    for (const at of longestFirst(paths, cost)) {
      const tier = failed?.(files[at]!) === true ? 0 : tierOf(away?.(paths[at]!));
      near ||= tier === 1 || tier === 2;
      tiers[tier].push(files[at]!);
    }
    return tiers.flat();
  });
  if (!timed) return none;

  const said = near
    ? 'one import from the change first, then two, then the rest, longest first in each'
    : 'longest first';
  const unsaid = near || hops === undefined
    ? ''
    : typeof hops === 'function' ? '; none is within two imports of the change' : `; how far each is from the change is not known: ${hops.unread}`;
  return { groups: ordered, line: `variance-authority: files start ${said}, by the times recorded at ${recordedAt(times)}${unsaid}` };
}

/** A test whose own source changed, at no hops, is as near as one that imports the change. */
function tierOf(hops: number | undefined): 1 | 2 | 3 {
  if (hops === undefined || hops > 2) return 3;
  return hops === 2 ? 2 : 1;
}
