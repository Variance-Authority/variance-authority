// Cut from packages/sense/src/test-selection/__fixtures__/carry-histories.ts at 165d3102a: `generated` plays a
// history whose length is capped by a shrink budget, so the calls per run take a few values whatever is asked.
const BUDGET = 8;
function from(step, at) {
  return { step, at };
}

export function generated(asked) {
  const length = Math.min(asked, BUDGET);
  return Array.from({ length }, (_, at) => from(at % 3, at));
}
