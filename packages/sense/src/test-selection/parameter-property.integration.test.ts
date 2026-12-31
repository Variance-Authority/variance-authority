import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CoverageModule } from './coverage.js';
import { decodeTestCoverage } from './format.js';

/**
 * Loading a class is not constructing it.
 *
 * A compiler writes a field for a constructor's parameter property and maps it
 * to the parameter, which stands in the constructor. The field runs when the
 * class is defined, so read as the constructor's own code it would credit the
 * constructor to every test that only imported the module.
 */

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const fixture = resolve(repository, 'packages/sense/test/fixtures/parameter-property-vitest');
const vitest = resolve(repository, 'node_modules/vitest/vitest.mjs');
const named = (path: string): string => `${relative(repository, fixture)}/${path}`;

let directory: string;
let failure: CoverageModule;

beforeAll(async () => {
  directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-parameter-property-'));
  const coverageFile = resolve(directory, 'coverage.bin');
  await execute(process.execPath, [vitest, 'run', '--config', resolve(fixture, 'vitest.config.ts')], {
    cwd: fixture,
    env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: coverageFile, VARIANCE_AUTHORITY_CACHE: directory },
  });
  const coverage = decodeTestCoverage(await readFile(coverageFile));
  failure = coverage.modules.find((module) => module.file === named('src/failure.ts'))!;
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

/** The test files that entered the function starting on this line, and those that did so as they loaded. */
const enteredAt = (line: number) => {
  const block = failure.blocks.find((candidate) => candidate.kind === 'function' && candidate.startLine === line);
  return { testFiles: block?.testFiles, loadedBy: block?.loadedBy ?? [] };
};

describe('a constructor with a parameter property', () => {
  it('is entered by the test that constructs the class, not by the one that imports it', () => {
    expect(enteredAt(2)).toEqual({ testFiles: [named('test/constructs.test.js')], loadedBy: [] });
  });

  it('is not entered by a call of the function its class is declared in', () => {
    expect(enteredAt(12)).toEqual({ testFiles: [named('test/constructs.test.js')], loadedBy: [] });
  });

  it('holds the premise: both tests called that function', () => {
    expect(enteredAt(10).testFiles).toEqual([named('test/constructs.test.js'), named('test/imports.test.js')]);
  });
});
