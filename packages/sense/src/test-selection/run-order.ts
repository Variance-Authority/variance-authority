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

export interface OrderAsked {
  readonly times: SuiteTimes;
  /** Imports between each file and the change (`change-hops.ts`); where they could not be read, the files start in order of time alone and the line says why. */
  readonly hops?: ChangeHops;
  /** Whether the runner remembers the file at this position failing. */
  readonly failed?: (at: number) => boolean;
}

/** The order to start a run's files in, and the line that tells its reader. */
export interface RunOrder {
  /** Positions in the order to start them; absent when the runner's own order stands. */
  readonly order?: readonly number[];
  /** What was decided and from what, for the run to say once. */
  readonly line: string;
}

/**
 * The positions of `files` in the order to start them, or none when the record
 * times none of them. A failed file goes first. Then three tiers, a file the
 * record does not time priced at the median of the rest, each longest first: what is at most one import from
 * the change, what is two away, and every other file. The near tiers fail
 * early, and the slow files of the last start in the middle of the run, so the
 * short ones are what its tail is made of.
 */
export function runOrder(files: readonly string[], asked: OrderAsked): RunOrder {
  const recorded = asked.times;
  const cost = 'unread' in recorded ? undefined : priced(files.map((key) => ({ key, costs: [recorded.times.get(key)] })));
  if (cost === undefined || 'unread' in recorded) {
    return { line: `variance-authority: files start in the runner's own order; ${untimedWhy(recorded)}` };
  }
  const line = (said: string) => `variance-authority: files start ${said}, by the times recorded at ${recordedAt(recorded)}`;

  const longest = longestFirst(files, cost);
  const failed = longest.filter((at) => asked.failed?.(at) === true);
  const leading = new Set(failed);
  const rest = longest.filter((at) => !leading.has(at));
  const tiers: [number[], number[], number[]] = [[], [], []];
  const { hops } = asked;
  const away = typeof hops === 'function' ? hops : undefined;
  for (const at of rest) tiers[tierOf(away?.(files[at]!))].push(at);
  const near = tiers[0].length + tiers[1].length > 0;
  return {
    order: [...failed, ...tiers.flat()],
    line: near
      ? line('one import from the change first, then two, then the rest, longest first in each')
      : `${line('longest first')}${hops === undefined ? '' : typeof hops === 'function' ? '; none is within two imports of the change' : `; how far each is from the change is not known: ${hops.unread}`}`,
  };
}

/** A test whose own source changed, at no hops, is as near as one that imports the change. */
function tierOf(hops: number | undefined): 0 | 1 | 2 {
  if (hops === undefined || hops > 2) return 2;
  return hops === 2 ? 1 : 0;
}

/** The one line a run of several projects says: the first that was ordered, else why none was. */
export function lineOf(given: readonly RunOrder[]): { readonly line?: string } {
  const said = given.find(({ order }) => order !== undefined) ?? given[0];
  return said === undefined ? {} : { line: said.line };
}
