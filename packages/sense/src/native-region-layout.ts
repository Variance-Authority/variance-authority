/** One module's regions laid by line, as the addon answers them (`native/src/region_layout_napi.rs`). */

import type { RegionLines } from './test-selection/region-layout.js';

/** One module's regions held for the lines asked of them. */
export interface NativeRegionLayoutHeld {
  chargeRange(start: number, end: number): { readonly rows: readonly number[]; readonly held: boolean };
  holding(line: number): readonly number[];
  inside(start: number, end: number): boolean;
}

/** The addon's region layout. */
export interface NativeRegionLayout {
  RegionLayout?: new (regions: readonly RegionLines[]) => NativeRegionLayoutHeld;
}
