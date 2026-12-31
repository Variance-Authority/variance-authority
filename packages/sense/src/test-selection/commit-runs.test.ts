import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { commitRunsAfter, landOn, type CommitRuns } from './commit-runs.js';
import { commitRunsFile, readCommitRuns } from './commit-runs-read.js';
import { commitRunsIn, commitRunsText } from './commit-runs-text.js';
import { decodeExecutionTests } from './execution-format.js';
import { caseSectionsAt } from './case-record.js';
import { encodeAsSetExecutionIndex } from './execution-set-format.js';
import { writeTestCoverage } from './coverage-snapshot.js';
import type { TestCoverage } from './coverage.js';
import { whatLanded } from './landings.js';

/** A run of `files` that instrumented one module: a run that instrumented none records no runs at all. */
function run(commit: string | undefined, files: readonly string[], instrumentation = 'fixture'): TestCoverage {
  return {
    version: 3,
    instrumentation,
    ...(commit === undefined ? {} : { commit }),
    tests: files.map((file) => ({ file, complete: true, preconditions: [] })),
    modules: [{
      file: 'src/a.ts',
      sourceDigest: 'source',
      instrumented: true,
      blocks: [{ ordinal: 0, kind: 'module', digest: 'root', name: '', path: '', startLine: 1, endLine: 1, source: true, testFiles: [...files].sort() }],
    }],
  };
}

/** The cases a run of `tests` kept: one of each of `files`, each entering `src/a.ts`. */
function kept(commit: string, tests: TestCoverage['tests'], files: readonly string[]) {
  const crossings = files.map((_, test) => ({ test, distance: 0 }));
  const modules = [{ file: 'src/a.ts', blocks: [{ kind: 'module' as const, name: '', path: '', startLine: 1, endLine: 1, source: true, crossings }] }];
  return { fresh: encodeAsSetExecutionIndex({ tests: files.map((file) => ({ id: `${file} > one`, file, name: 'one', stopped: false })), modules }), run: { tests, commit } };
}

/** The test files the runs record at `coverageFile` says its landings finished. */
async function landedAt(coverageFile: string): Promise<readonly string[] | undefined> {
  const runs = await readCommitRuns(coverageFile);
  return runs === undefined ? undefined : whatLanded(runs.landings).files;
}

async function recorded(at: string): Promise<{ root: string; coverageFile: string }> {
  const root = await mkdtemp(join(tmpdir(), 'variance-commit-runs-'));
  const coverageFile = join(root, 'coverage.bin');
  await writeTestCoverage(coverageFile, run(at, ['a.test.ts']));
  return { root, coverageFile };
}

