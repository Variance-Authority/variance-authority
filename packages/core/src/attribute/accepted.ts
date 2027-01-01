// compass: variance-authority.comparison

import { cellsOf, cellSize, connected, type ChangeMask } from './mask.js';

/** Comparisons among four pictures of one size: the base and the drawing, when accepted and now. */
export interface AcceptedDifference {
  /** The base now against the drawing now: what the gate would ask about. */
  readonly shown: ChangeMask;
  /** The base against the drawing a person accepted over it. */
  readonly accepted: ChangeMask;
  /** How the base, and how the drawing, moved since. A side that did not move is left out. */
  readonly moved: readonly ChangeMask[];
}

/**
 * Whether everything shown is what was accepted, judged by region: one passes
 * when it holds an accepted place and nothing that moved since. A place nobody
 * accepted is asked about even where neither side moved, because two drifts too
 * small to report can add up to one that is. Masks of different sizes cover
 * nothing: no place in one is a place in the other.
 */
export function acceptedCovers({ shown, accepted, moved }: AcceptedDifference, configured?: number): boolean {
  const masks = [shown, accepted, ...moved];
  if (!masks.every(({ width, height }) => width === shown.width && height === shown.height)) return false;

  const cell = cellSize(configured);
  const [asked, agreed, ...changed] = masks.map((mask) => cellsOf([mask], cell).occupied);
  const holds = (region: readonly number[], occupied: Uint8Array): boolean => region.some((at) => occupied[at] !== 0);
  return connected(cellsOf([shown, accepted], cell)).every(
    (region) => !holds(region, asked!) || (holds(region, agreed!) && !changed.some((side) => holds(region, side))),
  );
}
