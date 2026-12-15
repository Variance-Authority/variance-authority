// compass: variance-authority.reach
import { readStoryRuns } from './commit-runs.js';
import { testPlaces, type TestPlace } from './test-places.js';

/** Match a suite's placed tests to stories from the snapshot the reader opened. Older or mismatched records say nothing of locality. */
export async function storyPlaces(
  snapshot: string,
  digest: string,
  commit: string | undefined,
  tests: readonly string[],
): Promise<ReadonlyMap<string, TestPlace> | undefined> {
  const runs = await readStoryRuns(snapshot);
  return runs?.storySnapshot === digest ? testPlaces({ commit, runs, tests }).places : undefined;
}
