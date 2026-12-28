/// <depends path="../../test/fixtures/recorded/vitest.config.mjs" />
import { execFile } from 'node:child_process';
import { access, readFile, symlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { readCommitRuns } from '@variance-authority/sense/commit-runs';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { kept, testPlaces } from '@variance-authority/sense/suites';
import { expect, vi } from 'vitest';
import { replays } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/queue-chain.cases.json' with { type: 'json' };
import { handBase, receiveBase } from './carry-handed.js';
import { indexOutput } from './index-command.js';
import { landSuite } from './journeys-command.js';
import { git } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { UNRECORDED_TEST, kindsOf, queued, revertedQueue, scratch } from './select-tested.fixture.js';
import { shardsOutput } from './shards-command.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/QueueChain.tla */

const repository = resolve(import.meta.dirname, '../../../..');
const run = promisify(execFile);
const home = scratch();
const suite = 'unit';
const testFiles = { other: 'test/other.test.ts', total: 'test/total.test.ts', extra: UNRECORDED_TEST } as const;
const files = Object.values(testFiles);
const extra = {
  // It imports what the queued pull request changes: a test file no record holds runs only then.
  'src/extra.ts': "import { other } from './other';\nexport const extra = (): number => other(1);\n",
  // The forks pool runs a test file in a child of Vitest's process, so the parent is the whole shard.
  [UNRECORDED_TEST]: `import { extra } from '../src/extra';
it('extra', () => {
  if (process.env.STOP_THE_SHARD) process.kill(process.ppid, 'SIGKILL');
  return void extra();
});
`,
};
/** The recorded suite's configuration, which also writes each file a shard starts: one that dies has still said what it took. */
const shardConfig = `import { appendFileSync } from 'node:fs';
import recorded from './recorded.config.mjs';
const taken = { onTestModuleQueued: (started) => appendFileSync(process.env.TAKEN, started.relativeModuleId + '\\n') };
export default { ...recorded, test: { ...recorded.test, pool: 'forks', reporters: ['default', taken] } };
`;

replays('hands evidence through one queued commit whose second shard $second', cases, async ({ second }) => {
  const { dir, base, tested: ranAt, fork } = await queued(home(), revertedQueue({
    ...extra,
    // Committed, as a project has it: a run under a file no commit holds is no commit's evidence.
    'recorded.config.mjs': await readFile(join(repository, 'packages/cli/test/fixtures/recorded/vitest.config.mjs'), 'utf8'),
    'vitest.config.mjs': shardConfig,
  }));
  const at = (name: string) => join(home(), name);
  await symlink(join(repository, 'node_modules'), at('node_modules'), 'dir');
  await writeFile(at('collected.txt'), files.join('\n') + '\n');
  await indexOutput({ cwd: dir });

  const reading = at('reading.json');
  const planned = JSON.parse(await shardsOutput({
    cwd: dir, suite, since: base, ranAt, atDistance: { from: 0, to: 2 }, hand: reading, collected: at('collected.txt'),
    budget: 90_000, workers: 1, max: 2, format: 'json',
  }));
  expect(planned.matrix).toEqual(['1/2', '2/2']);
  const reused = (await selectSuite({ root: dir, suite, since: base, ranAt, atDistance: { from: 0, to: 2 }, reading })).skip;
  await handBase(dir, at('base'), { env: {} });

  const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith('VARIANCE_AUTHORITY_'));
  const shard = async (part: 1 | 2, vars: NodeJS.ProcessEnv = {}) => {
    const taken = at(`taken-${part}`);
    await writeFile(taken, '');
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', at(`shard-${part}`));
    await receiveBase(dir, at('base'));
    const ended = await run(process.execPath, [
      join(repository, 'node_modules/vitest/vitest.mjs'), 'run', '--config', join(dir, 'vitest.config.mjs'), '--maxWorkers', '1',
      '--shard', `${part}/2`,
    ], {
      cwd: dir,
      env: {
        ...Object.fromEntries(inherited), TAKEN: taken, VARIANCE_AUTHORITY_CACHE: at(`shard-${part}`),
        VARIANCE_AUTHORITY_READING: reading, VARIANCE_AUTHORITY_SINCE: base, VARIANCE_AUTHORITY_RAN_AT: ranAt,
        VARIANCE_AUTHORITY_AT_DISTANCE: '0-2', ...vars,
      },
    }).then(() => 'ran', (error: { signal: string | null; stderr: string }) => error.signal ?? error.stderr);
    const record = testCoverageFile(dir, { suite });
    const handedOn = await access(record).then(() => [record], () => []);
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', at('queue-cache'));
    return { ended, handedOn, took: kindsOf(testFiles, (await readFile(taken, 'utf8')).split('\n').filter(Boolean)) };
  };
  const fates = {
    runs: { vars: {}, ended: /^ran$/ },
    stops: { vars: { STOP_THE_SHARD: '1' }, ended: /^SIGKILL$/ },
    refuses: { vars: { VARIANCE_AUTHORITY_READING: at('no-reading.json') }, ended: /no-reading\.json/ },
  };
  const fate = fates[second as keyof typeof fates];
  const one = await shard(1);
  const two = await shard(2, fate.vars);
  expect(one.ended).toBe('ran');
  expect(two.ended).toMatch(fate.ended);

  await landSuite(dir, [...one.handedOn, ...two.handedOn], suite);
  const runs = await readCommitRuns(testCoverageFile(dir, { suite }));
  const { places } = testPlaces({ commit: runs?.commit, runs, tests: files });
  // The record is laid over the mainline's, so a file the queue reused stands in it at the older commit.
  expect(places.get(testFiles.total)?.commit).toBe(fork);
  const queuedAt = await git(dir, 'rev-parse', 'HEAD');
  const next = await selectSuite({ root: dir, suite });
  return {
    reused: kindsOf(testFiles, reused),
    first: one.took,
    second: two.took,
    recorded: kindsOf(testFiles, files.filter((file) => places.get(file)?.commit === queuedAt)),
    // What the next selection still asks, of the files no earlier run answered.
    open: kindsOf(testFiles, kept(next, files).filter((file) => !reused.has(file))),
  };
}, 120_000);
