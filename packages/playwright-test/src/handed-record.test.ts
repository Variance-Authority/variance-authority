import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import type { FullConfig, Suite, TestRun } from '@playwright/test/reporter';
import { writeFetchedMainline } from '@variance-authority/sense/mainline';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ExecutionReporter from './reporter.js';
import readSelection from './selection-setup.js';
import { selectingFiles } from './with-test-selection.js';

let root: string;

beforeEach(async () => {
  root = await mkdtemp(resolve(tmpdir(), 'variance-playwright-handed-'));
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});

/** A cli beside the configuration that notes which record each question asked for. */
async function notingCli(asked: [string, boolean][]): Promise<void> {
  (globalThis as { __beneath?: typeof asked }).__beneath = asked;
  const cli = resolve(root, 'node_modules', '@variance-authority', 'cli');
  await mkdir(cli, { recursive: true });
  await writeFile(resolve(cli, 'package.json'), JSON.stringify({ name: '@variance-authority/cli', type: 'module', main: 'index.js' }));
  await writeFile(
    resolve(cli, 'index.js'),
    'export async function selectSuite(request) { globalThis.__beneath.push(["selection", request.beneath ?? false]); return { whole: new Set(), skip: new Set(), notes: [] }; }\n' +
      'export async function suiteTimes(request) { globalThis.__beneath.push(["times", request.beneath ?? false]); return { unread: "a fixture" }; }\n',
  );
}

/** One project holding one spec, as Playwright hands `preprocess` a run. */
function oneSpec(): Suite {
  const file = { type: 'file', title: 'a.spec.ts', location: { file: resolve(root, 'a.spec.ts'), line: 0, column: 0 }, suites: [] };
  const project = { type: 'project', title: 'chromium', project: () => ({ name: 'chromium', dependencies: [] }), suites: [file], entries: () => [file] };
  return { type: 'root', title: '', suites: [project], allTests: () => [] } as unknown as Suite;
}

// A shard that runs near specs and then far ones lands the near ones first. Reading its own record in the later pass,
// it would select and place from what the earlier one ran, which no other shard and not the plan has read.
it.each([
  ['reads the record the shard was handed, beneath what an earlier pass ran', { handed: true, shard: { current: 1, total: 2 }, beneath: true }],
  ['reads the shard\'s own record when it was handed none', { handed: false, shard: { current: 1, total: 2 }, beneath: false }],
  ['reads this checkout\'s own record in a run with no shard', { handed: true, shard: null, beneath: false }],
])('%s', async (_, { handed, shard, beneath }) => {
  const asked: [string, boolean][] = [];
  const cache = resolve(root, 'cache');
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
  vi.stubEnv('VARIANCE_AUTHORITY_SINCE', '');
  if (handed) await writeFetchedMainline(cache, 'e2e', { mainline: 'main', commit: 'a'.repeat(40), fetched: new Date().toISOString(), handed: true });
  await writeFile(resolve(root, 'variance.config.json'), JSON.stringify({ suites: { e2e: { kind: 'e2e' } } }));
  await notingCli(asked);
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  const env = { VARIANCE_AUTHORITY_SINCE: 'main', VARIANCE_AUTHORITY_READING: resolve(root, 'reading.json') };

  selectingFiles({}, { root, suite: 'e2e' }, undefined, { argv: ['node', 'playwright', 'test'], env, say: () => {} });
  await readSelection({ shard });
  if (shard !== null) {
    await new ExecutionReporter({ root, suite: 'e2e' }).preprocess({
      config: { shard, version: '1.62.1' } as unknown as FullConfig,
      suite: oneSpec(),
      testRun: { skipSharding: () => {}, exclude: () => {} } as unknown as TestRun,
    });
  }

  expect(asked).toEqual(shard === null ? [['selection', beneath]] : [['selection', beneath], ['times', beneath]]);
});
