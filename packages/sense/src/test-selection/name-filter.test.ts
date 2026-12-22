import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fileTimes } from '../recorded-durations.js';
import { moduleId } from './captured-modules.js';
import { openTestCoverage } from './format-view.js';
import { decodeTestCoverage } from './format.js';
import SelectionReporter from './jest-reporter.js';
import { RUN_DIRECTORY_VARIABLE } from './jest.js';
import journalFormat from './journal-format.cjs';
import { withTestSelection } from './rstest.js';
import probeAfter from './rstest-after-loader.js';
import instrumentModule from './rstest-loader.js';
import { runOf } from './selection-run.js';

const { encodeJournal } = journalFormat;

/**
 * `-t` reports every case it does not name as skipped, which is also how a
 * case the file skips by its own text reads. Under a name filter a skipped case
 * may be one an edit changed and nothing ran, so its file is not recorded
 * whole, and the time its part took does not replace the time of the whole.
 * These runs keep no cases, so nothing is taken off the time held.
 * Vitest reads the filter off its runner (`runnerSkipped`); these are the
 * runners that hand it to the seam another way.
 */

const directories: string[] = [];
let cache: string | undefined;

afterEach(async () => {
  delete process.env[RUN_DIRECTORY_VARIABLE];
  if (cache === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true });
});

const MODULE = 'module.exports = 1;\n';

interface Project {
  readonly root: string;
  readonly coverageFile: string;
  readonly journals: ReadonlyMap<string, Buffer>;
}

/** A project with two test files, `a` and `b`, each entering one module. */
async function project(): Promise<Project> {
  const root = await mkdtemp(resolve(tmpdir(), 'variance-name-filter-'));
  directories.push(root);
  await mkdir(resolve(root, 'test'), { recursive: true });
  await mkdir(resolve(root, 'src'), { recursive: true });
  await writeFile(resolve(root, 'src/one.js'), MODULE);
  const journals = new Map<string, Buffer>();
  for (const name of ['a', 'b']) {
    const testFile = resolve(root, `test/${name}.case.js`);
    await writeFile(testFile, `// ${name}\n`);
    journals.set(name, encodeJournal(testFile, new Map([[moduleId('src/one.js', MODULE), new Uint32Array([1])]])));
  }
  cache = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = resolve(root, 'variance-cache');
  return { root, coverageFile: resolve(root, 'coverage.bin'), journals };
}

async function landJournals(directory: string, journals: ReadonlyMap<string, Buffer>): Promise<void> {
  await mkdir(directory, { recursive: true });
  for (const [name, journal] of journals) await writeFile(resolve(directory, `${name}.va`), journal);
}

const completeness = async (coverageFile: string) =>
  decodeTestCoverage(await readFile(coverageFile)).tests.map((test) => [test.file, test.complete]);

/** Each file's milliseconds, as a reader of the record prices it. */
const times = async (coverageFile: string) => Object.fromEntries(fileTimes(openTestCoverage(await readFile(coverageFile))));

/** A Jest run of both files: `a` with its second case as `second` ended and `a` taking `ms`, `b` with its one case. */
async function jestRun({ root, coverageFile, journals }: Project, second: 'passed' | 'pending', ms: number, testNamePattern?: string): Promise<void> {
  const reporter = new SelectionReporter(testNamePattern === undefined ? {} : { testNamePattern }, { root, coverageFile, preconditions: [] });
  reporter.onRunStart({ numTotalTestSuites: 1 });
  await landJournals(process.env[RUN_DIRECTORY_VARIABLE]!, journals);
  await reporter.onRunComplete(new Set([{ config: { cacheDirectory: resolve(root, 'cache'), id: 'project' } }]), {
    testResults: [
      { testFilePath: resolve(root, 'test/a.case.js'), skipped: false, perfStats: { runtime: ms }, testResults: [{ status: 'passed' }, { status: second }] },
      { testFilePath: resolve(root, 'test/b.case.js'), skipped: false, perfStats: { runtime: 7 }, testResults: [{ status: 'passed' }] },
    ],
  });
}

describe('a Jest run with a name filter', () => {
  it('records a file with a pending case incomplete, and a file that ran every case whole', async () => {
    const made = await project();
    await jestRun(made, 'pending', 40, 'adds');

    expect(await completeness(made.coverageFile)).toEqual([['test/a.case.js', false], ['test/b.case.js', true]]);
  });

  it('keeps the time of the run that took every case', async () => {
    const made = await project();
    await jestRun(made, 'passed', 60_000);
    await jestRun(made, 'pending', 40, 'adds');

    expect(await times(made.coverageFile)).toEqual({ 'test/a.case.js': 60_000, 'test/b.case.js': 7 });
  });
});

/** An Rstest run of both files, as {@link jestRun}: the filter is on the configuration at setup, or set between cycles. */
async function rstestRun({ root, coverageFile, journals }: Project, second: 'pass' | 'skip', ms: number, atSetup?: string, atCycle?: string): Promise<void> {
  const config = withTestSelection({ root }, { coverageFile });
  const rstest: { testNamePattern?: string } = { testNamePattern: atSetup };
  const plugin = (config.plugins as ReadonlyArray<{ setup(api: object): void }>).at(-1)!;
  plugin.setup({ onBeforeCreateCompiler: () => {}, useExposed: () => ({ getRstestConfig: () => ({ ...rstest }) }) });
  if (atCycle !== undefined) rstest.testNamePattern = atCycle;
  const reporter = (config.reporters as ReadonlyArray<{
    onTestRunStart(): unknown;
    onTestRunEnd(payload: object): Promise<unknown> | unknown;
  }>).at(-1)!;
  // The bundle loads the module both files enter, through both loaders.
  const resourcePath = resolve(root, 'src/one.js');
  let handed: string | undefined;
  let map: unknown;
  instrumentModule.call({ resourcePath, getOptions: () => ({ coverageFile }), callback: (_error, text, given) => {
    handed = text;
    map = given;
  } }, MODULE);
  probeAfter.call({ resourcePath, getOptions: () => ({ coverageFile }), callback: () => undefined }, handed!, map as never);
  await landJournals(runOf(coverageFile)!.runDirectory, journals);

  reporter.onTestRunStart();
  await reporter.onTestRunEnd({
    results: [
      { testPath: resolve(root, 'test/a.case.js'), status: 'pass', duration: ms, results: [{ status: 'pass' }, { status: second }] },
      { testPath: resolve(root, 'test/b.case.js'), status: 'pass', duration: 7, results: [{ status: 'pass' }] },
    ],
  });
}

describe.each([
  ['`-t`, merged into the configuration before the plugin is set up', 'adds', undefined],
  ["watch mode's `t`, set on the configuration between cycles", undefined, 'adds'],
])('an Rstest run with a name filter from %s', (_from, atSetup, atCycle) => {
  it('records a file with a skipped case incomplete, and a file that ran every case whole', async () => {
    const made = await project();
    await rstestRun(made, 'skip', 40, atSetup, atCycle);

    expect(await completeness(made.coverageFile)).toEqual([['test/a.case.js', false], ['test/b.case.js', true]]);
  });

  it('keeps the time of the run that took every case', async () => {
    const made = await project();
    await rstestRun(made, 'pass', 60_000);
    await rstestRun(made, 'skip', 40, atSetup, atCycle);

    expect(await times(made.coverageFile)).toEqual({ 'test/a.case.js': 60_000, 'test/b.case.js': 7 });
  });
});
