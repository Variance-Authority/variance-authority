import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { instrumentationId } from '../instrument/index.js';
import { CACHE_VARIABLE } from './cache-layers.js';
import { decodeTestCoverage } from './format.js';
import { mainlineReadRoot, writeFetchedMainline } from './mainline-layer.js';
import { testCoverageFile } from './record-location.js';
import { writeTestCoverage } from './coverage-snapshot.js';
import SelectionReporter from './jest-reporter.js';
import { checkout, TESTS } from './landing.fixture.js';

const RAN = TESTS[0]!;
const temporary: string[] = [];
const cacheBefore = process.env[CACHE_VARIABLE];

afterEach(async () => {
  if (cacheBefore === undefined) delete process.env[CACHE_VARIABLE];
  else process.env[CACHE_VARIABLE] = cacheBefore;
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

/**
 * One Jest shard of a repository's `unit` suite, a suite given to the share,
 * recording into a cache of its own that holds a fetched mainline: what reading
 * the suite's times through the cli leaves there. It ran one file alone.
 * `handed` marks that mainline as the read `carry receive` handed the shard.
 */
async function shard(selected: boolean, handed = false): Promise<readonly string[]> {
  const cache = await mkdtemp(resolve(tmpdir(), 'variance-authority-jest-shard-'));
  temporary.push(cache);
  process.env[CACHE_VARIABLE] = cache;
  const commit = 'a'.repeat(40);
  const fetched = resolve(mainlineReadRoot(cache, 'unit'), commit, 'coverage.bin');
  await mkdir(dirname(fetched), { recursive: true });
  await writeTestCoverage(fetched, {
    version: 3,
    instrumentation: instrumentationId('presence'),
    commit,
    tests: [{ file: 'elsewhere/only.test.ts', complete: true, preconditions: [] }],
    modules: [],
  });
  await writeFetchedMainline(cache, 'unit', { mainline: 'main', commit, fetched: new Date().toISOString(), ...(handed ? { handed: true as const } : {}) });
  return checkout(async ({ root, git }) => {
    await writeFile(resolve(root, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share' } } }), 'utf8');
    await git('add', '--all');
    await git('commit', '--quiet', '--message', 'the suite');
    const coverageFile = testCoverageFile(root, { cacheRoot: cache, suite: 'unit' });

    const reporter = new SelectionReporter({ shard: { shardIndex: 1, shardCount: 2 } }, {
      root,
      coverageFile,
      preconditions: [],
      ...(selected ? { selected: true as const } : {}),
    });
    reporter.onRunStart({ numTotalTestSuites: 1 });
    await reporter.onRunComplete([], {
      testResults: [{ testFilePath: resolve(root, RAN), skipped: false, testResults: [{ status: 'passed' }] }],
    });
    return decodeTestCoverage(await readFile(coverageFile)).tests.map((test) => test.file).sort();
  });
}

it('records the files a Jest shard ran and nothing else when its run selects nothing', async () => {
  expect(await shard(false)).toEqual([RAN]);
});

it('records the files a selected Jest shard ran and nothing else when it was handed a read, so its parts fold over that read', async () => {
  expect(await shard(true, true)).toEqual([RAN]);
});

// Its later wave selects from this record, so a part here would hide every
// test the earlier wave did not run.
it('records a selected Jest shard handed no read over the mainline it was laid on', async () => {
  expect(await shard(true)).toContain('elsewhere/only.test.ts');
});
