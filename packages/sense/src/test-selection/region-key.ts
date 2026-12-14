// compass: variance-authority.reach
/** The name a walk gives a region, which a kept verdict and a folder's row both key by. A decision. */

/** A region as a walk names it, apart from the ordinal the walk gave it. */
export interface Region {
  readonly kind: string;
  readonly name: string;
  readonly path: string;
  /** The region spans text of its own, as `CoverageBlock.source` records it. */
  readonly source: boolean;
}

/** What names a region in a walk: two that claim text apart are not one region. */
export function regionKey(region: Region): string {
  return `${region.kind}\0${region.name}\0${region.path}\0${region.source ? 1 : 0}`;
}
