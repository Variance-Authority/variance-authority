// compass: variance-authority.reach
import { readCommitRuns } from './commit-runs.js';
import type { ExecutionTest } from './reverse.js';
import { lastRunsOf, testPlaces, type TestPlace } from './test-places.js';

/** Match a suite's placed tests to stories from the snapshot the reader opened. Older or mismatched records say nothing of locality. */
export async function storyPlaces(
  snapshot: string,
  digest: string,
  commit: string | undefined,
  tests: readonly string[],
): Promise<ReadonlyMap<string, TestPlace> | undefined> {
  const runs = await readCommitRuns(snapshot).catch(() => undefined);
  return runs?.storySnapshot === digest ? testPlaces({ commit, runs, tests }).places : undefined;
}

/** The one cycle a story can answer for, after allowing for later partial runs with unknown case membership. */
export function storyRunFor(place: TestPlace | undefined, test: Pick<ExecutionTest, 'id' | 'file' | 'name'>): string | undefined {
  if (place === undefined) return undefined;
  const { runs } = lastRunsOf(place, test.file, [test])[0]!;
  if (runs.length !== 1) return undefined;

  const run = runs[0]!;
  const parts = place.partly ?? [];
  const later = parts.slice(parts.indexOf(run) + 1);
  // An empty case list keeps the old case rows without saying which cases ran, even if this landing taped other files.
  if (later.some((part) => (part.cases?.[test.file]?.length ?? 0) === 0)) return undefined;
  return run.storyRun;
}
