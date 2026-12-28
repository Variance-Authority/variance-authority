import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitRunsFile, readCommitRuns } from '@variance-authority/sense/commit-runs';
import { landRun } from '@variance-authority/sense/landing';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { whatLanded } from '@variance-authority/sense/record-upkeep';
import { writeTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { indexOutput } from './index-command.js';
import { landJourneys } from './land.js';
import { selectOutput } from './select-command.js';
import { checkout, npmLock, snapshot } from './select-install-fixture.js';

/**
 * `variance select` after a landing of shards, over the install they ran on.
 *
 * Each shard is a run of its part of the suite, landed by the real `landRun`
 * into a snapshot of its own as a CI job's seam lands it, and the shards are
 * landed by the real `landJourneys`. A selection after that landing compares
 * the install from the commit the shards ran at, as it does after a run landed
 * whole. A shard over an install its commit does not hold has no record to land.
 */
describe('the install a landing of shards ran on', () => {
  const cwd = process.cwd();

  beforeEach(() => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-install-shards-cache-')));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  const SPLIT = [['test/alpha.test.ts', 'test/beta.test.ts'], ['test/gamma.test.ts']];

  /** The part of the three-test snapshot at `commit` that ran `files`. */
  function part(commit: string, files: readonly string[]): TestCoverage {
    const whole = snapshot(commit);
    return {
      ...whole,
      tests: whole.tests.filter((test) => files.includes(test.file)),
      modules: whole.modules.map((module) => ({
        ...module,
        blocks: module.blocks.map((block) => ({ ...block, testFiles: block.testFiles.filter((file) => files.includes(file)) })),
      })),
    };
  }

  /**
   * Commit `left-pad` 1.3.0 and the tests, run each shard of `SPLIT` at that
   * commit, and land every shard into this checkout. `between` runs after the
   * shards and before the landing, and may add shards of its own.
   */
  async function landed(
    between: (shards: string[], root: string, head: string) => Promise<void> | void = () => {},
  ): Promise<{ root: string; head: string }> {
    const { root, head } = checkout({ 'package-lock.json': npmLock('1.3.0') });
    const shards: string[] = [];
    for (const [index, files] of SPLIT.entries()) {
      shards.push(await shardOf(root, head, index, files));
    }
    await between(shards, root, head);
    await landJourneys(root, shards);
    process.chdir(root);
    await indexOutput({ cwd: root });
    return { root, head };
  }

  async function shardOf(root: string, head: string, index: number, files: readonly string[]): Promise<string> {
    const at = join(root, '.shards', `shard-${index}`, 'coverage.bin');
    mkdirSync(join(at, '..'), { recursive: true });
    await landRun(at, part(head, files), root);
    return at;
  }

  it('compares a later bump from the commit the shards ran at', async () => {
    const { root, head } = await landed();
    const before = await selectOutput({ cwd: root, format: 'plain' });
    expect(before.out).toBe('test/alpha.test.ts\ntest/beta.test.ts\ntest/gamma.test.ts\n');

    writeFileSync(join(root, 'package-lock.json'), npmLock('1.5.0'));
    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/alpha.test.ts\ntest/gamma.test.ts\n');
    expect(said.err).toContain(`package-lock.json resolves 1 package differently than at ${head.slice(0, 12)} (left-pad)`);
  });

  it('refuses a shard that ran on an install its commit does not hold, which recorded nothing to land', async () => {
    const { root, head } = checkout({ 'package-lock.json': npmLock('1.3.0') });
    const clean = await shardOf(root, head, 0, SPLIT[0]!);
    writeFileSync(join(root, 'package-lock.json'), npmLock('1.4.0'));
    const bumped = await shardOf(root, head, 1, SPLIT[1]!);

    await expect(landJourneys(root, [clean, bumped])).rejects.toThrow(`there is no record at ${bumped}`);
  });

  it('keeps the install when a shard recorded coverage of no test file', async () => {
    const { root } = await landed(async (shards, at, head) => {
      // A shard handed no test file: its record holds coverage of nothing, and
      // no runs record, since its seam landed no run.
      const empty = join(at, '.shards', 'shard-2', 'coverage.bin');
      mkdirSync(join(empty, '..'), { recursive: true });
      const { instrumentation } = snapshot(head);
      await writeTestCoverage(empty, { version: 3, instrumentation, commit: head, tests: [], modules: [] });
      shards.push(empty);
    });

    expect(whatLanded((await readCommitRuns(testCoverageFile(root)))!.landings)).toHaveProperty('installed');
  });

  it('keeps no install, and compares from the commit, when a shard came without its runs record', async () => {
    const { root, head } = await landed((shards) => rmSync(commitRunsFile(shards[1]!)));
    expect(whatLanded((await readCommitRuns(testCoverageFile(root)))!.landings)).not.toHaveProperty('installed');

    writeFileSync(join(root, 'package-lock.json'), npmLock('1.4.0'));
    const said = await selectOutput({ cwd: root, format: 'plain' });

    expect(said.out).toBe('test/alpha.test.ts\ntest/gamma.test.ts\n');
    expect(said.err).toContain(`package-lock.json resolves 1 package differently than at ${head.slice(0, 12)} (left-pad)`);
  });

  it('keeps no install, and says so, when a shard\'s runs record cannot be read', async () => {
    const err: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => (err.push(String(chunk)), true));
    const { root } = await landed((shards) => writeFileSync(commitRunsFile(shards[1]!), 'not json'));
    vi.restoreAllMocks();

    expect(whatLanded((await readCommitRuns(testCoverageFile(root)))!.landings)).not.toHaveProperty('installed');
    expect(err.join('')).toContain(
      `the runs record at ${commitRunsFile(join(root, '.shards', 'shard-1', 'coverage.bin'))} is not JSON`,
    );
    expect(err.join('')).toContain('the landing keeps no install the shards ran on.');
  });
});
