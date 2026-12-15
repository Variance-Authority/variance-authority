// compass: variance-authority.reach
import { heldCommitRuns } from './commit-runs.js';
import type { ExecutionTest } from './reverse.js';
import { lastRunsOf, testPlaces, type TestPlace } from './test-places.js';

/** Match a suite's placed tests to stories from the snapshot the reader opened. Older or mismatched records say nothing of locality. */
export async function storyPlaces(
  snapshot: string,
  digest: string,
  commit: string | undefined,
  tests: readonly string[],
): Promise<ReadonlyMap<string, TestPlace> | undefined> {
  const runs = await heldCommitRuns(snapshot, null);
  return runs?.storySnapshot === digest ? testPlaces({ commit, runs, tests }).places : undefined;
}

/** The one cycle a story can answer for, after allowing for later partial runs with unknown case membership. */
export function storyRunFor(place: TestPlace | undefined, test: Pick<ExecutionTest, 'id' | 'file' | 'name'>): string | undefined {
  if (place === undefined) return undefined;
  const { runs } = lastRunsOf(place, test.file, [test])[0]!;
  const run = runs[0]!;
  const parts = place.partly ?? [];
  const later = parts.slice(parts.indexOf(run) + 1);
  // lastRunsOf puts the case's run first. A later partial run without a case list, or with an empty list, could have run it.
  if (later.some((part) => (part.cases?.[test.file]?.length ?? 0) === 0)) return undefined;
  return run.storyRun;
}
