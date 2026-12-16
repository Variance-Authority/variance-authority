import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { commitRunsFile, landRun, readCommitRuns } from './commit-runs.js';
import { writeTestCoverage, type TestCoverage } from './index.js';
import { whatLanded } from './landings.js';

/**
 * The runs record's text across builds: a build that keeps no landings reads
 * the files that ran at the record's commit from `files`, and rewrites that
 * list carrying the landings it does not read as they were.
 */

const DAY1 = '2026-01-01T00:00:00.000Z';
const DAY2 = '2026-01-02T00:00:00.000Z';

/** A run of `files` that instrumented one module, each finished unless `partly` names it. */
function run(commit: string, files: readonly string[], partly: readonly string[] = []): TestCoverage {
  return {
    version: 3,
    instrumentation: 'fixture',
    commit,
    tests: files.map((file) => ({ file, complete: !partly.includes(file), preconditions: [] })),
    modules: [{
      file: 'src/a.ts',
      sourceDigest: 'source',
      instrumented: true,
      blocks: [{ ordinal: 0, kind: 'module', digest: 'root', name: '', path: '', startLine: 1, endLine: 1, source: true, testFiles: [...files].sort() }],
    }],
  };
}

async function snapshot(commit?: string): Promise<{ root: string; coverageFile: string }> {
  const root = await mkdtemp(join(tmpdir(), 'variance-commit-runs-text-'));
  const coverageFile = join(root, 'coverage.bin');
  if (commit !== undefined) await writeTestCoverage(coverageFile, run(commit, ['a.test.ts']));
  return { root, coverageFile };
}

describe('the runs record a build that keeps no landings reads', () => {
  it('lists beside the landings the files they finished, and none a run ran only in part, which stands where it stood', async () => {
    const { root, coverageFile } = await snapshot();
    await writeTestCoverage(coverageFile, run('base', ['a.test.ts']));

    await landRun(coverageFile, run('head', ['a.test.ts', 'b.test.ts'], ['a.test.ts']), root);
    await landRun(coverageFile, run('head', ['c.test.ts']), root);

    const written = JSON.parse(await readFile(commitRunsFile(coverageFile), 'utf8')) as Record<string, unknown>;
    expect(written['files']).toEqual(['b.test.ts', 'c.test.ts']);
    expect(written['standing']).toContainEqual(expect.objectContaining({ commit: 'base', files: ['a.test.ts'] }));
  });

  it('is read as that build wrote it once it rewrote the list beside landings it carried unread', async () => {
    const { coverageFile } = await snapshot();
    const standing = [{ commit: 'M', files: ['b.test.ts'] }];
    const landing = { files: ['a.test.ts', 'b.test.ts'], first: DAY1, latest: DAY1, runs: 1, installed: {} };
    const records = {
      // A newer snapshot moved b.test.ts to its commit: the older build placed it there and listed what it kept.
      'a list it narrowed': [
        { commit: 'P', over: 'M', latest: DAY2, runs: 2, files: ['a.test.ts'], standing, landings: [landing] },
        { commit: 'P', over: 'M', latest: DAY2, runs: 2, standing, landings: [{ files: ['a.test.ts'], latest: DAY2, runs: 2 }] },
      ],
      'the list the landings were written beside': [
        { commit: 'P', over: 'M', latest: DAY2, runs: 1, files: ['b.test.ts', 'a.test.ts'], standing: [], landings: [landing] },
        { commit: 'P', over: 'M', latest: DAY2, runs: 1, standing: [], landings: [landing] },
      ],
      // Written by this build before it listed the files beside them.
      'no list': [
        { commit: 'P', over: 'M', latest: DAY2, runs: 1, standing: [], landings: [landing] },
        { commit: 'P', over: 'M', latest: DAY2, runs: 1, standing: [], landings: [landing] },
      ],
    };
    for (const [name, [held, read]] of Object.entries(records)) {
      await writeFile(commitRunsFile(coverageFile), JSON.stringify(held));
      expect(await readCommitRuns(coverageFile), name).toEqual(read);
    }
  });
});

