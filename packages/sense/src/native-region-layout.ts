/** One module's regions laid by line, as the addon answers them (`native/src/region_layout_napi.rs`). */

import type { RegionLines } from './test-selection/region-layout.js';

/** One module's regions held for the lines asked of them. */
export interface NativeRegionLayoutHeld {
  chargeRange(start: number, end: number): { readonly rows: readonly number[]; readonly held: boolean };
  /** Where the test stands on `line`, by row: refused of regions that do not say whether each was entered. */
  ranOn(line: number): {
    /** The first innermost region that was entered. */
    readonly entered?: number | null;
    /** An innermost one that was not, on the lines of the functions that are all that was. */
    readonly unowned?: number | null;
    /** The widest one that was not. */
    readonly passed?: number | null;
    /** Whether the rest of a line passed by ran. */
    readonly partly: boolean;
  };
  inside(start: number, end: number): boolean;
}

/** The addon's region layout. */
export interface NativeRegionLayout {
  RegionLayout?: new (regions: readonly RegionLines[]) => NativeRegionLayoutHeld;
}
