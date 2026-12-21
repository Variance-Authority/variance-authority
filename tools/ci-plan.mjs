/**
 * CI's suite jobs, using the shard counts the CLI already computed. A recorded
 * selection runs when it fits `budget` (ms) or is no slower than the whole
 * suite: runners are the scarce thing, and a selection holds fewer of them. The
 * whole suite runs only when nothing prices the selection, or when the
 * selection misses the budget and the whole suite is predicted faster.
 */
export function suitePlan(suite, full, selected, budget) {
  const recorded = selected?.by === 'recorded' && full.by === 'recorded';
  const [mode, by] = recorded && (selected.wall <= budget || selected.wall <= full.wall) ? ['selected', selected] : ['whole', full];
  // One job is the shard `1/1`: every job reads the record priced here and records alone.
  return (by.shards >= 1 ? by.matrix : ['1/1']).map((shard) => ({ suite, mode, shard }));
}

/**
 * The jobs that run a pull request's unit files again on shared modules: the
 * mode of the recorded unit legs, in as many shards as they are and at most
 * two. The count is this pass's own, since a part is cut by the count it names.
 */
export function sharedPlan(legs) {
  const units = legs.filter((leg) => leg.suite === 'unit');
  const count = Math.min(units.length, 2);
  return units.slice(0, count).map(({ mode }, at) => ({ mode, shard: `${at + 1}/${count}` }));
}
