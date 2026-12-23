/** How far cases got into a range, as the addon answers it (`native/src/range_reach.rs`). */

import type { RangeState, Reach } from './test-selection/range-state.js';

/** The cases that called in, then whether one ran it in another text, a comment leaves it out, it ran on load, and a case stopped first: `undefined` when not recorded. */
type Crossed = readonly [called: number, overwritten: boolean, leftOut: boolean, loaded: boolean, stopped: boolean | undefined];

/** The addon's reach and state of a range. */
export interface NativeRangeReach {
  rangeReach?(...crossed: Crossed): Reach;
  rangeState?(...crossed: Crossed): RangeState | null;
}
