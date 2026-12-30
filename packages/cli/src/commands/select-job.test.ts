import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { recordOfCases } from '@variance-authority/sense/cases';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { indexOutput } from './index-command.js';
import { blockIndexUpdate } from './select-tested.fixture.js';
import { selectOutput, selectSuite } from './select-command.js';

// The fixtures have no mainline, which a CI run refuses to do without.
vi.mock('ci-info', () => ({ isCI: false }));

/**
 * `variance select --suite <job>`. A job is a command, not a test file, so no
 * import reaches it and a doubt cannot be answered by imports: every doubt runs
 * it, and the answer says so and why.
 */

const SOURCE = 'export const a = 1;\n';

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-job-cache-')));
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** The one answer a job in doubt gets: nothing skipped, no closed list to run, and the reason said. */
async function runs(root: string, asked: { since?: string } = {}): Promise<string> {
  const selection = await selectSuite({ root, suite: 'build', ...asked });
  expect([...selection.skip]).toEqual([]);
  expect(selection.only).toBeUndefined();
  expect(selection.reading.fell).toBeUndefined();
  const { out, err } = await selectOutput({ cwd: root, format: 'plain', suite: 'build', ...asked });
  expect(out).toBe('');
  return err;
}

describe('a job the record cannot answer for', () => {
  it('runs with no record, and says why', async () => {
    const { root } = checkout();
    write(root, 'src/a.ts', 'export const a = 2;\n');

    const at = testCoverageFile(root, { suite: 'build' });
    expect(await runs(root)).toContain(`skipping nothing: no execution journal at ${at}, so the job runs.\n`);
  });

  it('runs with no record and nothing changed', async () => {
    const { root } = checkout();

    expect(await runs(root)).toContain('so the job runs.\n');
  });

  it('runs when its record holds no coverage', async () => {
    const { root } = checkout();
    uncovered(root);

    expect(await runs(root)).toContain(', so the job runs.\n');
  });

  it('runs when its command failed, which leaves its record incomplete', async () => {
    const { root, commit } = checkout();
    await record(root, commit, false);

    expect(await runs(root)).toContain('skipping nothing: the journal holds no whole observation of the job, so the job runs.\n');
  });

  it('runs when the commit it was recorded at is gone', async () => {
    const { root } = checkout();
    await record(root, 'b'.repeat(40), true);

    expect(await runs(root)).toContain(`skipping nothing: cannot read what changed since ${'b'.repeat(40)}, so the job runs.\n`);
  });

  it('runs when the lockfile that moved cannot be compared', async () => {
    const { root, commit } = checkout();
    await record(root, commit, true);
    write(root, 'package-lock.json', '{"name":"demo","lockfileVersion":3,"packages":{}}\n');

    expect(await runs(root)).toContain('any package in it may have moved, so the job runs.\n');
  });

  it('runs when only an older index can say what a moved install reaches', async () => {
    const lockfile = (version: string) => JSON.stringify({
      name: 'demo', lockfileVersion: 3, packages: { 'node_modules/widget': { version } },
    });
    const { root, commit } = checkout(lockfile('1.0.0'));
    await record(root, commit, true);
    await indexOutput({ cwd: root });
    await blockIndexUpdate(root);
    write(root, 'package-lock.json', lockfile('2.0.0'));
    write(root, 'src/new.ts', 'export const added = 1;\n');

    expect(await runs(root)).toContain("the changed install's reach could not be established, so the job runs");
  });

  it('says the same under `--format explain`, of the job and no suite', async () => {
    const { root } = checkout();
    const { out } = await selectOutput({ cwd: root, format: 'explain', suite: 'build' });

    expect(out).toContain('the job runs: no execution journal at');
    expect(out).not.toContain('the whole suite runs');
  });

  it('leaves the test suite beside it to the imports', async () => {
    const { root } = checkout();
    write(root, 'src/a.ts', 'export const a = 2;\n');

    const selection = await selectSuite({ root, suite: 'unit' });
    expect(selection.reading.fell?.selected).toEqual(['test/a.test.ts']);
  });
});

/** A repository of a job, `build`, beside a unit suite of one test. */
function checkout(lockfile?: string): { readonly root: string; readonly commit: string } {
  const root = mkdtempSync(join(tmpdir(), 'va-select-job-'));
  const git = (...args: readonly string[]) =>
    execFileSync('git', ['-c', 'user.name=x', '-c', 'user.email=x@x', ...args], { cwd: root, encoding: 'utf8' }).trim();
  write(root, 'variance.config.json', JSON.stringify({ suites: { build: { kind: 'job', relations: false }, unit: { kind: 'unit' } } }));
  write(root, 'package.json', '{"name":"demo","private":true}\n');
  write(root, 'src/a.ts', SOURCE);
  write(root, 'test/a.test.ts', "import { a } from '../src/a.ts';\nexport const t = a;\n");
  if (lockfile !== undefined) write(root, 'package-lock.json', lockfile);
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-qm', 'recorded');
  return { root, commit: git('rev-parse', 'HEAD') };
}

function write(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

/** The record `variance job` keeps: one row, named for the suite, which read the one module. */
async function record(root: string, commit: string, complete: boolean): Promise<void> {
  const coverage: TestCoverage = {
    version: 3,
    instrumentation: 'fixture',
    commit,
    tests: [{ file: 'build', complete, preconditions: [] }],
    modules: [{
      file: 'src/a.ts',
      sourceDigest: digestString(SOURCE),
      instrumented: true,
      blocks: [{ ordinal: 0, kind: 'module', digest: digestString('module'), name: 'a.ts', path: 'module', startLine: 1, endLine: 1, source: true, testFiles: ['build'] }],
    }],
  };
  await writeTestCoverage(testCoverageFile(root, { suite: 'build' }), coverage);
}

/** A record of a run that instrumented nothing. */
function uncovered(root: string): void {
  const file = testCoverageFile(root, { suite: 'build' });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, recordOfCases({ index: encodeExecutionIndex({ tests: [{ id: 'build', file: 'build', name: 'build', stopped: false }], modules: [] }) }));
}