describe('landing over an older runs record', () => {
  it('leaves `standing` absent, rather than guessed, when no record speaks for the snapshot it replaces', async () => {
    const records = {
      'none beside the snapshot': undefined,
      'one naming another commit': { commit: 'elsewhere', over: 'P', first: '', latest: '', runs: 1, files: ['a.test.ts'], standing: [] },
      'one with no start': { commit: 'H', first: '', latest: '', runs: 1, files: ['a.test.ts'], standing: [] },
    };
    for (const [name, held] of Object.entries(records)) {
      const { root, coverageFile } = await snapshot();
      await writeTestCoverage(coverageFile, run('H', ['a.test.ts', 'b.test.ts']));
      if (held !== undefined) await writeFile(commitRunsFile(coverageFile), JSON.stringify(held));

      await landRun(coverageFile, run('C', ['c.test.ts']), root);
      expect((await readCommitRuns(coverageFile))?.standing, name).toBeUndefined();

      // A run observing every test needs no record to say where each stands.
      await landRun(coverageFile, run('C', ['a.test.ts', 'b.test.ts']), root);
      expect((await readCommitRuns(coverageFile))?.standing, name).toEqual([]);
    }
  });

  it('lists a test the record it replaces cannot place at that record\'s start, as assumed', async () => {
    const records = {
      'one written before `standing`': { commit: 'H', over: 'P', first: '', latest: '', runs: 1, files: ['a.test.ts'] },
      'one that does not list a test': { commit: 'H', over: 'P', first: '', latest: '', runs: 1, files: ['a.test.ts'], standing: [] },
    };
    for (const [name, held] of Object.entries(records)) {
      const { root, coverageFile } = await snapshot();
      await writeTestCoverage(coverageFile, run('H', ['a.test.ts', 'b.test.ts']));
      await writeFile(commitRunsFile(coverageFile), JSON.stringify(held));

      await landRun(coverageFile, run('C', ['c.test.ts']), root);

      expect((await readCommitRuns(coverageFile))?.standing, name).toEqual([
        { commit: 'P', files: ['b.test.ts'], assumed: true },
        { commit: 'H', files: ['a.test.ts'], first: '', latest: '', runs: 1 },
      ]);
    }
  });

  it('keeps an assumption where it was made when a later run moves `over`', async () => {
    // A worktree's record copied from its primary checkout at M2, laid over M1,
    // which never said where `b` ran.
    const { root, coverageFile } = await snapshot();
    await writeTestCoverage(coverageFile, run('M2', ['a.test.ts', 'b.test.ts']));
    await writeFile(
      commitRunsFile(coverageFile),
      JSON.stringify({ commit: 'M2', over: 'M1', first: '', latest: '', runs: 1, files: ['a.test.ts'] }),
    );

    await landRun(coverageFile, run('M3', ['c.test.ts']), root);
    await landRun(coverageFile, run('M4', ['a.test.ts']), root);

    expect(await readCommitRuns(coverageFile)).toMatchObject({
      commit: 'M4',
      over: 'M3',
      standing: [
        { commit: 'M1', files: ['b.test.ts'], assumed: true },
        { commit: 'M3', files: ['c.test.ts'] },
      ],
    });
  });
});

describe('an absent or unreadable runs record', () => {
  it('reads as absent where no run listed itself', async () => {
    const { coverageFile } = await snapshot();

    expect(await readCommitRuns(coverageFile)).toBeUndefined();
  });

  it('refuses a record that is there and is not a JSON object, naming the file', async () => {
    const { coverageFile } = await snapshot();

    await writeFile(commitRunsFile(coverageFile), '{"commit": ', 'utf8');
    await expect(readCommitRuns(coverageFile)).rejects.toThrow(`the runs record at ${commitRunsFile(coverageFile)} is not JSON`);
    await writeFile(commitRunsFile(coverageFile), '[]', 'utf8');
    await expect(readCommitRuns(coverageFile)).rejects.toThrow(`the runs record at ${commitRunsFile(coverageFile)} is not a JSON object`);
    await expect(readCommitRuns(coverageFile, 'optional')).resolves.toBeUndefined();
  });

  it('refuses a record that is there and cannot be read, rather than reading it as absent', async () => {
    const { coverageFile } = await snapshot();

    await mkdir(commitRunsFile(coverageFile));
    await expect(readCommitRuns(coverageFile)).rejects.toThrow(`the runs record at ${commitRunsFile(coverageFile)} could not be read`);
    await expect(readCommitRuns(coverageFile, 'optional')).resolves.toBeUndefined();
  });

  it('writes a fresh record over one it cannot read, without `standing`, and says so', async () => {
    const { root, coverageFile } = await snapshot('H');
    await writeTestCoverage(coverageFile, run('H', ['a.test.ts', 'b.test.ts']));
    await writeFile(commitRunsFile(coverageFile), '{"commit": ', 'utf8');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await landRun(coverageFile, run('C', ['a.test.ts']), root);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining(`the runs record at ${commitRunsFile(coverageFile)} is not JSON`));
    } finally {
      warn.mockRestore();
    }
    const written = await readCommitRuns(coverageFile);
    expect(written).toMatchObject({ commit: 'C', over: 'H', runs: 1 });
    expect(whatLanded(written!.landings).files).toEqual(['a.test.ts']);
    expect(written?.standing).toBeUndefined();
  });

  it('lets a failure to write the record surface', async () => {
    const { root, coverageFile } = await snapshot('H');
    await mkdir(commitRunsFile(coverageFile));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await expect(landRun(coverageFile, run('C', ['a.test.ts']), root)).rejects.toThrow();
    } finally {
      warn.mockRestore();
    }
  });
});

