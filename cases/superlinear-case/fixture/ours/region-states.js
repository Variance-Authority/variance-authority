// Cut from packages/sense/src/test-selection/session.ts at 165d3102a: `regionStates` sorts the regions and sweeps
// them once: n log n, which reads close to linear at every size a test hands it.
export function regionStates(regions) {
  const sorted = [...regions].sort((left, right) => left.start - right.start || right.end - left.end);
  const open = [];
  const states = [];
  for (const region of sorted) {
    while (open.length > 0 && open[open.length - 1].end < region.start) open.pop();
    states.push({ region, depth: open.length });
    open.push(region);
  }
  return states;
}
