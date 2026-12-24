// compass: variance-authority.reach
import { native, nativeRefusal } from '../addon.js';
import type { Hunk } from './placed.js';
import type { ExecutionBlock, ExecutionModule } from './reverse.js';

/** Rows of one kind, name and branch whose own region the edit does not say, and the regions on their lines that may be one of them. */
interface Unplaced {
  readonly rows: readonly ExecutionBlock[];
  readonly candidates: readonly ExecutionBlock[];
}

/** Rows paired with regions through the diff, and the rows and regions it cannot pair and does not say are gone or new. */
export interface Paired {
  readonly pairs: readonly (readonly [ExecutionBlock, ExecutionBlock])[];
  /** Each row with the region it landed on, which it is not paired with. */
  readonly mismatched: readonly (readonly [ExecutionBlock, ExecutionBlock])[];
  /** Rows an edit touched, or wrote against, and left without a certain region now, with the regions that may be one of them: neither gone nor written. */
  readonly unplaced: readonly Unplaced[];
}

/**
 * The source regions both records hold, each with its row at the base, paired
 * through the diff between the two texts. Neither an address, which counts
 * siblings of one name, nor the cases can say which sibling an edit wrote. The
 * addon owns the rule (`native/src/paired_regions.rs`).
 */
export function matchedThrough(
  base: ExecutionModule,
  now: ExecutionModule,
  hunks: readonly Hunk[],
): Paired {
  const pair = native()?.pairRegions;
  if (pair === undefined) throw new Error(`pairing regions through an edit requires the Sense native addon: ${nativeRefusal() ?? 'the loaded addon has no `pairRegions`'}`);
  const found = pair(base.blocks, now.blocks, hunks);
  const both = (flat: readonly number[]) => Array.from({ length: flat.length / 2 }, (_, at) => [base.blocks[flat[2 * at]!]!, now.blocks[flat[2 * at + 1]!]!] as const);
  return {
    pairs: both(found.pairs),
    mismatched: both(found.mismatched),
    unplaced: found.unplaced.map(({ rows, candidates }) => ({ rows: rows.map((at) => base.blocks[at]!), candidates: candidates.map((at) => now.blocks[at]!) })),
  };
}
