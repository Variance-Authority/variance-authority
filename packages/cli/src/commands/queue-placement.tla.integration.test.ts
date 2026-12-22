/// <depends path="../../../sense/src/test-selection/vitest.ts" />
/// <depends path="../../../sense/src/test-selection/suite-selection.ts" />
/// <depends path="../../../sense/src/test-selection/shard-placement.ts" />
import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { promisify, stripVTControlCharacters } from 'node:util';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { kept } from '@variance-authority/sense/suites';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { expect, vi } from 'vitest';
import { distinct, replaysTogether } from '../../../../tools/tla-replay.js';
import cases from './__fixtures__/queue-placement.cases.json' with { type: 'json' };
import { handBase, receiveBase } from './carry-handed.js';
import { GIT_SHARE, git, originAndCi, publishRaw } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { shardsOutput } from './shards-command.js';

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/QueueCarry.tla */

const repository = resolve(import.meta.dirname, '../../../..');
const vitest = join(repository, 'node_modules/vitest/vitest.mjs');
const run = promisify(execFile);
const suite = 'unit';
const files = ['a', 'b', 'c', 'd'];
const ranFrom = (stdout: string) => [...stripVTControlCharacters(stdout).matchAll(/^\s*[✓❯] test\/([a-d])\.test\.ts /gm)].map((hit) => hit[1]!);
const state = (left: string, right: string) => `export function left() {
  return '${left}';
}

export function both() {
  return [left(), right()].join('/');
}

export function right() {
  return '${right}';
}
`;

