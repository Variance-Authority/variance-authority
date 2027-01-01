// compass: variance-authority.adjudication

import { excludedBoxes, subtractRegions, type ExcludedBox, type Subtraction } from '@variance-authority/core/attribute';
import type { Raster } from '@variance-authority/core/format';
import { compareRasters } from '@variance-authority/png';
import type { RasterComparison } from '@variance-authority/raster';
import { reshaped } from './because.js';
import type { CompareInputs } from './observation.js';

/** What differs between two pictures, and what is left of it outside the places the project ignores. */
export interface PictureDifference {
  readonly comparison: RasterComparison;
  readonly boxes: readonly ExcludedBox[];
  /** The comparison's mask without what fell inside `boxes`, and what that cost. */
  readonly subtraction: Subtraction;
  /** Whether the image changed size or its rows moved: the alignment keeps a shift out of the mask and says so here. */
  readonly reshaped: boolean;
}

/**
 * Compare two pictures as the gate does.
 *
 * The one place that question is answered: a verdict rests on it, and so does
 * whether an accept still holds.
 *
 * Excluded subtrees travel *on the snapshot*, so the raster tier needs no
 * configuration of its own to honour them: the same declaration that dropped
 * the semantic deltas arrives here as boxes, resolved against the tree that was
 * actually rendered. Two configurations would be two chances to disagree about
 * what the subject is (spec 0024).
 */
export async function differenceBetween(
  before: Raster,
  after: Raster,
  { snapshot, compare, decoder, steps, keep }: CompareInputs,
): Promise<PictureDifference> {
  const comparison = await compareRasters(before, after, {
    ...compare,
    ...(decoder === undefined ? {} : { decoder }),
    ...(steps === undefined ? {} : { steps }),
    ...(keep === undefined ? {} : { keep }),
  });
  const boxes = snapshot === undefined ? [] : excludedBoxes(snapshot, { scale: after.identity.deviceScaleFactor });
  return { comparison, boxes, subtraction: subtractRegions(comparison.mask, boxes), reshaped: reshaped(comparison) };
}
