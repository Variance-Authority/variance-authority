/**
 * One module's recorded regions laid once by line, for every range asked of
 * them. The addon owns the rule (`native/src/region_layout.rs`), which the
 * journeys reader and the covering view ask too.
 */

// compass: variance-authority.reach

import { native, nativeRefusal } from '../addon.js';
import type { NativeRegionLayoutHeld } from '../native-region-layout.js';

/** The lines and kind of one recorded region, as a journey file's block spells them. */
export interface RegionLines {
  readonly kind: string;
  /** The first line, or `NO_LINE` for a region the transform wrote without an origin. */
  readonly startLine: number;
  readonly endLine: number;
  readonly source: boolean;
}

/** A region of a module one test entered, as a question of what ran on a line reads it. */
export interface RanLines extends RegionLines {
  /** The function it is written in, when one is recorded. */
  readonly function: string | undefined;
  readonly entered: boolean;
}

/** The regions of one module, by their place in `regions`. */
export function regionLayout(regions: readonly RegionLines[]): NativeRegionLayoutHeld {
  const Laid = native()?.RegionLayout;
  if (Laid === undefined) throw new Error(`placing a line in its regions requires the Sense native addon: ${nativeRefusal() ?? 'the loaded addon has no `RegionLayout`'}`);
  return new Laid(regions);
}
