import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { delimiter, dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it } from 'vitest';
import { decodeTestCoverage } from './format.js';
import type { StartedPrograms } from './started-programs.js';

/**
 * What each runner's record holds of the Node programs its test files started:
 * the module that made each start, and the program. The same test files run
 * under every runner.
 */

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const fixture = resolve(repository, 'packages/sense/test/fixtures/started');
const at = (path: string): string => `${relative(repository, fixture)}/${path}`;
const module = (path: string): string => resolve(repository, 'node_modules', path);
const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

/** One run of the fixture, and what its record holds of each test file's starts. */
async function record(args: readonly string[], options = ''): Promise<Record<string, StartedPrograms | undefined>> {
  const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-started-'));
  temporary.push(directory);
  const coverageFile = resolve(directory, 'coverage.bin');
  const { VARIANCE_AUTHORITY_RECORDING: _open, ...environment } = process.env;
  await execute(process.execPath, [...args], {
    cwd: fixture,
    env: {
      ...environment,
      NODE_OPTIONS: options,
      PATH: `${resolve(fixture, 'programs/bin')}${delimiter}${process.env['PATH']}`,
      VARIANCE_AUTHORITY_COVERAGE: coverageFile,
      VARIANCE_AUTHORITY_CACHE: directory,
      VARIANCE_AUTHORITY_JEST_CACHE: resolve(directory, 'jest'),
    },
  });
  const { tests } = decodeTestCoverage(await readFile(coverageFile));
  return Object.fromEntries(tests.map(({ file, startedPrograms }) => [relative(fixture, resolve(repository, file)), startedPrograms]));
}

const from = (caller: string, ...programs: (string | null)[]) =>
  programs.map((program) => ({ caller: at(caller), program }));

const SHARED = {
  'test/afterwards.case.js': from('test/start.js', at('programs/afterwards.mjs')),
  'test/helped.case.js': from('test/start.js', at('programs/helped.mjs')),
  'test/none.case.js': [],
  // Not found on the `PATH` the test set, so nothing started.
  'test/path.case.js': [],
  'test/unnamed.case.js': from('test/unnamed.case.js', null, 'node_modules/typescript/bin/tsc'),
  'test/ways.case.js': from(
    'test/ways.case.js',
    // The two that go through a shell.
    null,
    ...['exec-file-sync', 'exec-file', 'fork', 'promisified', 'spawn-sync', 'spawn']
      .map((name) => at(`programs/${name}.mjs`)),
  ),
};

/** By program, as text: the order of a record's starts means nothing. */
const inOrder = (held: Record<string, StartedPrograms | undefined>): unknown =>
  Object.fromEntries(Object.entries(held).map(([file, started]) =>
    [file, Array.isArray(started) ? started.map((start) => JSON.stringify(start)).sort() : started]));

describe('the Node programs a test file started, in the record', () => {
  it('Vitest', async () => {
    expect(inOrder(await record([module('vitest/vitest.mjs'), 'run', '--config', 'vitest.config.mjs']))).toEqual(inOrder(SHARED));
  });

  it('Rstest', async () => {
    expect(inOrder(await record([module('@rstest/core/bin/rstest.js'), 'run', '-c', resolve(fixture, 'rstest.config.mjs')]))).toEqual(inOrder(SHARED));
  });

  it('Jest, one worker running every file, native modules included', async () => {
    const held = await record(
      [module('jest/bin/jest.js'), '--config', resolve(fixture, 'jest.config.mjs'), '--watchman=false', '--runInBand'],
      '--experimental-vm-modules',
    );
    expect(inOrder(held)).toEqual(inOrder({
      ...SHARED,
      'test/native.esm.mjs': from('test/native.esm.mjs', at('programs/helped.mjs')),
      // Jest hands a test a copy of `process.env`, so the program is found on the `PATH` the test did not change.
      'test/path.case.js': from('test/path.case.js', at('programs/bin/on-path')),
    }));
  });

  it('node:test', async () => {
    expect(inOrder(await record(['node-test.mjs'], `--import ${pathToFileURL(resolve(fixture, 'node-globals.mjs')).href}`))).toEqual(inOrder(SHARED));
  });
});
