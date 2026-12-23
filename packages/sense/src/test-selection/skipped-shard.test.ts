import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CACHE_VARIABLE } from './cache-layers.js';
import { lastCaseRunOf } from './case-last-run.js';
import { caseSectionsOf, withCaseSections } from './case-record.js';
import { layCases } from './case-landing.js';
import { decodeExecutionIndex } from './execution-format.js';
import { encodeAsSetExecutionIndex } from './execution-set-format.js';
import { decodeTestCoverage } from './format.js';
import SelectionReporter from './jest-reporter.js';
import { withTestSelection as withRstest } from './rstest.js';
import { withTestSelection as withVitest } from './vitest.js';

type Outcome = 'passed' | 'skipped' | 'todo';
/** One test file as a runner reports it: how each of its tests ended, and whether a hook of it threw. */
interface Reported {
  readonly file: string;
  readonly tests: readonly Outcome[];
  readonly threw?: true;
}
/** Ends a run of `files` whose workers wrote no journal, as each runner's own end-of-run hook tells it; `testNamePattern` is its name filter. */
type EndRun = (root: string, coverageFile: string, files: readonly Reported[], testNamePattern?: string) => Promise<void>;

let root: string;
let coverageFile: string;
beforeEach(async () => {
  root = await mkdtemp(resolve(tmpdir(), 'variance-skipped-shard-'));
  coverageFile = resolve(root, 'coverage.bin');
  vi.stubEnv(CACHE_VARIABLE, resolve(root, 'cache'));
  // Every run here records nothing, which the seam warns of.
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const file of ['skipped.test.ts', 'ran.test.ts']) await writeFile(resolve(root, file), `// ${file}\n`);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

const vitestReporter = (at: string, into: string, testNamePattern?: string) => {
  const reporter = (withVitest({}, { root: at, coverageFile: into, include: () => false }).test!.reporters as readonly unknown[]).at(-1) as {
    onInit(context: object): void;
    onFinished(files: readonly object[]): Promise<void>;
    onTestRunEnd(modules: readonly object[]): Promise<void>;
  };
  // A reporter handed no context cannot tell whose skip it reads.
  reporter.onInit({ config: { testNamePattern } });
  return reporter;
};

const runners: Readonly<Record<string, EndRun>> = {
  'Vitest 2': (at, into, files, named) => vitestReporter(at, into, named).onFinished(files.map(({ file, tests, threw }) => ({
    filepath: resolve(at, file),
    result: { state: threw ? 'fail' : 'pass' },
    // A test its own text skips has no result, only its mode.
    tasks: tests.map((ended, index) => ({
      id: `${file}_${index}`, name: `test ${index}`,
      ...(ended === 'passed' ? { mode: 'run', result: { state: 'pass', duration: 1 } } : { mode: ended === 'todo' ? 'todo' : 'skip' }),
    })),
  }))),
  'Vitest 3 and later': (at, into, files, named) => vitestReporter(at, into, named).onTestRunEnd(files.map(({ file, tests, threw }) => ({
    moduleId: resolve(at, file),
    state: () => (threw ? 'failed' : tests.includes('passed') ? 'passed' : 'skipped'),
    errors: () => (threw ? [{ message: 'the hook threw' }] : []),
    children: {
      allSuites: () => [],
      allTests: () => tests.map((ended, index) => ({
        id: `${file}_${index}`, fullName: `test ${index}`,
        options: { mode: ended === 'passed' ? 'run' : ended === 'todo' ? 'todo' : 'skip' },
        result: () => ({ state: ended === 'passed' ? 'passed' : 'skipped' }),
      })),
    },
  }))),
  Jest: async (at, into, files, testNamePattern) => {
    const reporter = new SelectionReporter(testNamePattern === undefined ? {} : { testNamePattern }, { root: at, coverageFile: into, preconditions: [] });
    reporter.onRunStart({ numTotalTestSuites: files.length });
    await reporter.onRunComplete([], {
      testResults: files.map(({ file, tests, threw }) => ({
        testFilePath: resolve(at, file),
        skipped: false,
        ...(threw ? { testExecError: { message: 'the hook threw' } } : {}),
        testResults: tests.map((ended, index) => ({ fullName: `test ${index}`, status: ended === 'skipped' ? 'pending' : ended })),
      })),
    });
  },
  Rstest: async (at, into, files) => {
    const reporter = (withRstest({ root: at }, { coverageFile: into }).reporters as readonly unknown[])[1] as {
      onTestRunStart(): unknown;
      onTestRunEnd(payload: object): Promise<void>;
      onExit(): unknown;
    };
    await reporter.onTestRunStart();
    await reporter.onTestRunEnd({
      results: files.map(({ file, tests, threw }) => ({
        testPath: resolve(at, file),
        status: threw ? 'fail' : tests.includes('passed') ? 'pass' : 'skip',
        results: tests.map((ended, index) => ({ name: `test ${index}`, status: ended === 'passed' ? 'pass' : ended === 'todo' ? 'todo' : 'skip' })),
      })),
    });
    await reporter.onExit();
  },
};

const skipped: Reported = { file: 'skipped.test.ts', tests: ['skipped', 'skipped'] };

describe.each(Object.entries(runners))('a %s run that recorded no case', (_runner, endRun) => {
  it('keeps a case index naming no case when every test was skipped, and names the file in its last run', async () => {
    await endRun(root, coverageFile, [skipped]);

    const record = await readFile(coverageFile);
    const { index } = caseSectionsOf(record);
    expect(index).toBeDefined();
    expect(decodeExecutionIndex(index!).tests).toEqual([]);
    expect(lastCaseRunOf(caseSectionsOf(record))?.files).toEqual(['skipped.test.ts']);
    // The file's hooks were skipped with its tests, so nothing may skip it later.
    expect(decodeTestCoverage(record).tests).toMatchObject([{ file: 'skipped.test.ts', complete: false }]);
  });

  it('reads a todo as skipped', async () => {
    await endRun(root, coverageFile, [{ file: 'skipped.test.ts', tests: ['skipped', 'todo'] }]);

    const { index } = caseSectionsOf(await readFile(coverageFile));
    expect(index).toBeDefined();
    expect(decodeExecutionIndex(index!).tests).toEqual([]);
  });

  it.each<[string, readonly Reported[]]>([
    ['a test ran beside the skipped ones', [{ file: 'ran.test.ts', tests: ['skipped', 'passed'] }]],
    ['another file ran a test', [skipped, { file: 'ran.test.ts', tests: ['passed'] }]],
    ['a hook threw and the runner skipped the tests it guards', [{ ...skipped, threw: true }]],
    ['the file reported no test', [{ file: 'skipped.test.ts', tests: [] }]],
  ])('keeps no case index when %s', async (_when, files) => {
    await endRun(root, coverageFile, files);

    const record = await readFile(coverageFile);
    expect(decodeTestCoverage(record).tests.map((test) => test.file).sort()).toEqual(files.map(({ file }) => file).sort());
    expect(caseSectionsOf(record).index).toBeUndefined();
  });

  it('keeps the cases an earlier run recorded for the file it skipped', async () => {
    await endRun(root, coverageFile, [skipped]);
    const held = { id: 'held', file: 'skipped.test.ts', name: 'reads', stopped: false };
    const earlier = await layCases({}, encodeAsSetExecutionIndex({ tests: [held], modules: [] }), root, {
      commit: 'c0ffee', tests: [{ file: 'skipped.test.ts', complete: true }],
    });
    await writeFile(coverageFile, withCaseSections(await readFile(coverageFile), earlier));

    await endRun(root, coverageFile, [skipped]);

    expect(decodeExecutionIndex(caseSectionsOf(await readFile(coverageFile)).index!).tests).toMatchObject([{ file: 'skipped.test.ts', name: 'reads' }]);
  });
});

// Rstest hands its filter to a plugin rather than its reporter; `statusesComplete` reads both the same way.
it.each(['Vitest 2', 'Vitest 3 and later', 'Jest'])('keeps no case index of a %s run whose tests a name filter left out', async (runner) => {
  await runners[runner]!(root, coverageFile, [{ file: 'skipped.test.ts', tests: ['skipped'] }], 'another test');

  expect(caseSectionsOf(await readFile(coverageFile)).index).toBeUndefined();
});
