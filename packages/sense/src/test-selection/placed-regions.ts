// compass: variance-authority.reach
import { native, nativeRefusal } from '../addon.js';
import type { HeldLines, Placement } from './placed.js';
import type { ExecutionBlock, ExecutionModule } from './reverse.js';

/** Where a recorded region stands: no `lines` when the held text does not say which are its own. */
export interface PlacedRegion {
  readonly lines?: HeldLines;
  /** An edit touched it, or wrote lines it holds now. */
  readonly moved: boolean;
}

/** The recorded regions in the held text. */
export interface PlacedRegions {
  /** Where each stands; one the edit removed is absent. */
  readonly regions: ReadonlyMap<ExecutionBlock, PlacedRegion>;
  /** By region, the held lines where it stood that are not known to be any region's now. */
  readonly unsure: ReadonlyMap<ExecutionBlock, readonly number[]>;
  /** Why the run of a line of `unsure`, or of a region without lines, is not known. Absent when no edit was read, so there is neither. */
  readonly why?: string;
}

/**
 * Where each recorded region of `module` stands in the held text. One the edit
 * removed is absent; one whose own lines are not known has no `lines`, because
 * any given would credit its cases to code they never ran. The addon owns the
 * rule (`native/src/placed_regions.rs`), and `ask uses` places by the same one.
 */
export function placeRegions(
  module: ExecutionModule,
  placement: Pick<Placement, 'place' | 'edit'>,
): PlacedRegions {
  const { edit } = placement;
  if (edit === undefined || edit.hunks.length === 0) {
    return { unsure: new Map(), regions: new Map(module.blocks.flatMap((block) => {
      const now = placement.place(block);
      return now === undefined ? [] : [[block, now] as const];
    })) };
  }
  const place = native()?.placeRecordedRegions;
  if (place === undefined) throw new Error(`placing recorded regions requires the Sense native addon: ${nativeRefusal() ?? 'the loaded addon has no `placeRecordedRegions`'}`);
  const found = place(module.file, module.blocks, edit.held, edit.hunks);
  return {
    regions: new Map(found.regions.map(({ at, lines, moved }) => [module.blocks[at]!, { ...(lines === undefined ? {} : { lines }), moved }])),
    unsure: new Map(found.unsure.map(({ at, lines }) => [module.blocks[at]!, lines])),
    why: found.why,
  };
}
