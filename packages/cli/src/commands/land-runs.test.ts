import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitRunsFile, readCommitRuns } from '@variance-authority/sense/commit-runs';
import { landRun } from '@variance-authority/sense/landing';
import { readTestCoverage, writeTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { whatLanded } from '@variance-authority/sense/record-upkeep';
import { landJourneys } from './land.js';
import { PROBED, probedModule } from './mainline-fixture.js';

/**
 * The runs record a landing leaves beside the snapshot it lands on.
 *
 * A fold of shards is one run of the suite at the shards' commit, so it is
 * recorded by the rules a runner's `landRun` records a run by. The record
 * before it is laid down here by the real `landRun`, and the fold by the real
 * landing, so the two writers are held to one rule by what they wrote.
 */

/** Once set, the landing's last rename, of its runs record over the one beside the snapshot, fails. */
const interrupted = vi.hoisted(() => ({ runs: false }));

vi.mock('node:fs/promises', async (original) => {
  const actual = await original<typeof import('node:fs/promises')>();
  return {
    ...actual,
    rename: async (...args: Parameters<typeof actual.rename>) => {
      if (interrupted.runs && String(args[1]).endsWith('.runs.json')) {
        throw Object.assign(new Error('EIO: i/o error, rename'), { code: 'EIO' });
      }
      return actual.rename(...args);
    },
  };
});

let home: string;
let into: string;

beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'variance-land-runs-')));
  into = join(home, 'coverage.bin');
  // A checkout whose files are the commit's: a run it cannot say that of is kept apart from the commits' record.
  git('init', '--quiet');
  await writeFile(join(home, '.git/info/exclude'), '*\n');
  await mkdir(join(home, 'src'));
  await writeFile(join(home, 'src/probed.ts'), PROBED);
  git('add', '--force', 'src/probed.ts');
  P = commit('P');
  H = commit('H');
  C = commit('C');
});

afterEach(async () => {
  interrupted.runs = false;
  await rm(home, { recursive: true, force: true });
});

const git = (...args: string[]) => execFileSync('git', args, { cwd: home, stdio: 'pipe', encoding: 'utf8' }).trim();

/** Three commits in a line, each holding the probed module; a run at one of them names it. */
let P: string;
let H: string;
let C: string;

function commit(message: string): string {
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '--allow-empty', '-m', message);
  return git('rev-parse', 'HEAD');
}

const ALL = ['far.test.ts', 'near.test.ts', 'other.test.ts'];

/** Check `commit` out, as the job that ran there had it; one the fixture did not make leaves the tree alone. */
function at(commit: string): void {
  if ([P, H, C].includes(commit)) git('checkout', '--quiet', '--detach', commit);
}

/** A run of `files` that instrumented one module: `landRun` records no runs for a run that instrumented none. */
function run(commit: string, files: readonly string[], instrumentation = 'fixture'): TestCoverage {
  return {
    version: 3,
    instrumentation,
    commit,
    tests: files.map((file) => ({ file, complete: true, preconditions: [] })),
    modules: [probedModule(files)],
  };
}

/** Land `runs` as shards, one snapshot each, over the snapshot at `into`. */
async function land(...runs: TestCoverage[]): Promise<void> {
  const shards = await Promise.all(
    runs.map(async (shard, index) => {
      const path = join(home, `shard-${index}.bin`);
      await writeTestCoverage(path, shard);
      return path;
    }),
  );
  at(runs[0]!.commit!);
  await landJourneys(home, shards, into);
}

/** The test files the landings of the runs record at `into` finished. */
async function landedFiles(): Promise<readonly string[] | undefined> {
  const runs = await readCommitRuns(into);
  return runs === undefined ? undefined : whatLanded(runs.landings).files;
}

/** P ran every test, then H ran `near` alone. */
async function partial(): Promise<void> {
  at(P);
  await landRun(into, run(P, ALL), home);
  at(H);
  await landRun(into, run(H, ['near.test.ts']), home);
}

