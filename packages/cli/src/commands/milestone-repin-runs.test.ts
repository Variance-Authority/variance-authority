import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitRunsFile, readCommitRuns } from '@variance-authority/sense/commit-runs';
import { landRun } from '@variance-authority/sense/landing';
import { testPlaces } from '@variance-authority/sense/suites';
import { readTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { git, laidWorktree, LOCAL, publishedNext, ranAlone, refetch } from './milestone-pin.fixture.js';
import { suiteBase } from './suite-base.js';

/**
 * Where the runs record stands a checkout's tests once its milestone moves to
 * a newer snapshot: the ledger says which tests are the checkout's, and the
 * runs record where each of them stands and which runs ran it in part.
 */

let home: string;

beforeEach(async () => {
  // Real, because git records a worktree's primary checkout by its real path.
  home = await realpath(await mkdtemp(join(tmpdir(), 'variance-milestone-repin-')));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

/** A run of `other` at `commit` that a filter cut to some of its cases. */
function inPart(commit: string): TestCoverage {
  return { ...ranAlone(commit, 'test/other.test.ts'), tests: [{ file: 'test/other.test.ts', complete: false, preconditions: [] }] };
}

/** The ledger beside the record at `own`. */
function ledgerOf(own: string): string {
  return own.replace(/\.bin$/, '.layer.json');
}

describe('the runs record under a repinned checkout', () => {
  it('stands a test file run only in part where the newer milestone ran it whole, with the runs that ran it in part beside that place', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    // A filter matched some of `other`'s cases, twice: its others ran where it stood, at the old milestone, until a newer one ran them.
    await landRun(own, inPart(next), worktree);
    await git(worktree, 'commit', '--quiet', '--allow-empty', '-m', 'later');
    const later = await git(worktree, 'rev-parse', 'HEAD');
    await landRun(own, ranAlone(later, 'test/total.test.ts'), worktree);
    await landRun(own, inPart(later), worktree);
    const held = (await readCommitRuns(own))!;
    expect(held.standing!.map((stand) => [stand.commit, stand.files, stand.partly])).toEqual([[first, ['test/other.test.ts'], undefined], [next, [], ['test/other.test.ts']]]);
    expect(held.landings.map((landing) => [landing.files, landing.partly])).toEqual([[['test/total.test.ts'], undefined], [[], ['test/other.test.ts']]]);
    await refetch(home, worktree, next);

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: ['test/other.test.ts', 'test/total.test.ts'] } });

    const moved = (await readCommitRuns(own))!;
    // The newer milestone stands the file, and the run at its own commit is beside it, at the time it landed.
    const whole = '2026-01-01T00:00:00.000Z';
    const partly = held.standing![1]!.latest;
    const standing = [
      { commit: next, files: ['test/other.test.ts'], first: whole, latest: whole, runs: 1 },
      { commit: next, files: [], partly: ['test/other.test.ts'], cases: { 'test/other.test.ts': [] }, first: partly, latest: partly, runs: 1, installed: {}, texts: {} },
    ];
    expect(moved).toEqual({ commit: later, over: next, latest: held.latest, runs: held.runs, standing, landings: held.landings });
    const { places } = testPlaces({ commit: later, runs: moved, tests: ['test/other.test.ts'] });
    expect(places.get('test/other.test.ts')).toMatchObject({ commit: next, partly: [{ commit: next }, { commit: later }] });
  });

  it('names the milestone as the record commit when the repin drops every run, which ran off its line', async () => {
    const { ci, worktree, own } = await laidWorktree(home);
    // The checkout runs on a branch the newer snapshot does not descend from, then merges main.
    await git(worktree, 'commit', '--quiet', '--allow-empty', '-m', 'branch');
    const branch = await git(worktree, 'rev-parse', 'HEAD');
    await landRun(own, ranAlone(branch, 'test/other.test.ts'), worktree);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'merge', '--quiet', '--no-edit', next);
    await refetch(home, worktree, next);

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({
      repin: { repinned: true, to: next, kept: [], dropped: ['test/other.test.ts'], droppedBecause: { unplaceable: 1 } },
    });

    // No row of the record was cut at the branch: its tests stand where the milestone ran them.
    expect([(await readCommitRuns(own))!.commit, (await readTestCoverage(own))!.commit]).toEqual([next, next]);
  });

  it('names the milestone as the record commit when the repin drops the last run and keeps an earlier one', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await git(worktree, 'commit', '--quiet', '--allow-empty', '-m', 'later');
    const later = await git(worktree, 'rev-parse', 'HEAD');
    await landRun(own, ranAlone(later, 'test/total.test.ts'), worktree);
    // The checkout then runs on a side commit off the newer snapshot's line, and comes back.
    await git(worktree, 'checkout', '--quiet', '--detach', first);
    await git(worktree, 'commit', '--quiet', '--allow-empty', '-m', 'side');
    await landRun(own, ranAlone(await git(worktree, 'rev-parse', 'HEAD'), 'test/other.test.ts'), worktree);
    await git(worktree, 'checkout', '--quiet', '--detach', later);
    await refetch(home, worktree, next);

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: ['test/total.test.ts'] } });

    // The kept test stands where it ran; no row of the record was cut at the side commit.
    const runs = (await readCommitRuns(own))!;
    expect([runs.commit, (await readTestCoverage(own))!.commit]).toEqual([next, next]);
    expect(runs.standing?.find((stand) => stand.files.includes('test/total.test.ts'))?.commit).toBe(later);
  });

  it('drops a run that ran a test file in part when the file moves to the newer snapshot', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    await landRun(own, inPart(first), worktree);
    expect((await readCommitRuns(own))!.landings.map((landing) => landing.partly)).toEqual([['test/other.test.ts']]);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await refetch(home, worktree, next);

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, kept: [], dropped: ['test/other.test.ts'] } });

    const runs = await readCommitRuns(own);
    expect(runs).toMatchObject({ over: next, landings: [] });
    expect(runs!.standing).toEqual([{ commit: next, files: ['test/other.test.ts', 'test/total.test.ts'], first: '2026-01-01T00:00:00.000Z', latest: '2026-01-01T00:00:00.000Z', runs: 1 }]);
  });

  it('stands a milestone test where the published runs record stood it, not at the milestone', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await refetch(home, worktree, next);
    // The record at the new milestone ran `total` alone; `other` stands where it last ran, as a partial run's record says.
    const read = join(home, 'laptop-cache');
    const fetched = (await readdir(read, { recursive: true })).filter((path) => path.includes(next) && path.endsWith('.runs.json'));
    expect(fetched).toHaveLength(1);
    const at = '2026-01-01T00:00:00.000Z';
    const partial = { commit: next, latest: at, runs: 1, landings: [{ files: ['test/total.test.ts'], first: at, latest: at, runs: 1 }], standing: [{ commit: first, files: ['test/other.test.ts'], first: at, latest: at, runs: 1 }] };
    await writeFile(join(read, fetched[0]!), JSON.stringify(partial));

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: [] } });

    expect((await readCommitRuns(own))!.standing!.map((stand) => [stand.commit, stand.files])).toEqual([[first, ['test/other.test.ts']], [next, ['test/total.test.ts']]]);
  });

  it('keeps a run the published record ran in part beside its stand, and stands a test it places nowhere at the milestone', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await refetch(home, worktree, next);
    // `other` ran in part at the older commit, and neither of the record's stands names it whole; `gone` the milestone no longer records.
    const read = join(home, 'laptop-cache');
    const fetched = (await readdir(read, { recursive: true })).filter((path) => path.includes(next) && path.endsWith('.runs.json'));
    const at = '2026-01-01T00:00:00.000Z';
    const partial = { commit: next, latest: at, runs: 1, landings: [{ files: ['test/total.test.ts'], first: at, latest: at, runs: 1 }], standing: [{ commit: first, files: [], partly: ['test/gone.test.ts', 'test/other.test.ts'], first: at, latest: at, runs: 1 }] };
    await writeFile(join(read, fetched[0]!), JSON.stringify(partial));

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: [] } });

    const standing = (await readCommitRuns(own))!.standing!;
    expect(standing.filter((stand) => stand.files.includes('test/other.test.ts')).map((stand) => stand.commit)).toEqual([next]);
    expect(standing.filter((stand) => stand.partly !== undefined).map((stand) => [stand.commit, stand.partly])).toEqual([[first, ['test/other.test.ts']]]);
  });

  it('keeps the part a published stand ran when this checkout holds a stand of the same run', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await refetch(home, worktree, next);
    // Both records inherit one earlier run at the older commit, which ran `other` in part.
    const at = '2026-01-01T00:00:00.000Z';
    const earlier = { commit: first, files: [], partly: ['test/other.test.ts'], first: at, latest: at, runs: 1 };
    const held = (await readCommitRuns(own))!;
    await writeFile(commitRunsFile(own), JSON.stringify({ ...held, standing: [...(held.standing ?? []), earlier] }));
    const read = join(home, 'laptop-cache');
    const fetched = (await readdir(read, { recursive: true })).filter((path) => path.includes(next) && path.endsWith('.runs.json'));
    const partial = { commit: next, latest: at, runs: 1, landings: [{ files: ['test/total.test.ts'], first: at, latest: at, runs: 1 }], standing: [earlier] };
    await writeFile(join(read, fetched[0]!), JSON.stringify(partial));

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: [] } });

    const standing = (await readCommitRuns(own))!.standing!;
    expect(standing.filter((stand) => stand.partly !== undefined).map((stand) => [stand.commit, stand.partly])).toEqual([[first, ['test/other.test.ts']]]);
  });

  it('keeps the published order of stands this checkout holds one of, earliest first', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await refetch(home, worktree, next);
    // Two runs at the older commit each ran a case of `other`; this checkout holds only the later.
    const at = '2026-01-01T00:00:00.000Z';
    const later = '2026-01-02T00:00:00.000Z';
    const stand = (time: string) => ({ commit: first, files: [], partly: ['test/other.test.ts'], cases: { 'test/other.test.ts': ['one'] }, first: time, latest: time, runs: 1 });
    const held = (await readCommitRuns(own))!;
    await writeFile(commitRunsFile(own), JSON.stringify({ ...held, standing: [...(held.standing ?? []), stand(later)] }));
    const read = join(home, 'laptop-cache');
    const fetched = (await readdir(read, { recursive: true })).filter((path) => path.includes(next) && path.endsWith('.runs.json'));
    const partial = { commit: next, latest: later, runs: 1, landings: [{ files: ['test/total.test.ts'], first: later, latest: later, runs: 1 }], standing: [stand(at), stand(later)] };
    await writeFile(join(read, fetched[0]!), JSON.stringify(partial));

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: [] } });

    const standing = (await readCommitRuns(own))!.standing!;
    expect(standing.filter((one) => one.partly !== undefined).map((one) => one.latest)).toEqual([at, later]);
  });

  it('keeps a run the published record landed in part at the milestone beside where the test stands, earliest stand first', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await refetch(home, worktree, next);
    // `other` last finished at the older commit, and one of its cases ran again at the milestone.
    const read = join(home, 'laptop-cache');
    const fetched = (await readdir(read, { recursive: true })).filter((path) => path.includes(next) && path.endsWith('.runs.json'));
    const at = '2026-01-01T00:00:00.000Z';
    const later = '2026-01-02T00:00:00.000Z';
    const landings = [
      { files: ['test/total.test.ts'], first: at, latest: at, runs: 1 },
      { files: [], partly: ['test/other.test.ts'], cases: { 'test/other.test.ts': ['one'] }, first: later, latest: later, runs: 1 },
    ];
    const partial = { commit: next, latest: later, runs: 2, landings, standing: [{ commit: first, files: ['test/other.test.ts'], first: at, latest: at, runs: 1 }] };
    await writeFile(join(read, fetched[0]!), JSON.stringify(partial));

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: [] } });

    const standing = (await readCommitRuns(own))!.standing!;
    expect(standing.map((stand) => [stand.commit, stand.files, stand.partly, stand.cases])).toEqual([
      [first, ['test/other.test.ts'], undefined, undefined],
      [next, ['test/total.test.ts'], undefined, undefined],
      [next, [], ['test/other.test.ts'], { 'test/other.test.ts': ['one'] }],
    ]);
  });

  it('writes no runs record for a record that holds none, which does not say where its tests stand', async () => {
    const { ci, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await landRun(own, ranAlone(next, 'test/total.test.ts'), worktree);
    await rm(commitRunsFile(own));
    await refetch(home, worktree, next);

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: ['test/total.test.ts'] } });

    expect(await readCommitRuns(own)).toBeUndefined();
  });
  it('stands a kept test the runs record places nowhere where its runs started, assumed', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await landRun(own, inPart(next), worktree);
    // The runs record says where its runs started and lists none of them.
    const runs = commitRunsFile(own);
    const { standing: _standing, ...held } = JSON.parse(await readFile(runs, 'utf8')) as Record<string, unknown>;
    expect(held['over']).toBe(first);
    await writeFile(runs, JSON.stringify({ ...held, landings: [] }));
    await refetch(home, worktree, next);

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: ['test/other.test.ts'] } });

    expect((await readCommitRuns(own))!.standing!.map((stand) => [stand.commit, stand.files, stand.assumed])).toEqual([
      [next, ['test/total.test.ts'], undefined],
      [first, ['test/other.test.ts'], true],
    ]);
  });

  it('moves over a runs record that named another commit than the snapshot when the run landed', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    // A run over a snapshot whose runs record names another commit says where it started, not where its tests stand.
    const runs = commitRunsFile(own);
    await writeFile(runs, JSON.stringify({ ...JSON.parse(await readFile(runs, 'utf8')), commit: 'f'.repeat(40) }));
    await landRun(own, inPart(next), worktree);
    const held = (await readCommitRuns(own))!;
    expect([held.commit, held.over, held.standing]).toEqual([next, first, undefined]);
    await refetch(home, worktree, next);

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: ['test/other.test.ts'], cased: [] } });
    expect(await readCommitRuns(own)).toMatchObject({
      commit: next, over: next, landings: held.landings,
      standing: [{ commit: next, files: ['test/other.test.ts', 'test/total.test.ts'], first: '2026-01-01T00:00:00.000Z', latest: '2026-01-01T00:00:00.000Z', runs: 1 }],
    });
  });

  it('stands a test file where its run landed when that run stopped before the ledger named it', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    await landRun(own, ranAlone(first, 'test/other.test.ts'), worktree);
    const ledger = await readFile(ledgerOf(own));
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await git(worktree, 'commit', '--quiet', '--allow-empty', '-m', 'later');
    const later = await git(worktree, 'rev-parse', 'HEAD');
    await landRun(own, ranAlone(later, 'test/other.test.ts'), worktree);
    // The run stopped once its rows and the runs record were written: the ledger still names the run before it.
    await writeFile(ledgerOf(own), ledger);
    await refetch(home, worktree, next);

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: ['test/other.test.ts'] } });

    const { commit } = (await readTestCoverage(own))!;
    const { places } = testPlaces({ commit, runs: await readCommitRuns(own), tests: ['test/other.test.ts'] });
    expect(places.get('test/other.test.ts')).toMatchObject({ commit: later });
  });

  it('says nothing of where its tests stand when the runs record places a kept test nowhere and names no start', async () => {
    const { ci, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await landRun(own, inPart(next), worktree);
    const runs = commitRunsFile(own);
    const { over: _over, standing: _standing, ...held } = JSON.parse(await readFile(runs, 'utf8')) as Record<string, unknown>;
    await writeFile(runs, JSON.stringify({ ...held, landings: [] }));
    await refetch(home, worktree, next);

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next, kept: ['test/other.test.ts'] } });

    const repinned = (await readCommitRuns(own))!;
    expect([repinned.commit, repinned.over, repinned.standing]).toEqual([next, next, undefined]);
  });
});
