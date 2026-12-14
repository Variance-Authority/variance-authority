import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { compareOutcomes, type OutcomeComparison } from '../story/outcomes.js';
import { caseSectionsAt } from './case-record.js';
import { readingsOf } from './case-readings.js';
import { openSetExecutionIndex } from './execution-set-format.js';

// A case retried once: its first attempt took one branch and threw, its retry
// took another and passed. One run is all the record has, so the attempts
// themselves are what the comparison reads.

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const fixture = resolve(repository, 'packages/sense/test/fixtures/parting-jest');

describe('the attempts of a case Jest retried, compared', () => {
  let directory: string;
  let compared: (name: string) => OutcomeComparison | undefined;

  beforeAll(async () => {
    directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-parting-jest-'));
    const coverageFile = resolve(directory, 'coverage.bin');
    await execute(process.execPath, [resolve(repository, 'node_modules/jest/bin/jest.js'), '--config', resolve(fixture, 'jest.config.mjs'), '--watchman=false'], {
      cwd: fixture,
      env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: coverageFile, VARIANCE_AUTHORITY_CACHE: directory, VARIANCE_AUTHORITY_JEST_CACHE: resolve(directory, 'cache') },
    });
    const { index, readings } = caseSectionsAt(coverageFile, ['index', 'readings']);
    const tests = openSetExecutionIndex(index!).tests;
    compared = (name) => {
      const test = tests.find((each) => each.name === name);
      expect(test, `${name} among ${tests.map((each) => each.name).join(', ')}`).toBeDefined();
      const read = readings === undefined ? undefined : readingsOf(readings, index, test!.id);
      return read === undefined ? undefined : compareOutcomes({ file: test!.file, name, readings: read });
    };
  }, 120_000);

  afterAll(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('names the branch the failed attempt took and the passing one did not', () => {
    const comparison = compared('reads the stock');
    expect(comparison).toMatchObject({ passed: 1, threw: 1 });
    expect(comparison!.onlyThrew.map((region) => region.name)).toContain('fromCache');
    expect(comparison!.onlyPassed.map((region) => region.name)).toContain('fromWarehouse');
  });

  it('tells nothing apart for attempts that ran the same code', () => {
    const comparison = compared('fails once over the same code');
    expect(comparison).toMatchObject({ passed: 1, threw: 1, onlyPassed: [], onlyThrew: [], moved: [] });
  });

  it('keeps no reading of a case that ran once', () => {
    expect(compared('runs once')).toBeUndefined();
  });
});
