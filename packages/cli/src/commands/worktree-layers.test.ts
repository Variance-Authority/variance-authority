import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareJourneys } from '@variance-authority/sense/journeys';
import { recordedCases } from '@variance-authority/sense/orient';
import { recordedDurations } from '@variance-authority/sense/recorded';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { commitRunsFile, readCommitRuns } from '@variance-authority/sense/commit-runs';
import { keepsCases } from '@variance-authority/sense/cases';
import { readTestCoverage, writeTestCoverage } from '@variance-authority/sense/coverage';
import { seedTestCoverage } from '@variance-authority/sense/mainline';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { withIndexLock } from '@variance-authority/sense/record-upkeep';
import { recordedExecutionFile } from './execution-input.js';
import { landJourneys } from './land.js';
import { git, parseReview, published, selectedIn, wholeRecord } from './mainline-fixture.js';
import { review } from './review.js';
import { selectOutput } from './select-command.js';

/**
 * A git worktree of a primary checkout that has recorded, before the worktree
 * has run anything: the record is read from the primary checkout's cache layer,
 * and what belongs to one checkout's runs is not.
 */

let home: string;
const cwd = process.cwd();

beforeEach(async () => {
  // Real, because git records a worktree's primary checkout by its real path.
  home = await realpath(await mkdtemp(join(tmpdir(), 'variance-worktree-layers-')));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'cache'));
});

