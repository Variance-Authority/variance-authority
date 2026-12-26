/**
 * CI's suite jobs, using the shard counts the CLI already computed. A pull
 * request runs its selection, whatever prices it: with no recording, the
 * selection is what imports reach, in the shards an unrecorded suite is
 * configured for. The whole suite runs only where no selection was asked for.
 */
export function suitePlan(suite, full, selected) {
  const [mode, by] = selected === undefined ? ['whole', full] : ['selected', selected];
  // One job is the shard `1/1`: every job reads the record priced here and records alone.
  return (by.shards >= 1 ? by.matrix : ['1/1']).map((shard) => ({ suite, mode, shard }));
}
