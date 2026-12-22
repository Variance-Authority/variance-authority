import { execFile } from 'node:child_process';
import { copyFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { runDirectory } from './runs.fixture.js';

// What the tests of a selected, sharded or partial Playwright run drive: a
// project under `test/fixtures`, recorded through `withTestSelection` into a
// directory of its own for each run. `sharded-files`, three spec files of three
// tests each under `fullyParallel`, unless the test names another.

const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../..');
const fixtures = resolve(here, '../test/fixtures');

/** A spec file of `sharded-files`, by the path the record names it with. */
export const named = (file: string) => `packages/playwright-test/test/fixtures/sharded-files/tests/${file}`;

export interface Run {
  /** Each file the line reporter says ran. */
  readonly ran: readonly string[];
  /** Those files in the order each was first reported, which under one worker is the order they ran in. */
  readonly order: readonly string[];
  readonly stderr: string;
  /** What the run said on stdout and stderr together. */
  readonly output: string;
  readonly code: number;
  readonly coverageFile: string;
}

/**
 * One run of `project` with `args` and `env`. `recorded` is a record the run
 * starts from, copied in so shards never share one; the record then holds what
 * it started from too.
 */
export async function run(
  args: readonly string[],
  { env = {}, recorded, project = 'sharded-files' }: {
    readonly env?: Readonly<Record<string, string>>;
    readonly recorded?: string;
    readonly project?: string;
  } = {},
): Promise<Run> {
  const fixture = resolve(fixtures, project);
  const directory = await runDirectory('variance-authority-playwright-sharded-');
  const coverageFile = resolve(directory, 'coverage.bin');
  if (recorded !== undefined) await copyFile(recorded, coverageFile);
  const done = await promisify(execFile)(
    process.execPath,
    [resolve(repository, 'node_modules/@playwright/test/cli.js'), 'test', '--config', resolve(fixture, 'playwright.config.mjs'), ...args],
    {
      cwd: fixture,
      env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: coverageFile, VARIANCE_AUTHORITY_CACHE: resolve(directory, 'cache'), ...env },
    },
  ).then(
    (output) => ({ ...output, code: 0 }),
    (error: { stdout: string; stderr: string; code: number }) => ({ stdout: error.stdout, stderr: error.stderr, code: error.code }),
  );
  const order = [...new Set([...done.stdout.matchAll(/^\[\d+\/\d+\] tests\/(\S+\.spec\.ts):/gmu)].map((line) => line[1]!))];
  return { ran: [...order].sort(), order, stderr: done.stderr, output: `${done.stdout}${done.stderr}`, code: done.code, coverageFile };
}

/** A run that must pass: what it said, thrown, when it did not. */
export async function passing(args: readonly string[], recorded?: string, project?: string): Promise<Run> {
  const done = await run(args, { ...(recorded === undefined ? {} : { recorded }), ...(project === undefined ? {} : { project }) });
  if (done.code !== 0) throw new Error(`the fixture run exited ${done.code}:\n${done.output}`);
  return done;
}