replaysTogether('refuses a queue shard missing the record that priced its placement', cases, async (questions) => {
  const dir = await mkdtemp(join(tmpdir(), 'variance-queue-placement-'));
  const config = join(dir, 'vitest.config.mjs');
  const useCache = (name: string) => vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(dir, name));
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('VARIANCE_AUTHORITY_')));
  const runner = (root: string, args: readonly string[], vars: NodeJS.ProcessEnv = {}) =>
    run(process.execPath, [vitest, ...args, '--config', config, '--maxWorkers', '1'], {
      cwd: root, env: { ...env, VARIANCE_AUTHORITY_CACHE: process.env['VARIANCE_AUTHORITY_CACHE'], ...vars },
    });

  try {
    await symlink(join(repository, 'node_modules'), join(dir, 'node_modules'), 'dir');
    await writeFile(config, "import { withTestSelection } from '@variance-authority/sense/vitest';\nexport default withTestSelection({ test: { globals: true } }, { suite: 'unit' });\n");
    const { ci: fork, origin } = await originAndCi(dir);
    await mkdir(join(fork, 'src'));
    await mkdir(join(fork, 'test'));
    await writeFile(join(fork, '.gitignore'), 'node_modules/\n');
    await writeFile(join(fork, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share' } }, share: GIT_SHARE }));
    await writeFile(join(fork, 'src/state.ts'), state('left-old', 'right-old'));
    for (const file of files) {
      // One long file owns the first timed shard. Count placement puts a and c there instead.
      const delay = file === 'a' ? 350 : 30;
      const check = file === 'c' ? "expect(both()).not.toBe('left-new/right-new');" : 'expect(both().split(\'/\')).toHaveLength(2);';
      await writeFile(join(fork, 'test', `${file}.test.ts`), `import { both } from '../src/state';\nit('file ${file}', async () => {\n  await new Promise(resolve => setTimeout(resolve, ${delay}));\n  ${check}\n});\n`);
    }
    await git(fork, 'remote', 'add', 'origin', origin);
    await git(fork, 'add', '.');
    await git(fork, 'commit', '-qm', 'fork');
    const recorded = await git(fork, 'rev-parse', 'HEAD');
    await git(fork, 'push', '-qu', 'origin', 'main');
    useCache('fork');
    await updateSourceIndex(fork);
    await runner(fork, ['run']);

    await git(fork, 'checkout', '-qb', 'request');
    await writeFile(join(fork, 'src/state.ts'), state('left-old', 'right-new'));
    await git(fork, 'commit', '-qam', 'request changes right');
    const tested = await git(fork, 'rev-parse', 'HEAD');
    await git(fork, 'checkout', '-q', 'main');
    await writeFile(join(fork, 'src/state.ts'), state('left-new', 'right-old'));
    await git(fork, 'commit', '-qam', 'main changes left');
    const since = await git(fork, 'rev-parse', 'HEAD');
    await git(fork, 'push', '-q', 'origin', 'main');
    await git(fork, 'merge', '--no-ff', '-qm', 'queue merges the request', 'request');
    const merged = await git(fork, 'rev-parse', 'HEAD');
    useCache('without-record');
    const absent = join(dir, 'absent-base');
    await handBase(fork, absent, { env: {} });

    useCache('fork');
    await git(fork, 'checkout', '-q', '--detach', recorded);
    await publishRaw(dir, fork, recorded, { withRuns: true, share: 'git' });
    await git(fork, 'checkout', '-q', '--detach', merged);

    useCache('planner');
    const base = join(dir, 'base');
    const reading = join(dir, 'reading.json');
    const collected = join(dir, 'collected.txt');
    await updateSourceIndex(fork);
    await handBase(fork, base, { env: {} });
    const listing = (await runner(fork, ['list', '--filesOnly'])).stdout;
    await writeFile(collected, listing);
    expect(await git(fork, 'status', '--porcelain', '--untracked-files=all')).toBe('');
    const atDistance = { from: 0, to: 2 };
    const plan = { cwd: fork, suite, since, ranAt: tested, collected, atDistance, workers: 1, max: 2, format: 'json' } as const;
    expect(JSON.parse(await shardsOutput({ ...plan, hand: reading, budget: 100 }))).toMatchObject({
      files: 4, matrix: ['1/2', '2/2'],
    });

    const shard = async (cache: string, received: string, hand: string, part: string) => {
      useCache(cache);
      await receiveBase(fork, received);
      return runner(fork, ['run', '--shard', part], {
        VARIANCE_AUTHORITY_READING: hand, VARIANCE_AUTHORITY_SINCE: since,
        VARIANCE_AUTHORITY_RAN_AT: tested, VARIANCE_AUTHORITY_AT_DISTANCE: '0-2',
      });
    };

    const first = await shard('first', base, reading, '1/2');
    expect(first.stderr).toMatch(/shard 1\/2 by the times recorded .*1 of 4 files/);
    expect(first.stderr).toContain('every test file that runs is reached by both sides of the merge');

    const without = join(dir, 'without-reading.json');
    useCache('without-record');
    await updateSourceIndex(fork);
    await shardsOutput({ ...plan, hand: without, budget: 100, unrecorded: 2 });

    const observed = [];
    for (const { scenario } of questions) {
      const handed = scenario === 'absent' || scenario === 'foreign' ? without : reading;
      const received = scenario === 'absent' || scenario === 'missing' ? absent : base;
      const selected = await selectSuite({ root: fork, suite, since, ranAt: tested, atDistance, reading: handed });
      const admitted = kept(selected, listing.trim().split('\n')).map((file) => basename(file, '.test.ts'));

      const result = await shard(scenario, received, handed, '2/2')
        .catch((error: NodeJS.ErrnoException & { stdout: string; stderr: string }) => error);
      const ran = ranFrom(result.stdout);
      const refused = result.stderr.includes('selection and placement must read the same record');
      if (refused) {
        expect(result).toMatchObject({ code: 1 });
        await expect(access(testCoverageFile(fork, { suite }))).rejects.toMatchObject({ code: 'ENOENT' });
      } else if (scenario === 'matched') {
        expect(result).toMatchObject({ code: 1, stderr: expect.stringContaining('left-new/right-new') });
        expect([...ranFrom(first.stdout), ...ran].toSorted()).toEqual(admitted.toSorted());
      } else {
        expect(result.stderr).toContain('shard 2/2 by file count: 2 of 4 files');
        expect(result).not.toHaveProperty('code');
      }
      observed.push({ admitted: distinct(admitted), placement: { ran: distinct(ran), refused } });
    }
    return observed;
  } finally {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  }
}, 120_000);
