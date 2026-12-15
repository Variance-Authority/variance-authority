import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RecordedAttempt } from './attempts-record.js';
import { recordedAttemptsAt } from './case-record.js';
import { decodeExecutionIndex } from './execution-format.js';
import type { ExecutionTest } from './reverse.js';

// One file per runner whose first attempts end in every way a body cannot
// tell: stopped by the runner's limit while the body is still running or never
// answers, failed softly, failed through `done`, failed in a hook. Each is
// followed by a second attempt, and the record has to say what the runner said.

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const bin = (path: string): string => resolve(repository, 'node_modules', path);

interface Runner {
  readonly args: (fixture: string) => readonly string[];
  readonly env?: (directory: string) => NodeJS.ProcessEnv;
  /** How each attempt of each retried case ended, by the case's name. */
  readonly ended: Readonly<Record<string, readonly string[]>>;
  /** Whether the runner times each attempt, or only the case. */
  readonly timed: boolean;
  /** Whether a case can skip once it runs: one declared skipped never runs, so the record has no row of it. */
  readonly skips: boolean;
  /** The cases its fixture runs at once, beside each other. */
  readonly beside: readonly string[];
  /**
   * Which attempts the runner counts the assertions of, the name of the case
   * whose `afterEach` failed once, where it has one, and, where it counts each
   * try, what the cases on the context's own expect read.
   */
  readonly counted: {
    readonly attempts: 'each' | 'last';
    readonly hooked?: string;
    readonly own?: readonly (number | undefined)[];
    readonly both?: readonly (number | undefined)[];
    readonly late?: readonly (number | undefined)[];
  };
}

const own = { 'asserts on its own expect and then passes without': ['failed', 'passed'] };
const beside = ['asserts on the shared expect beside another', 'asserts on its own expect beside another'];

const stopped = {
  'answers late and then passes': ['failed', 'passed'],
  'never answers and then passes': ['failed', 'passed'],
  'fails twice': ['failed', 'failed'],
};

const runners: Readonly<Record<'vitest' | 'jest' | 'rstest', Runner>> = {
  vitest: {
    args: (fixture) => [bin('vitest/vitest.mjs'), 'run', '--config', resolve(fixture, 'vitest.config.ts')],
    ended: {
      ...stopped,
      'fails softly and then passes': ['failed', 'passed'],
      'hooked > fails in afterEach and then passes': ['failed', 'passed'],
      'fails and then skips': ['failed', 'skipped'],
      ...own,
    },
    timed: true,
    skips: true,
    beside,
    counted: { attempts: 'each', hooked: 'hooked > fails in afterEach and then passes', own: [1, 0], both: [2], late: [2] },
  },
  jest: {
    args: (fixture) => [bin('jest/bin/jest.js'), '--config', resolve(fixture, 'jest.config.mjs'), '--watchman=false'],
    env: (directory) => ({ VARIANCE_AUTHORITY_JEST_CACHE: resolve(directory, 'cache') }),
    ended: {
      ...stopped,
      'fails through done and then passes': ['failed', 'passed'],
      'hooked fails in afterEach and then passes': ['failed', 'passed'],
    },
    timed: false,
    skips: false,
    beside: [`at once ${beside[0]!}`, 'at once asserts and ends first'],
    counted: { attempts: 'last', hooked: 'hooked fails in afterEach and then passes' },
  },
  rstest: {
    args: (fixture) => [bin('@rstest/core/bin/rstest.js'), 'run', '-c', resolve(fixture, 'rstest.config.mjs')],
    ended: { ...stopped, ...own },
    timed: false,
    skips: true,
    beside,
    // Rstest adds the context's own count into the shared one once a try that
    // used it passes, and not when it fails, so no try that took the context's
    // expect reads a count, whether or not it asserted on it.
    counted: { attempts: 'each', own: [undefined, undefined], both: [undefined], late: [undefined] },
  },
};

