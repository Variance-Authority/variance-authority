import { execFile } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { caseSectionsAt, recordOfCases, withoutCoverage } from '@variance-authority/sense/cases';
import { commitRunsFile, readCommitRuns } from '@variance-authority/sense/commit-runs';
import { landRun } from '@variance-authority/sense/landing';
import { seedTestCoverage } from '@variance-authority/sense/mainline';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { whatLanded, withIndexLock } from '@variance-authority/sense/record-upkeep';
import type { TestCoverage } from '@variance-authority/sense/coverage';
import type { Env } from '../share-lines.js';
import { DISCOUNTS, PUSH, gitPublished, keptDiscounts, parseReview, probedModule, recordIn, selectedIn } from './mainline-fixture.js';
import { review } from './review.js';
import { suiteBase } from './suite-base.js';
import { publishSuite } from './suite-share.js';

/**
 * A worktree whose first record is the one its mainline published: what its
 * first run lays itself over, and what every reader does with a fetched record
 * this build does not read.
 */

const run = promisify(execFile);
const LOCAL: Env = {};
let home: string;
const cwd = process.cwd();

beforeEach(async () => {
  // Real, because git records a worktree's primary checkout by its real path.
  home = await realpath(await mkdtemp(join(tmpdir(), 'variance-mainline-lay-')));
});

afterEach(async () => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

async function git(at: string, ...args: string[]): Promise<string> {
  return (await run('git', args, { cwd: at })).stdout.trim();
}

/**
 * A mainline that published at its second commit `head`, from a run laid over
 * its first, as CI's runs on `main` are; and a laptop's worktree at `head`,
 * with the mainline's record fetched and nothing run.
 */
async function worktreeAtPublished(): Promise<{ first: string; head: string; worktree: string }> {
  const { ci, origin, first } = await gitPublished(home, { publish: false });
  await git(ci, 'commit', '--quiet', '--allow-empty', '-m', 'second');
  const head = await git(ci, 'rev-parse', 'HEAD');
  await git(ci, 'push', '--quiet', 'origin', 'main');
  await recordIn(ci, head, ['test/total.test.ts'], [DISCOUNTS]);
  const files = ['test/other.test.ts', 'test/total.test.ts'];
  const at = '2026-01-01T00:00:00.000Z';
  await writeFile(
    commitRunsFile(testCoverageFile(ci, { suite: 'unit' })),
    JSON.stringify({ commit: head, over: first, first: at, latest: at, runs: 1, files, standing: [] }),
  );
  const collected = join(home, 'collected.txt');
  await writeFile(collected, `${files.join('\n')}\n`);
  const done = await publishSuite(ci, 'unit', { env: PUSH }, { collected });
  if (!('published' in done)) throw new Error(`the record was to reach mainline main: ${JSON.stringify(done)}`);

  const primary = join(home, 'clone');
  await git(home, 'clone', '--quiet', origin, primary);
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));
  await recordIn(primary, head, ['test/other.test.ts'], [DISCOUNTS]);
  const worktree = join(home, 'feature');
  await git(primary, 'worktree', 'add', '--quiet', '--detach', worktree);
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: head } });
  return { first, head, worktree };
}

