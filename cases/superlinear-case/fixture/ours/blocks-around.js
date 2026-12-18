// Cut from packages/sense/src/test-selection/blocks-around.ts at 165d3102a (before #2729): `blocksAround`
// calls `chargeLine` once per line of the range, and each call scans every block of the module: lines × blocks.
function chargeLine(blocks, line, found) {
  const around = [];
  for (let block = 0; block < blocks.length; block += 1) {
    const { start, end } = blocks[block];
    if (start > line || end < line) continue;
    around.push(block);
  }
  if (around.length === 0) return false;
  around.sort((left, right) => blocks[left].end - blocks[left].start - (blocks[right].end - blocks[right].start));
  for (const block of around) found.add(block);
  return true;
}

export function blocksAround(blocks, range) {
  const found = new Set();
  for (let line = range.start; line <= range.end; line += 1) {
    if (!chargeLine(blocks, line, found)) return [...blocks.keys()];
  }
  return [...found];
}

// Cut from packages/sense/src/test-selection/charging.ts at 165d3102a: `chargeLines` reads the module's blocks
// through a view whose `all` is memoised. The verification marked this edge; it is linear.
const views = new WeakMap();
function all(module) {
  let held = views.get(module);
  if (held === undefined) views.set(module, (held = module.blocks.map((block) => ({ ...block }))));
  return held;
}

export function chargeLines(module, ranges) {
  const charged = [];
  for (const range of ranges) charged.push(blocksAround(all(module), range));
  return charged;
}
