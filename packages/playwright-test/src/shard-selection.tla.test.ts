import type { FullConfig, Suite, TestRun } from '@playwright/test/reporter';
import { expect, vi } from 'vitest';
import { distinct, replays } from '../../../tools/tla-replay.js';
import cases from '../../cli/src/commands/__fixtures__/shard-selection.cases.json' with { type: 'json' };
import { playShards } from '../../cli/src/commands/shard-selection.fixture.js';
import ExecutionReporter from './reporter.js';
import readSelection from './selection-setup.js';
import { selectingFiles } from './with-test-selection.js';

vi.mock('ci-info', () => ({ isCI: false }));

/** One project holding `files`, as Playwright hands `preprocess` a run it collected. */
function collected(files: readonly string[]): Suite {
  const suites = files.map((file) => ({ type: 'file', title: file, location: { file, line: 0, column: 0 }, suites: [] }));
  const allTests = () => files.map((file) => ({ location: { file } }));
  const project = { type: 'project', title: 'chromium', project: () => ({ name: 'chromium', dependencies: [] }), suites, allTests, entries: () => suites };
  return { type: 'root', title: '', suites: [project], allTests } as unknown as Suite;
}

/** @spec TLA+ ../../../tools/tla-test-plans/evidence/ShardSelection.tla */
replays('places each selected spec in the pass it belongs to, or stops: $scenario, $count shards', cases, async (question) =>
  playShards(async (root, { index, count }, files) => {
    const shard = { current: index, total: count };
    // The order `playwright test` keeps: the configuration, the global setup, the collection, then the reporter.
    const skipped = selectingFiles({}, { root, suite: 'unit' }, undefined, { argv: ['node', 'playwright', 'test'] })!;
    await readSelection({ shard });
    const kept = files.filter((file) => !skipped.test(file));
    const suite = collected(kept);
    const excluded = new Set<unknown>();
    const skipSharding = vi.fn();
    await new ExecutionReporter({ root, suite: 'unit' }).preprocess({
      config: { shard, projects: [{ name: 'chromium', dependencies: [], testDir: root, testIgnore: [skipped], testMatch: '**/*.test.ts' }], version: '1.62.1' } as unknown as FullConfig,
      suite,
      testRun: { skipSharding, exclude: (target: unknown) => excluded.add(target) } as unknown as TestRun,
    });
    expect(skipSharding, 'without this call Playwright splits what is left again').toHaveBeenCalled();
    const [project] = suite.suites;
    return excluded.has(project) ? [] : project!.suites.filter((file) => !excluded.has(file)).map((file) => file.title);
  }, distinct, question), 60_000);
