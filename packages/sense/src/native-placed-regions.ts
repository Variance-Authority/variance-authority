/** Recorded regions paired and placed through an edit, as the addon answers it (`native/src/placed_regions_napi.rs`). */

import type { HeldLines, Hunk } from './test-selection/placed.js';
import type { ExecutionBlock } from './test-selection/reverse.js';

/** A region of a record or of a cut, on its own lines. */
export type NativeRegionRow = Pick<ExecutionBlock, 'kind' | 'name' | 'path' | 'source' | 'startLine' | 'endLine'>;

/** Rows paired with regions, each by its place in its list: a pair is two places in turn, the row's first. */
export interface NativePairedRows {
  readonly pairs: readonly number[];
  readonly mismatched: readonly number[];
  readonly unplaced: readonly { readonly rows: readonly number[]; readonly candidates: readonly number[] }[];
}

/** Recorded regions in the text now, each by its place among those given; one the edit removed is absent. */
export interface NativeStandingRegions {
  readonly regions: readonly { readonly at: number; readonly lines?: HeldLines; readonly moved: boolean }[];
  readonly unsure: readonly { readonly at: number; readonly lines: readonly number[] }[];
  readonly why: string;
}

/** The addon's placement of recorded regions. */
export interface NativePlacedRegions {
  /** The source regions of `now` that `base` holds. */
  pairRegions?(base: readonly NativeRegionRow[], now: readonly NativeRegionRow[], hunks: readonly Hunk[]): NativePairedRows;
  /** Where each of `regions`, recorded of `file`, stands in `held`. */
  placeRecordedRegions?(file: string, regions: readonly NativeRegionRow[], held: string, hunks: readonly Hunk[]): NativeStandingRegions;
}
