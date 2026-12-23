/** One module's regions laid by line, as the addon answers them (`native/src/region_layout_napi.rs`). */

import type { RegionLines } from './test-selection/region-layout.js';

/** One module's regions held for the lines asked of them. */
export interface NativeRegionLayoutHeld {
  chargeRange(start: number, end: number): { readonly rows: readonly number[]; readonly held: boolean };
  /** The innermost rows holding `line`, and the widest one holding it that was not entered. */
  ranOn(line: number): { readonly innermost: readonly number[]; readonly passed?: number | null };
  inside(start: number, end: number): boolean;
}

/** The addon's region layout. */
export interface NativeRegionLayout {
  RegionLayout?: new (regions: readonly RegionLines[]) => NativeRegionLayoutHeld;
}