afterEach(async () => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

/**
 * The primary checkout, recorded at its first commit, and a worktree of it cut
 * from `main`. `whole` replaces the record with one a whole decode accepts, for
 * a test that folds into it.
 */
async function worktreeOf(whole = false): Promise<{ primary: string; worktree: string; first: string }> {
  const { dir: primary, first } = await published(home, {
    publish: false,
    ...(whole ? { record: async (dir: string) => wholeRecord(dir) } : {}),
  });
  const worktree = join(home, 'feature');
  await git(primary, 'worktree', 'add', '--quiet', '--detach', worktree);
  return { primary, worktree, first };
}

describe('a worktree that has not run', () => {
  it('says `variance select` read the primary checkout\'s record as the offline fallback, and why the mainline\'s was not read, leaving where it is kept to the JSON', async () => {
    const { primary, worktree } = await worktreeOf();
    await writeFile(join(worktree, 'src/total.ts'), 'export const changed = true;\n');

    const { err } = await selectedIn(worktree);

    const kept = testCoverageFile(primary, { suite: 'unit' });
    expect(err).toContain(
      'record of "unit": read from the primary checkout\'s, as the offline fallback: ' +
        'this worktree has recorded none, and no mainline record of it was fetched on this machine; ' +
        'the share has none either; mainline main: nothing is published there.',
    );
    expect(err.split('\n').filter((line) => line.startsWith('record of')).join('\n')).not.toContain(kept);
    const json = JSON.parse((await selectOutput({ cwd: worktree, format: 'json' })).out) as { journal: { at: string } };
    expect(json.journal.at).toBe(kept);
  });

  it('is refused by `variance review` with no base named, rather than starting where the primary checkout\'s runs did', async () => {
    const { primary, worktree, first } = await worktreeOf();
    // The primary checkout moved on and ran there: its runs start at `first`
    // and list what it ran, none of which is this worktree's change.
    await git(primary, 'commit', '--quiet', '--allow-empty', '-m', 'second');
    const second = await git(primary, 'rev-parse', 'HEAD');
    await writeFile(commitRunsFile(testCoverageFile(primary, { suite: 'unit' })), JSON.stringify({
      commit: second, over: first, first: '2026-09-26T00:00:00.000Z', latest: '2026-09-26T00:00:00.000Z', runs: 3, files: ['test/total.test.ts'],
    }));
    await git(worktree, 'checkout', '--quiet', '--detach', second);
    process.chdir(worktree);
    await updateSourceIndex(worktree);

    const own = testCoverageFile(worktree, { suite: 'unit' });
    await expect(review(parseReview(['--root', worktree]))).rejects.toThrow(
      `no run has listed itself beside \`${own}\`, so nothing records where this change starts.`,
    );
    // Named, the base is read against the primary checkout's record, and the
    // primary checkout's runs are not reported as this worktree's.
    const answer = await review(parseReview(['--since', first, '--root', worktree]));
    expect(answer).toMatchObject({ from: first, base: 'since' });
    expect(answer.runs).toBeUndefined();
  });

  it('is refused by `variance review` with no base named once seeded, whose runs record lists no run of its own', async () => {
    const { primary, worktree, first } = await worktreeOf(true);
    // The primary checkout's runs at `first` ran every test its record holds.
    const base = testCoverageFile(primary, { suite: 'unit' });
    await writeFile(commitRunsFile(base), JSON.stringify({
      commit: first, over: first, first: '2026-09-26T00:00:00.000Z', latest: '2026-09-26T00:00:00.000Z', runs: 1,
      files: (await readTestCoverage(base)).tests.map((test) => test.file),
    }));
    // A run or a landing seeds first and lists itself after; this one stops between.
    const own = testCoverageFile(worktree, { suite: 'unit' });
    await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'fixture'));
    process.chdir(worktree);
    await updateSourceIndex(worktree);

    // The seed says where the base's tests last ran; no run of this worktree is in it.
    expect(await readCommitRuns(own)).toMatchObject({ commit: first, over: first, runs: 0 });
    await expect(review(parseReview(['--root', worktree]))).rejects.toThrow(
      `no run has listed itself beside \`${own}\`, so nothing records where this change starts.`,
    );
  });

  it('lays its seed from the primary checkout\'s runs with the files its landings finished listed beside them, for a build that keeps no landings', async () => {
    const { primary, worktree, first } = await worktreeOf(true);
    const base = testCoverageFile(primary, { suite: 'unit' });
    await writeFile(commitRunsFile(base), JSON.stringify({
      commit: first, over: first, first: '2026-09-26T00:00:00.000Z', latest: '2026-09-26T00:00:00.000Z', runs: 1,
      files: ['test/total.test.ts', 'test/other.test.ts'],
    }));
    const own = testCoverageFile(worktree, { suite: 'unit' });
    await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'fixture'));

    const written = JSON.parse(await readFile(commitRunsFile(own), 'utf8')) as Record<string, unknown>;
    expect(written['files']).toEqual(['test/other.test.ts', 'test/total.test.ts']);
  });

  it('lands shards over the primary checkout\'s record on its first `variance land`, and drops the copied cases a shard left none for', async () => {
    const { primary, worktree, first } = await worktreeOf(true);
    const shard = join(home, 'shard-1.bin');
    await writeTestCoverage(shard, {
      version: 3,
      instrumentation: 'fixture',
      commit: first,
      tests: [{ file: 'test/third.test.ts', complete: true, preconditions: [] }],
      modules: [],
    });
    const base = testCoverageFile(primary, { suite: 'unit' });
    const held = await readFile(base);

    const landed = await landJourneys(worktree, [shard]);

    // The landing is a layer over the cached base: the base itself is read, never written.
    expect((await readFile(base)).equals(held)).toBe(true);

    const own = testCoverageFile(worktree, { suite: 'unit' });
    expect(landed.at).toBe(own);
    expect(own).not.toBe(testCoverageFile(primary, { suite: 'unit' }));
    expect((await readTestCoverage(own)).tests.map((test) => test.file)).toEqual([
      'test/other.test.ts',
      'test/third.test.ts',
      'test/total.test.ts',
    ]);
    // The shard finished `test/third.test.ts` and kept no cases in its record,
    // so the cases copied with the primary checkout's record cannot answer for it.
    expect(keepsCases(own)).toBe(false);
    await expect(recordedExecutionFile(worktree, 'unit')).rejects.toMatchObject({ kind: 'unrecorded' });
    expect(landed.cases).toEqual({ unanswered: own, shards: [shard], removed: true });
    expect(keepsCases(testCoverageFile(primary, { suite: 'unit' }))).toBe(true);
  });

  it('refuses an `--into` that names the cached base, and leaves the base as it was', async () => {
    const { primary, worktree, first } = await worktreeOf(true);
    const shard = join(home, 'shard-1.bin');
    await writeTestCoverage(shard, {
      version: 3,
      instrumentation: 'fixture',
      commit: first,
      tests: [{ file: 'test/third.test.ts', complete: true, preconditions: [] }],
      modules: [],
    });
    const base = testCoverageFile(primary, { suite: 'unit' });
    const held = await readFile(base);

    await expect(landJourneys(worktree, [shard], base)).rejects.toThrow(
      `${base} is the record the primary checkout's runs write, which this worktree's runs are laid over and never write. ` +
        'Land without `--into`, and the landing is laid over it in this worktree\'s own layer.',
    );
    expect((await readFile(base)).equals(held)).toBe(true);
  });

  it('answers no case question from the primary checkout\'s cases once a landing dropped its own, and does not copy them again', async () => {
    const { primary, worktree, first } = await worktreeOf(true);
    const shard = join(home, 'shard-1.bin');
    await writeTestCoverage(shard, {
      version: 3,
      instrumentation: 'fixture',
      commit: first,
      tests: [{ file: 'test/third.test.ts', complete: true, preconditions: [] }],
      modules: [],
    });
    await landJourneys(worktree, [shard]);
    const own = testCoverageFile(worktree, { suite: 'unit' });
    expect(keepsCases(testCoverageFile(primary, { suite: 'unit' }))).toBe(true);

    // Each reader opens the cases in the snapshot it reads, which is the
    // worktree's own; the primary checkout's cases are for a snapshot the
    // landing replaced here.
    expect(recordedCases(worktree, ['src/total.ts'], 1)).toEqual([
      { suite: 'unit', recording: own, unread: 'no run kept its cases there' },
    ]);
    expect(recordedDurations(worktree, 5)[0]).toMatchObject({
      recording: own,
      cases: { recording: own, unread: 'no run kept its cases there' },
    });
    expect(await prepareJourneys(worktree)).toMatchObject([
      { suite: 'unit', unprepared: `nothing is recorded at ${own}` },
    ]);

    // The snapshot is already the worktree's own, so a later seed copies no
    // cases into it.
    await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'fixture'));
    expect(keepsCases(own)).toBe(false);
  });
});
