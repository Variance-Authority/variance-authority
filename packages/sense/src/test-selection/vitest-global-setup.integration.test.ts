import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { caseIndexOf } from './case-record.js';
import { decodeExecutionIndex } from './execution-format.js';
import { selectTestFiles } from './file-readers.js';
import { decodeTestCoverage } from './format.js';
import { coveringTests } from './reverse.js';

const execute = promisify(execFile);
const repository = fileURLToPath(new URL('../../../..', import.meta.url));
const fixture = resolve(repository, 'packages/sense/test/fixtures/external-vitest');
const vitest = resolve(repository, 'node_modules/vitest/vitest.mjs');

it('records worker cases when global setup and teardown import probed product code', async ({ onTestFinished }) => {
  const directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-vitest-'));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const coverageFile = resolve(directory, 'coverage.bin');
  const marker = resolve(directory, 'global-setup.txt');

  await execute(
    process.execPath,
    [vitest, 'run', 'test/beta.case.ts', '--config', resolve(fixture, 'vitest.default.config.ts')],
    {
      cwd: fixture,
      env: {
        ...process.env,
        FIXTURE_GLOBAL_SETUP_MARK: marker,
        VARIANCE_AUTHORITY_COVERAGE: coverageFile,
        VARIANCE_AUTHORITY_CACHE: directory,
      },
    },
  );

  expect(await readFile(marker, 'utf8')).toBe('AG');
  const coverage = decodeTestCoverage(await readFile(coverageFile));
  const setupInput = relative(repository, resolve(fixture, 'src/setup-input.ts'));
  const setupEntry = relative(repository, resolve(fixture, 'test/global-setup.ts'));
  expect(coverage.tests[0]?.preconditions.map(({ name }) => name)).toEqual(expect.arrayContaining([setupEntry, setupInput]));
  const diff = `--- a/${setupInput}
+++ b/${setupInput}
@@ -2,1 +2,1 @@
-  return 'alpha';
+  return 'gamma';`;
  await expect(selectTestFiles(coverageFile, diff)).resolves.toEqual([
    relative(repository, resolve(fixture, 'test/beta.case.ts')),
  ]);
  const index = await caseIndexOf(coverageFile);
  if (index === undefined) throw new Error('the run wrote no execution index');
  const record = decodeExecutionIndex(index);
  const file = relative(repository, resolve(fixture, 'src/decide.ts'));
  expect(coveringTests(record, { file, line: 8 }).map((test) => test.name)).toEqual(['takes the beta path']);
  expect(coveringTests(record, { file, line: 3 })).toEqual([]);
  expect(coveringTests(record, { file, line: 6 })).toEqual([]);
});