describe('a worktree at the commit its mainline published', () => {
  it('lays its seed with the files its landings finished listed beside them, the files a build that keeps no landings reads as run at its commit', async () => {
    const { worktree } = await worktreeAtPublished();
    const own = testCoverageFile(worktree, { suite: 'unit' });
    await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'fixture'));

    const written = JSON.parse(await readFile(commitRunsFile(own), 'utf8')) as Record<string, unknown>;
    expect(written['files']).toEqual(['test/other.test.ts', 'test/total.test.ts']);
  });

  it('has no run listed before it runs, and its first run starts its change there rather than where CI\'s run did', async () => {
    const { head, worktree } = await worktreeAtPublished();
    const own = testCoverageFile(worktree, { suite: 'unit' });
    await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'fixture'));
    process.chdir(worktree);
    await updateSourceIndex(worktree);

    // The mainline's runs are laid as a seed: where its tests last ran, and no run of this worktree's.
    // CI wrote its record before landings were kept, and the seed keeps when that run landed as its one landing.
    expect(await readCommitRuns(own)).toMatchObject({
      commit: head, runs: 0, standing: [],
      landings: [{ files: ['test/other.test.ts', 'test/total.test.ts'], first: '2026-01-01T00:00:00.000Z', latest: '2026-01-01T00:00:00.000Z', runs: 1 }],
    });
    await expect(review(parseReview(['--root', worktree]))).rejects.toThrow(
      `no run has listed itself beside \`${own}\`, so nothing records where this change starts.`,
    );

    const ran: TestCoverage = {
      version: 3,
      instrumentation: 'fixture',
      commit: head,
      tests: [{ file: 'test/total.test.ts', complete: true, preconditions: [] }],
      modules: [probedModule(['test/total.test.ts'])],
    };
    await landRun(own, ran, worktree, undefined, keptDiscounts(head));

    const runs = await readCommitRuns(own);
    expect(runs).toMatchObject({
      commit: head,
      over: head,
      runs: 1,
      standing: [{ commit: head, files: ['test/other.test.ts'] }],
    });
    expect(whatLanded(runs!.landings).files).toEqual(['test/total.test.ts']);
    expect(await review(parseReview(['--root', worktree]))).toMatchObject({ from: head });
  });
});

describe('a fetched record this build does not read', () => {
  it('is passed over by every reader, for the primary checkout\'s, where it would otherwise stand', async () => {
    const { head, worktree } = await worktreeAtPublished();
    const kept = join(home, 'laptop-cache', 'share', 'read', 'unit', head, 'coverage.bin');
    await writeFile(kept, new Uint8Array([1, 2, 3, 4]));
    await git(worktree, 'remote', 'set-url', 'origin', join(home, 'nowhere.git'));
    const primary = testCoverageFile(join(home, 'clone'), { suite: 'unit' });

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'primary', file: primary });
    const own = testCoverageFile(worktree, { suite: 'unit' });
    expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'fixture'))).not.toMatchObject({ value: { from: 'mainline' } });
    await rm(own, { force: true });
    await writeFile(join(worktree, 'src/total.ts'), 'export const changed = true;\n');
    const { err } = await selectedIn(worktree);
    expect(err).toContain(`record of "unit": read from the primary checkout's, as the offline fallback`);
  });
});

describe('a mainline record whose run instrumented nothing', () => {
  it('is published, fetched and laid under a worktree\'s first record, which narrows nothing', async () => {
    const { ci, origin } = await gitPublished(home, { publish: false });
    await git(ci, 'commit', '--quiet', '--allow-empty', '-m', 'second');
    const head = await git(ci, 'rev-parse', 'HEAD');
    await git(ci, 'push', '--quiet', 'origin', 'main');
    // CI's run at `head` kept its cases and instrumented no module.
    const record = testCoverageFile(ci, { suite: 'unit' });
    await recordIn(ci, head, ['test/total.test.ts'], [DISCOUNTS]);
    const index = caseSectionsAt(record).index!;
    await rm(record);
    await rm(commitRunsFile(record), { force: true });
    const files = ['test/other.test.ts', 'test/total.test.ts'];
    const last = { commit: head, at: '2026-01-01T00:00:00.000Z', files, began: true, cases: [] };
    await writeFile(record, recordOfCases({ index, last: Buffer.from(JSON.stringify(last)) }));
    expect(withoutCoverage(record)).toBe(true);
    const collected = join(home, 'collected.txt');
    await writeFile(collected, `${files.join('\n')}\n`);

    const done = await publishSuite(ci, 'unit', { env: PUSH }, { collected });
    expect(done).toHaveProperty('published');

    const primary = join(home, 'clone');
    await git(home, 'clone', '--quiet', origin, primary);
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));
    const worktree = join(home, 'feature');
    await git(primary, 'worktree', 'add', '--quiet', '--detach', worktree);
    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: head } });
    const own = testCoverageFile(worktree, { suite: 'unit' });
    expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'fixture'))).toMatchObject({ value: { from: 'mainline' } });
    expect(withoutCoverage(own)).toBe(true);
    expect(caseSectionsAt(own).index).toBeDefined();

    await writeFile(join(worktree, 'src/total.ts'), 'export const changed = true;\n');
    const { err } = await selectedIn(worktree);
    expect(err).toContain('holds no coverage');
  });
});