describe('the runs recorded at one commit', () => {
  it('names the commit the snapshot was at before the first run at this one', async () => {
    const { root, coverageFile } = await recorded('base');

    await landOn(coverageFile, run('head', ['a.test.ts']), root);

    expect(commitRunsFile(coverageFile)).toBe(join(root, 'coverage.runs.json'));
    expect(await readCommitRuns(coverageFile)).toMatchObject({ commit: 'head', over: 'base', runs: 1 });
    expect(await landedAt(coverageFile)).toEqual(['a.test.ts']);
  });

  it('keeps that commit and adds the files when a shard or a retry runs at the same commit', async () => {
    const { root, coverageFile } = await recorded('base');

    await landOn(coverageFile, run('head', ['b.test.ts']), root);
    const first = await readCommitRuns(coverageFile);
    await landOn(coverageFile, run('head', ['a.test.ts']), root);

    expect(await readCommitRuns(coverageFile)).toMatchObject({ commit: 'head', over: 'base', runs: 2, landings: [first!.landings[0], {}] });
    expect(await landedAt(coverageFile)).toEqual(['a.test.ts', 'b.test.ts']);
  });

  it('names none of the cases of a held file it ran in part when the run kept no cases', async () => {
    // A run that kept no cases leaves the index as it was: every case of the
    // file it holds is the earlier run's, and the landing says this one laid none.
    const { root, coverageFile } = await recorded('base');
    await landOn(coverageFile, run('head', ['a.test.ts']), root);
    const partial = run('head', ['a.test.ts', 'b.test.ts']);

    await landOn(coverageFile, { ...partial, tests: partial.tests.map((test) => ({ ...test, complete: test.file !== 'a.test.ts' })) }, root);

    expect((await readCommitRuns(coverageFile))?.landings.at(-1)).toMatchObject({ files: ['b.test.ts'], partly: ['a.test.ts'], cases: { 'a.test.ts': [] } });
  });

  it('names none of the cases of a held file it ran in part and executed no case of, when the run kept cases', async () => {
    // `-t` matched b's case alone: a.test.ts's every case skipped and its row laid, so it ran in part.
    const { root, coverageFile } = await recorded('base');
    await writeFile(join(root, 'a.test.ts'), '');
    await landOn(coverageFile, run('head', ['a.test.ts']), root, kept('head', run('head', ['a.test.ts']).tests, ['a.test.ts']));
    const partial = run('head', ['a.test.ts', 'b.test.ts']);
    const tests = partial.tests.map((test) => ({ ...test, complete: test.file !== 'a.test.ts' }));

    await landOn(coverageFile, { ...partial, tests }, root, kept('head', tests, ['b.test.ts']));

    expect((await readCommitRuns(coverageFile))?.landings.at(-1)).toMatchObject({ files: ['b.test.ts'], partly: ['a.test.ts'], cases: { 'a.test.ts': [] } });
    expect(decodeExecutionTests(caseSectionsAt(coverageFile).index!).map((test) => test.id)).toEqual(['a.test.ts > one', 'b.test.ts > one']);
  });

  it('starts again at a new commit, laid over the last one', async () => {
    const { root, coverageFile } = await recorded('base');

    await landOn(coverageFile, run('head', ['a.test.ts']), root);
    await landOn(coverageFile, run('next', ['b.test.ts']), root);

    expect(await readCommitRuns(coverageFile)).toMatchObject({ commit: 'next', over: 'head', runs: 1 });
    expect(await landedAt(coverageFile)).toEqual(['b.test.ts']);
  });

  it('refuses a run recorded by other instrumentation over the snapshot, and names no base', async () => {
    // One build records under one set of probes: a snapshot under another is
    // another build's, and the run is refused rather than laid over nothing.
    const { root, coverageFile } = await recorded('base');

    await expect(landOn(coverageFile, run('head', ['a.test.ts'], 'other'), root))
      .rejects.toThrow(/probes `fixture` and the run under `other`/);
    expect((await readCommitRuns(coverageFile))?.over).toBeUndefined();
  });

  it('names the commit it was laid over whatever the history between the two, and asks git nothing', async () => {
    // `older` is a name, not a commit: nothing here is a checkout, and no
    // answer about ancestry is needed to write down what the snapshot stood at.
    const { root, coverageFile } = await recorded('newer');
    await writeFile(
      commitRunsFile(coverageFile),
      JSON.stringify({ commit: 'newer', over: 'elsewhere', first: '', latest: '', runs: 1, files: ['a.test.ts'], standing: [] }),
    );

    await landOn(coverageFile, run('older', ['b.test.ts']), root);

    expect(await readCommitRuns(coverageFile)).toMatchObject({
      commit: 'older',
      over: 'newer',
      standing: [{ commit: 'newer', files: ['a.test.ts'] }],
    });
  });

  it('carries where each test it did not run last ran, across partial runs at two commits', async () => {
    const root = await mkdtemp(join(tmpdir(), 'variance-commit-runs-'));
    const coverageFile = join(root, 'coverage.bin');
    const all = ['far.test.ts', 'near.test.ts', 'other.test.ts'];
    await writeTestCoverage(coverageFile, run('O', all));

    await landOn(coverageFile, run('P', all), root);
    expect(await readCommitRuns(coverageFile)).toMatchObject({ commit: 'P', over: 'O', standing: [] });
    expect(await landedAt(coverageFile)).toEqual(all);

    await landOn(coverageFile, run('H', ['near.test.ts']), root);
    expect(await readCommitRuns(coverageFile)).toMatchObject({
      commit: 'H',
      over: 'P',
      standing: [{ commit: 'P', files: ['far.test.ts', 'other.test.ts'] }],
    });

    await landOn(coverageFile, run('C', ['other.test.ts']), root);
    expect(await readCommitRuns(coverageFile)).toMatchObject({
      commit: 'C',
      over: 'H',
      standing: [
        { commit: 'P', files: ['far.test.ts'] },
        { commit: 'H', files: ['near.test.ts'] },
      ],
    });
    expect(await landedAt(coverageFile)).toEqual(['other.test.ts']);

    // A retry at C keeps the order: `over` is H, and P is older than it.
    await landOn(coverageFile, run('C', ['other.test.ts']), root);
    expect((await readCommitRuns(coverageFile))?.standing).toMatchObject([
      { commit: 'P', files: ['far.test.ts'] },
      { commit: 'H', files: ['near.test.ts'] },
    ]);

    await landOn(coverageFile, run('C', ['far.test.ts']), root);
    expect(await readCommitRuns(coverageFile)).toMatchObject({
      commit: 'C',
      over: 'H',
      standing: [{ commit: 'H', files: ['near.test.ts'] }],
    });
    expect(await landedAt(coverageFile)).toEqual(['far.test.ts', 'other.test.ts']);
  });

  it('carries when the runs at a commit landed with the tests a run at another commit moves off it', () => {
    // When a test last ran is when its run landed. The runs record holds that
    // for the runs at its own commit; a run at the next commit moves the tests
    // it did not run into `standing`, and the time goes with them, as their
    // install does. Nothing works it out again from the commit.
    const tests = (...files: string[]) => files.map((file) => ({ file, complete: true }));
    const atP: CommitRuns = {
      commit: 'P',
      over: 'O',
      latest: '2026-01-02T00:00:00.000Z',
      runs: 2,
      standing: [],
      landings: [{ files: ['a.test.ts', 'b.test.ts', 'c.test.ts'], first: '2026-01-01T00:00:00.000Z', latest: '2026-01-02T00:00:00.000Z', runs: 2 }],
    };
    const atH = commitRunsAfter({ instrumentation: 'fixture', commit: 'P', tests: tests('a.test.ts', 'b.test.ts', 'c.test.ts') }, atP, {
      instrumentation: 'fixture',
      commit: 'H',
      tests: tests('a.test.ts'),
    });
    const ranAtP = { first: '2026-01-01T00:00:00.000Z', latest: '2026-01-02T00:00:00.000Z', runs: 2 };
    expect(atH.standing).toEqual([{ commit: 'P', files: ['b.test.ts', 'c.test.ts'], ...ranAtP }]);

    const atC = commitRunsAfter({ instrumentation: 'fixture', commit: 'H', tests: tests('a.test.ts', 'b.test.ts', 'c.test.ts') }, atH, {
      instrumentation: 'fixture',
      commit: 'C',
      tests: tests('c.test.ts'),
    });
    expect(atC.standing).toEqual([
      { commit: 'P', files: ['b.test.ts'], ...ranAtP },
      { commit: 'H', files: ['a.test.ts'], first: atH.landings[0]!.first, latest: atH.latest, runs: 1 },
    ]);
  });

  it('says it holds part of the suite while only runs that left files out were laid, from nothing on', () => {
    const tests = (...files: string[]) => files.map((file) => ({ file, complete: true }));
    const part = { instrumentation: 'fixture', laid: 'none', part: true } as const;
    const first = commitRunsAfter(undefined, undefined, { ...part, commit: 'P', tests: tests('a.test.ts') });
    expect(commitRunsIn(commitRunsText(first), 'runs').part).toBe(true);
    const snapshot = { instrumentation: 'fixture', commit: 'P', tests: tests('a.test.ts') };
    expect(commitRunsAfter(snapshot, first, { ...part, commit: 'Q', tests: tests('b.test.ts') }).part).toBe(true);
    // A run not known to have left files out ends it, and a narrowed run over a record that never said so does not start it.
    const whole = commitRunsAfter(snapshot, first, { instrumentation: 'fixture', laid: 'none', commit: 'P', tests: tests('a.test.ts') });
    expect(whole.part).toBeUndefined();
    expect(commitRunsAfter(snapshot, whole, { ...part, commit: 'P', tests: tests('a.test.ts') }).part).toBeUndefined();
  });

  it('keeps each run at a commit apart when the runs there land again', () => {
    // Runs at P, then at Q, then at P again: the test only the first runs at P
    // ran stands at P beside the ones the later runs there ran, each at the
    // time of the run that ran it, which the other's never spans.
    const tests = (...files: string[]) => files.map((file) => ({ file, complete: true }));
    const held: CommitRuns = {
      commit: 'P',
      over: 'Q',
      latest: '2026-01-03T00:00:00.000Z',
      runs: 1,
      standing: [{ commit: 'P', files: ['b.test.ts'], first: '2026-01-01T00:00:00.000Z', latest: '2026-01-01T00:00:00.000Z', runs: 1 }],
      landings: [{ files: ['a.test.ts'], first: '2026-01-03T00:00:00.000Z', latest: '2026-01-03T00:00:00.000Z', runs: 1 }],
    };
    const after = commitRunsAfter({ instrumentation: 'fixture', commit: 'P', tests: tests('a.test.ts', 'b.test.ts', 'c.test.ts') }, held, {
      instrumentation: 'fixture',
      commit: 'R',
      tests: tests('c.test.ts'),
    });
    expect(after.standing).toEqual([
      { commit: 'P', files: ['b.test.ts'], first: '2026-01-01T00:00:00.000Z', latest: '2026-01-01T00:00:00.000Z', runs: 1 },
      { commit: 'P', files: ['a.test.ts'], first: '2026-01-03T00:00:00.000Z', latest: '2026-01-03T00:00:00.000Z', runs: 1 },
    ]);
  });

  it('holds no time for a stand written without one, and the runs that land at its commit again keep theirs', () => {
    // A stand that does not say when its tests ran is not dated by the runs
    // that land at its commit later: those are other runs.
    const tests = (...files: string[]) => files.map((file) => ({ file, complete: true }));
    const held: CommitRuns = {
      commit: 'P',
      over: 'Q',
      latest: '2026-01-03T00:00:00.000Z',
      runs: 1,
      standing: [{ commit: 'P', files: ['b.test.ts'] }],
      landings: [{ files: ['a.test.ts'], first: '2026-01-03T00:00:00.000Z', latest: '2026-01-03T00:00:00.000Z', runs: 1 }],
    };
    const after = commitRunsAfter({ instrumentation: 'fixture', commit: 'P', tests: tests('a.test.ts', 'b.test.ts', 'c.test.ts') }, held, {
      instrumentation: 'fixture',
      commit: 'R',
      tests: tests('c.test.ts'),
    });
    expect(after.standing).toEqual([
      { commit: 'P', files: ['b.test.ts'] },
      { commit: 'P', files: ['a.test.ts'], first: '2026-01-03T00:00:00.000Z', latest: '2026-01-03T00:00:00.000Z', runs: 1 },
    ]);
  });

  it('names the files a stand ran in part in code-unit order, whichever of its runs named one first', () => {
    // A record seeded before landings dates neither its landing nor a stand at
    // its commit, so the two are one stand, and each names a file it ran in part.
    const tests = (...files: string[]) => files.map((file) => ({ file, complete: true }));
    const held: CommitRuns = {
      commit: 'P',
      over: 'Q',
      latest: '2026-01-03T00:00:00.000Z',
      runs: 1,
      standing: [{ commit: 'P', files: [], partly: ['z.test.ts'], cases: { 'z.test.ts': ['z1'] } }],
      landings: [{ files: ['b.test.ts'], partly: ['a.test.ts'], cases: { 'a.test.ts': ['a1'] } }],
    };
    const after = commitRunsAfter({ instrumentation: 'fixture', commit: 'P', tests: tests('a.test.ts', 'b.test.ts', 'c.test.ts', 'z.test.ts') }, held, {
      instrumentation: 'fixture',
      commit: 'R',
      tests: tests('c.test.ts'),
    });
    expect(after.standing).toEqual([
      { commit: 'P', files: ['b.test.ts'], partly: ['a.test.ts', 'z.test.ts'], cases: { 'a.test.ts': ['a1'], 'z.test.ts': ['z1'] } },
      { commit: 'Q', files: ['a.test.ts', 'z.test.ts'], assumed: true },
    ]);
  });

  it('lists a test at the commit it runs at when the test last ran there and this run did not', async () => {
    const { root, coverageFile } = await recorded('O');
    await landOn(coverageFile, run('P', ['a.test.ts', 'b.test.ts']), root);
    await landOn(coverageFile, run('Q', ['a.test.ts']), root);

    // Back at P, an older commit: `b` last ran on P's text, which is this one.
    await landOn(coverageFile, run('P', ['a.test.ts']), root);

    expect(await readCommitRuns(coverageFile)).toMatchObject({
      commit: 'P',
      over: 'Q',
      standing: [{ commit: 'P', files: ['b.test.ts'] }],
    });
    expect(await landedAt(coverageFile)).toEqual(['a.test.ts']);
  });

  it('reads no retried landing, and names no texts, outside a checkout, where neither the snapshot nor the run names a commit', async () => {
    const root = await mkdtemp(join(tmpdir(), 'variance-commit-runs-'));
    const coverageFile = join(root, 'coverage.bin');
    await writeTestCoverage(coverageFile, run(undefined, ['a.test.ts']));
    await writeFile(
      commitRunsFile(coverageFile),
      JSON.stringify({ commit: 'H', over: 'P', first: '', latest: '', runs: 1, files: ['a.test.ts'], standing: [] }),
    );

    await landOn(coverageFile, run(undefined, ['b.test.ts']), root);

    const runs = await readCommitRuns(coverageFile);
    expect(runs).toMatchObject({ runs: 1 });
    expect(await landedAt(coverageFile)).toEqual(['b.test.ts']);
    expect(runs).not.toHaveProperty('over');
    expect(runs).not.toHaveProperty('commit');
    expect(runs?.landings?.map((landing) => landing.texts)).toEqual([undefined]);
  });

  it('lists no standing outside a checkout, where a run has no commit', async () => {
    const { root, coverageFile } = await recorded('base');

    await landOn(coverageFile, run(undefined, ['b.test.ts']), root);

    expect((await readCommitRuns(coverageFile))?.standing).toBeUndefined();
  });
});
