import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, describe, expect, it } from 'vitest';
import { readTestCoverage } from './coverage-snapshot.js';
import { selectTestFiles } from './file-readers.js';

// One test file two projects run, each entering a function of its own, recorded
// through the real seams: a run of every project, then a run of one.
const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const directories: string[] = [];

afterAll(async () => {
  await Promise.all(directories.map((directory) => rm(directory, { recursive: true, force: true })));
});

const RUNNERS = [
  { runner: 'Vitest', fixture: 'env-projects-vitest', bin: 'vitest/vitest.mjs', args: ['run', '--config', 'vitest.config.ts'], only: (names: readonly string[]) => names.flatMap((name) => ['--project', name]) },
  { runner: 'Jest', fixture: 'env-projects-jest', bin: 'jest/bin/jest.js', args: ['--config', 'jest.config.mjs', '--watchman=false'], only: (names: readonly string[]) => (names.length === 0 ? [] : ['--selectProjects', ...names]) },
] as const;

describe.each(RUNNERS)('a file two $runner projects run', ({ runner, fixture, bin, args, only }) => {
  const at = `packages/sense/test/fixtures/${fixture}`;

  /** The record the runs of `chosen` left, one after another; a run of no names takes every project. */
  const recordAfter = (...chosen: readonly (readonly string[])[]): Promise<string> => recordOf(chosen.map(only));

  /** The record left by runs under these arguments, one after another. */
  async function recordOf(runs: readonly (readonly string[])[]): Promise<string> {
    const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-left-out-'));
    directories.push(directory);
    const coverageFile = resolve(directory, 'coverage.bin');
    for (const own of runs) {
      await promisify(execFile)(
        process.execPath,
        [resolve(repository, 'node_modules', bin), ...(own[0] === 'related' ? [...own, '--run', ...args.slice(1)] : [...args, ...own])],
        {
          cwd: resolve(repository, at),
          env: {
            ...process.env,
            VARIANCE_AUTHORITY_COVERAGE: coverageFile,
            VARIANCE_AUTHORITY_CACHE: directory,
            VARIANCE_AUTHORITY_JEST_CACHE: resolve(directory, 'cache'),
          },
        },
      );
    }
    return coverageFile;
  }

  /** The tests an edit to `line` of the source selects. */
  async function selectedBy(coverageFile: string, line: number): Promise<readonly string[]> {
    const path = `${at}/src/which.ts`;
    return selectTestFiles(coverageFile, `--- a/${path}\n+++ b/${path}\n@@ -${line} +${line} @@\n-  old\n+  new\n`);
  }

  const whole = async (coverageFile: string): Promise<boolean | undefined> =>
    (await readTestCoverage(coverageFile)).tests.find(({ file }) => file === `${at}/test/which.case.ts`)?.complete;

  // Lines of the fixture's source: the body of `mobile` and the body of `desktop`.
  const MOBILE = 2;
  const DESKTOP = 6;

  it('is selected by an edit only the project a later run left out enters', async () => {
    const coverageFile = await recordAfter([], ['mobile']);
    expect(await selectedBy(coverageFile, DESKTOP)).toEqual([`${at}/test/which.case.ts`]);
  }, 120_000);

  // Neither run has the other's setup file, and no run had both.
  it('keeps what one project entered when the next run is of another alone', async () => {
    const coverageFile = await recordAfter(['desktop'], ['mobile']);
    expect(await selectedBy(coverageFile, DESKTOP)).toEqual([`${at}/test/which.case.ts`]);
    expect(await selectedBy(coverageFile, MOBILE)).toEqual([`${at}/test/which.case.ts`]);
  }, 120_000);

  it('is whole once every project that takes it ran, whichever other project did not', async () => {
    expect(await whole(await recordAfter([], ['mobile'], ['mobile', 'desktop']))).toBe(true);
  }, 120_000);

  it('still narrows in a record one project alone feeds', async () => {
    const coverageFile = await recordAfter(['mobile'], ['mobile']);
    expect(await selectedBy(coverageFile, DESKTOP)).toEqual([]);
    expect(await selectedBy(coverageFile, MOBILE)).toEqual([`${at}/test/which.case.ts`]);
  }, 120_000);

  // The command line speaks after the configuration: it replaces Vitest's
  // reporters, and the patterns of every Jest project.
  it('keeps what a left-out project entered, whatever the command line replaced', async () => {
    const replaced = runner === 'Vitest' ? ['--reporter=dot'] : ['--testMatch', '**/test/*.case.ts'];
    const first = runner === 'Vitest' ? 'desktop' : 'elsewhere';
    const coverageFile = await recordOf([[...only([first]), ...replaced], [...only(['mobile']), ...replaced]]);
    expect(await selectedBy(coverageFile, DESKTOP)).toEqual([`${at}/test/which.case.ts`]);
  }, 120_000);

  // Vitest cuts file and project pairs here, as `--changed` and `--last-failed`
  // do, and no project filter is on.
  it.runIf(runner === 'Vitest')('keeps what a project entered that `related` left out', async () => {
    const coverageFile = await recordOf([[], ['related', 'src/for-mobile.ts']]);
    expect(await whole(coverageFile)).toBe(false);
    expect(await selectedBy(coverageFile, DESKTOP)).toEqual([`${at}/test/which.case.ts`]);
  }, 120_000);

  it.runIf(runner === 'Jest')('is whole again once the command line no longer gives the file to a project', async () => {
    const coverageFile = await recordOf([[...only(['elsewhere']), '--testMatch', '**/test/*.case.ts'], []]);
    expect(await whole(coverageFile)).toBe(true);
  }, 120_000);
});