describe('a landing records its fold as one run at the shards\' commit', () => {
  it('at a new commit, names the commit the snapshot stood at and carries where every other test last ran', async () => {
    await partial();

    await land(run(C, ['other.test.ts']));

    expect(await readCommitRuns(into)).toMatchObject({
      commit: C,
      over: H,
      runs: 1,
      standing: [
        { commit: P, files: ['far.test.ts'] },
        { commit: H, files: ['near.test.ts'] },
      ],
    });
    expect(await landedFiles()).toEqual(['other.test.ts']);
  });

  it('lands the fold once for each class of machine its shards ran on, as each shard\'s own landing named it', async () => {
    const runner = { arch: 'x64', cores: 4, workers: 3 };
    const laptop = { arch: 'arm64', cores: 12, workers: 3 };
    const shards = [join(home, 'shard-a.bin'), join(home, 'shard-b.bin')];
    await landRun(shards[0]!, { ...run(C, ['far.test.ts', 'near.test.ts']), machine: runner }, home);
    await landRun(shards[1]!, { ...run(C, ['other.test.ts']), machine: laptop }, home);

    await landJourneys(home, shards, into);

    const { landings } = (await readCommitRuns(into))!;
    expect(landings.map((landing) => [landing.files, landing.machine])).toEqual([[['far.test.ts', 'near.test.ts'], runner], [['other.test.ts'], laptop]]);
  });

  it('at the commit the record already names, is one more run there: the files join and the base is kept', async () => {
    await partial();
    const before = await readCommitRuns(into);
    const atP = before!.standing![0]!;
    expect(atP).toEqual({ commit: P, files: ['far.test.ts', 'other.test.ts'], first: expect.any(String), latest: atP.first, runs: 1, installed: {}, texts: {} });

    await land(run(H, ['other.test.ts']));

    expect(await readCommitRuns(into)).toEqual({
      commit: H,
      over: P,
      latest: expect.any(String),
      runs: 2,
      // Each run keeps its own time: the first is not dated by the second.
      landings: [...before!.landings, { files: ['other.test.ts'], first: expect.any(String), latest: expect.any(String), runs: 1 }],
      standing: [{ ...atP, files: ['far.test.ts'] }],
    });
    expect(await landedFiles()).toEqual(['near.test.ts', 'other.test.ts']);
  });

  it('leaves `standing` absent when no record says where the tests it did not run last ran', async () => {
    await partial();
    await rm(commitRunsFile(into));

    await land(run(C, ['other.test.ts']));

    const runs = await readCommitRuns(into);
    expect(runs).toMatchObject({ commit: C, over: H });
    expect(whatLanded(runs!.landings).files).toEqual(['other.test.ts']);
    expect(runs).not.toHaveProperty('standing');
  });

  it('names none of the cases of a held file its shards ran in part when they kept no cases', async () => {
    // Shards that kept no cases lay none: every case the index holds of the file is the earlier run's.
    await partial();
    const shard = run(H, ['near.test.ts', 'other.test.ts']);

    await land({ ...shard, tests: shard.tests.map((test) => ({ ...test, complete: test.file !== 'near.test.ts' })) });

    expect((await readCommitRuns(into))?.landings.at(-1)).toMatchObject({ files: ['other.test.ts'], partly: ['near.test.ts'], cases: { 'near.test.ts': [] } });
  });

  it('says every test stands where it ran when the shards between them ran every test', async () => {
    await partial();

    await land(run(C, ['far.test.ts', 'near.test.ts']), run(C, ['other.test.ts']));

    expect(await readCommitRuns(into)).toMatchObject({ commit: C, over: H, standing: [] });
    expect(await landedFiles()).toEqual(ALL);
  });

  it('refuses a snapshot recorded by other probes, and leaves its runs as they were', async () => {
    await partial();
    const before = await readCommitRuns(into);

    await expect(land(run(C, ['other.test.ts'], 'other probes'))).rejects.toThrow(
      /probes `fixture` and the run under `other probes`[^]*another build; delete it and land again/,
    );

    expect(await readCommitRuns(into)).toEqual(before);
  });

  it('names the commit it was laid over as it stands, from a root that is not a checkout', async () => {
    // `home` is outside any repository, as a landing with `--into` from a CI
    // job's scratch directory is: nobody here could say which commit is older.
    await rm(join(home, '.git'), { recursive: true });
    expect(() => git('rev-parse', '--git-dir')).toThrow();
    const local = 'a'.repeat(40);
    const fetched = 'b'.repeat(40);
    await land(run(local, ALL));

    await land(run(fetched, ['other.test.ts']));

    expect(await readCommitRuns(into)).toMatchObject({
      commit: fetched,
      over: local,
      standing: [{ commit: local, files: ['far.test.ts', 'near.test.ts'] }],
    });
    expect(await landedFiles()).toEqual(['other.test.ts']);
  });

  it('writes a runs record it cannot read afresh, as a runner does, and says so naming it', async () => {
    await partial();
    await writeFile(commitRunsFile(into), '{ not json');
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    let said: string;
    try {
      await land(run(C, ['other.test.ts']));
    } finally {
      said = stderr.mock.calls.map(([line]) => String(line)).join('');
      stderr.mockRestore();
    }

    expect((await readTestCoverage(into)).commit).toBe(C);
    const runs = await readCommitRuns(into);
    expect(runs).toMatchObject({ commit: C, over: H });
    expect(whatLanded(runs!.landings).files).toEqual(['other.test.ts']);
    expect(runs).not.toHaveProperty('standing');
    expect(said).toContain(
      `variance: the runs record at ${commitRunsFile(into)} is not JSON`,
    );
  });

  it('landed again after the record was not renamed, names the commit the interrupted landing was laid over, and where each test stood there', async () => {
    await partial();
    interrupted.runs = true;
    await expect(land(run(C, ['other.test.ts']))).rejects.toThrow('EIO');
    // The snapshot landed and the record beside it is still the one before.
    expect((await readTestCoverage(into)).commit).toBe(C);
    expect(await readCommitRuns(into)).toMatchObject({ commit: H, over: P });
    interrupted.runs = false;

    await land(run(C, ['other.test.ts']));

    // The record the interrupted landing left still says where each test
    // stood over H, and the retry carries it as a landing that finished would.
    expect(await readCommitRuns(into)).toMatchObject({
      commit: C,
      over: H,
      runs: 1,
      standing: [
        { commit: P, files: ['far.test.ts'] },
        { commit: H, files: ['near.test.ts'] },
      ],
    });
    expect(await landedFiles()).toEqual(['other.test.ts']);
  });

  it('leaves no staged file beside the snapshot or the record', async () => {
    await partial();

    await land(run(C, ['other.test.ts']));

    expect((await readdir(home)).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });
});