describe('what the runs record stores', () => {
  const DAY1 = '2026-01-01T00:00:00.000Z';
  const DAY2 = '2026-01-02T00:00:00.000Z';
  const DAY3 = '2026-01-03T00:00:00.000Z';
  it('reads a record written before landings as one landing of its envelope', async () => {
    const { coverageFile } = await snapshot();
    const standing = [{ commit: 'O', files: ['c.test.ts'] }];
    const records = {
      'two runs': [
        { commit: 'P', over: 'O', first: DAY1, latest: DAY2, runs: 2, files: ['a.test.ts', 'b.test.ts'], standing, installed: {} },
        { commit: 'P', over: 'O', latest: DAY2, runs: 2, standing, landings: [{ files: ['a.test.ts', 'b.test.ts'], first: DAY1, latest: DAY2, runs: 2, installed: {} }] },
      ],
      // A seed was stamped when it was seeded, so its time says nothing of its tests.
      'a seed': [
        { commit: 'P', first: DAY3, latest: DAY3, runs: 0, files: ['a.test.ts'] },
        { commit: 'P', latest: DAY3, runs: 0, landings: [{ files: ['a.test.ts'] }] },
      ],
      'no files': [
        { commit: 'P', first: DAY3, latest: DAY3, runs: 1, files: [], installed: {} },
        { commit: 'P', latest: DAY3, runs: 1, landings: [] },
      ],
    };
    for (const [name, [written, read]] of Object.entries(records)) {
      await writeFile(commitRunsFile(coverageFile), JSON.stringify(written));
      expect(await readCommitRuns(coverageFile), name).toEqual(read);
    }
  });

  it('carries no list of files or install of a record written before landings, and keeps its landing first', async () => {
    const { root, coverageFile } = await snapshot('P');
    await writeFile(
      commitRunsFile(coverageFile),
      JSON.stringify({ commit: 'P', over: 'O', first: DAY1, latest: DAY2, runs: 2, files: ['a.test.ts'], standing: [], installed: {} }),
    );

    await landRun(coverageFile, run('P', ['b.test.ts']), root);

    const written = JSON.parse(await readFile(commitRunsFile(coverageFile), 'utf8')) as Record<string, unknown>;
    expect(Object.keys(written).sort()).toEqual(['commit', 'files', 'landings', 'latest', 'over', 'runs', 'standing']);
    expect(written).toMatchObject({ commit: 'P', over: 'O', runs: 3, files: ['a.test.ts', 'b.test.ts'], landings: [{ files: ['a.test.ts'], first: DAY1, latest: DAY2, runs: 2, installed: {} }, { files: ['b.test.ts'] }] });
  });

  it('refuses a record whose landings or stands do not say what they are, naming the file', async () => {
    const { coverageFile } = await snapshot();
    const named = `the runs record at ${commitRunsFile(coverageFile)}`;
    const records = {
      [`${named} holds \`landings\` that is not a list`]: { commit: 'P', latest: DAY1, runs: 1, landings: {} },
      [`${named} holds a landing with no list of the test files it finished`]: { commit: 'P', latest: DAY1, runs: 1, landings: [{ first: DAY1 }] },
      [`${named} has no list of the test files that ran at its commit`]: { commit: 'P', latest: DAY1, runs: 1 },
      [`${named} holds a \`standing\` that is not a list`]: { commit: 'P', latest: DAY1, runs: 1, landings: [], standing: {} },
      [`${named} holds a \`standing\` entry with no list of test files`]: { commit: 'P', latest: DAY1, runs: 1, landings: [], standing: [{ commit: 'O' }] },
      [`${named} holds a \`standing\` entry that names no commit`]: { commit: 'P', latest: DAY1, runs: 1, landings: [], standing: [{ files: [] }] },
    };
    for (const [refusal, record] of Object.entries(records)) {
      await writeFile(commitRunsFile(coverageFile), JSON.stringify(record));
      await expect(readCommitRuns(coverageFile)).rejects.toThrow(refusal);
    }
  });
});
