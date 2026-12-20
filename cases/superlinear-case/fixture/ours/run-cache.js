// Cut from packages/sense/src/test-selection/columns.ts at 165d3102a: `openWords` hands back a reader whose `at`
// reads through a cache of the last run, so each call is amortised O(1) however many rows came before.
export function openWords(words) {
  let run = { from: 0, to: 0, values: [] };
  const at = (index) => {
    if (index < run.from || index >= run.to) {
      const from = index - (index % 64);
      run = { from, to: Math.min(from + 64, words.length), values: words.slice(from, from + 64) };
    }
    return run.values[index - run.from];
  };
  return { at };
}

export function extents(words) {
  const reader = openWords(words);
  let total = 0;
  for (let index = 0; index < words.length; index += 1) total += reader.at(index);
  return total;
}