describe.each(Object.entries(runners))('the attempts %s reports', (runnerName, runner) => {
  const fixture = resolve(repository, 'packages/sense/test/fixtures', `attempts-${runnerName}`);
  let directory: string;
  let tests: readonly ExecutionTest[];
  let attempts: readonly RecordedAttempt[] | undefined;

  beforeAll(async () => {
    directory = await mkdtemp(resolve(tmpdir(), `variance-authority-attempts-${runnerName}-`));
    const coverageFile = resolve(directory, 'coverage.bin');
    // The run fails on purpose: one case fails both of its attempts.
    await execute(process.execPath, runner.args(fixture), {
      cwd: fixture,
      env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: coverageFile, VARIANCE_AUTHORITY_CACHE: directory, ...runner.env?.(directory) },
    }).catch(() => undefined);
    tests = decodeExecutionIndex(await readFile(coverageFile)).tests;
    attempts = recordedAttemptsAt(coverageFile, tests.map((test) => test.id));
  }, 120_000);

  afterAll(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  const rowsOf = (name: string): readonly RecordedAttempt[] => {
    const found = tests.filter((test) => test.name === name);
    expect(found.length, `${name} among ${tests.map((test) => test.name).join(', ')}`).toBeGreaterThan(0);
    return attempts!.filter((row) => found.some((test) => test.id === row.case));
  };

  it('keeps each attempt as the runner ended it, whatever the body did', () => {
    const kept = Object.fromEntries(Object.keys(runner.ended).map((name) => [name, rowsOf(name).map((row) => row.ended)]));
    expect(kept).toEqual(runner.ended);
  });

  it('reads back how each case ended: one that passed, one that failed and one the runner skipped', () => {
    const ended = runner.skips ? ['runs once', 'fails', 'is skipped'] : ['runs once', 'fails'];
    const ends = Object.fromEntries(ended.map((name) => [name, rowsOf(name).at(-1)?.ended]));
    expect(ends).toEqual({ 'runs once': 'passed', fails: 'failed', ...(runner.skips ? { 'is skipped': 'skipped' } : {}) });
    if (!runner.skips) expect(tests.map((test) => test.name)).not.toContain('is skipped');
  });

  it('keeps the one end of a case that ran once, and no row of a name two declarations share', () => {
    const once = [
      'runs once',
      'passes without asserting',
      'waits for the late answer',
      'fails',
      ...(runner.skips ? ['is skipped'] : []),
      ...runner.beside,
      ...(runner.counted.attempts === 'each' ? ['asserts on both expects and passes', 'asserts again once it failed', 'asserts again once it passed', 'fails and then asserts on its own expect'] : []),
    ];
    for (const name of once.slice(0, 3)) expect(rowsOf(name).map(({ attempt, ended }) => [attempt, ended]), name).toEqual([[1, 'passed']]);
    const named = new Set([...Object.keys(runner.ended), ...once].flatMap((name) => rowsOf(name)));
    expect(attempts!.filter((row) => !named.has(row))).toEqual([]);
  });

  it('names what the runner stopped an attempt with', () => {
    const [first, second] = rowsOf('answers late and then passes');
    expect(first!.message).toMatch(/timed? ?out|timeout/iu);
    expect(second!.message).toBeUndefined();
  });

  it('times an attempt only where the runner did', () => {
    for (const row of attempts!) {
      if (runner.timed) expect(Number.isFinite(row.duration) && row.duration! >= 0, `${row.case} ${row.attempt}`).toBe(true);
      else expect(row.duration, `${row.case} ${row.attempt}`).toBeUndefined();
    }
  });

  it('counts the assertions of each attempt its runner counted, a pass that ran none as zero, and leaves the count absent where nobody counted', () => {
    const counts = (name: string) => rowsOf(name).map((row) => row.assertions);
    expect({ once: counts('runs once'), none: counts('passes without asserting') }).toEqual({ once: [1], none: [0] });
    const { attempts: which, hooked } = runner.counted;
    if (hooked !== undefined) expect(counts(hooked)).toEqual(which === 'each' ? [1, 1] : [undefined, 1]);
    expect(counts('fails twice')).toEqual(which === 'each' ? [1, 1] : [undefined, undefined]);
  });

  it.runIf(runner.counted.attempts === 'each')('counts what a try\'s finish and failure callbacks assert as the try\'s', () => {
    const counts = (name: string) => rowsOf(name).map((row) => row.assertions);
    expect({ failed: counts('asserts again once it failed'), passed: counts('asserts again once it passed') }).toEqual({ failed: [2], passed: [2] });
  });

  it('counts no case run at once beside another, whose count the runner shares with it', () => {
    expect(runner.beside.map((name) => rowsOf(name).map((row) => row.assertions))).toEqual(runner.beside.map(() => [undefined]));
  });

  it.runIf(runner.counted.attempts === 'each')('counts a try on both expects apart from the tries before it, and no concurrent case', () => {
    const counts = (name: string) => rowsOf(name).map((row) => row.assertions);
    expect({ own: counts(Object.keys(own)[0]!), both: counts('asserts on both expects and passes'), shared: counts(beside[0]!), beside: counts(beside[1]!), late: counts('fails and then asserts on its own expect') })
      .toEqual({ own: runner.counted.own, both: runner.counted.both, shared: [undefined], beside: [undefined], late: runner.counted.late });
  });
});
