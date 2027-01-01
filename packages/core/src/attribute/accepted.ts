// compass: variance-authority.comparison

import { cellsOf, connected, type ChangeMask } from './mask.js';

/** Three comparisons of four pictures of one size: the base and the drawing, when accepted and now. */
export interface AcceptedDifference {
  /** The base now against the drawing now: what the gate would ask about. */
  readonly shown: ChangeMask;
  /** The base against the drawing a person accepted over it. */
  readonly accepted: ChangeMask;
  /** How each side moved since: the base then and now, and the accepted drawing and this one. */
  readonly moved: readonly [base: ChangeMask, drawn: ChangeMask];
}

/**
 * Whether a person already accepted every region this comparison shows.
 *
 * A shown region and each accepted region it touches are judged as one, at the
 * cell size {@link isolateRegions} names a region by. It was accepted when
 * neither side has moved anywhere in it. What moved elsewhere is another
 * decision, and says nothing about this one.
 */
export function acceptedCovers({ shown, accepted, moved }: AcceptedDifference): boolean {
  const sized = [accepted, ...moved].every(({ width, height }) => width === shown.width && height === shown.height);
  if (!sized) return false;

  const asked = cellsOf([shown]).occupied;
  const changed = cellsOf(moved as readonly [ChangeMask, ChangeMask]).occupied;
  return connected(cellsOf([shown, accepted])).every(
    (region) => !region.some((cell) => asked[cell] !== 0) || !region.some((cell) => changed[cell] !== 0),
  );
}
