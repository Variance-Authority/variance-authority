// Cut from packages/sense/src/test-selection/__fixtures__/carry-contract.ts at 165d3102a (before #2732):
// `namer` finds each block's region by `findIndex`, and `labelOf` builds a map of every region and filters
// every region again for each block: R blocks cost R² steps.
export function labelOf(regions, at) {
  const ordinal = regions[at].ordinal;
  const byOrdinal = new Map(regions.map((region) => [region.ordinal, region]));
  const inside = (region) => {
    for (let owner = region.owner; owner !== undefined; owner = byOrdinal.get(owner)?.owner) if (owner === ordinal) return true;
    return false;
  };
  const nested = regions.filter(inside).flatMap((region) => region.labels);
  return regions[at].labels.find((label) => !nested.includes(label));
}

export function namer(regions) {
  return (block) => {
    const at = regions.findIndex((region) => region.startLine === block.startLine && region.endLine === block.endLine);
    return (at < 0 ? undefined : labelOf(regions, at)) ?? `${block.startLine}-${block.endLine}`;
  };
}

export function held(regions) {
  const name = namer(regions);
  const put = new Map();
  for (const block of regions) put.set(name(block), block);
  return put;
}
