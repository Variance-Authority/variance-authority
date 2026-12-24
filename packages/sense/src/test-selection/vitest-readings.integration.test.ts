import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeExecutionIndex } from './execution-format.js';
import { selectTestFiles } from './file-readers.js';
import { decodeTestCoverage } from './format.js';
import type { CoverageModule, TestCoverage } from './coverage.js';
import { coveringTests, type ExecutionIndex } from './reverse.js';

/**
 * One test reaches `src/cart.ts`, the other reaches `build/cart.js`, a build of
 * it whose map leads back to the source. Both readings are recorded under
 * `src/cart.ts`, and they number their regions differently: the build carries
 * a helper the source never wrote, so every region after it sits one ordinal
 * further on. A test that ran the build is credited with the regions the build
 * ran, read in the source's lines. A third test shows the source's text, a
 * `?raw` import: it runs none of the source, and depends on every line of it.
 */

const execute = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, '../../../..');
const fixture = resolve(repository, 'packages/sense/test/fixtures/readings-vitest');
const vitest = resolve(repository, 'node_modules/vitest/vitest.mjs');
const named = (path: string): string => `${relative(repository, fixture)}/${path}`;

let directory: string;
let coverageFile: string;
let cart: CoverageModule | undefined;
let cases: ExecutionIndex;

const run = (...files: string[]) => runInto(directory, ...files);
const runInto = (into: string, ...files: string[]) =>
  execute(process.execPath, [vitest, 'run', '--config', resolve(fixture, 'vitest.config.ts'), ...files], {
    cwd: fixture,
    env: { ...process.env, VARIANCE_AUTHORITY_COVERAGE: resolve(into, 'coverage.bin'), VARIANCE_AUTHORITY_CACHE: into },
  });

beforeAll(async () => {
  directory = await mkdtemp(resolve(tmpdir(), 'variance-authority-readings-'));
  coverageFile = resolve(directory, 'coverage.bin');
  await run();
  const written = await readFile(coverageFile);
  const { modules } = decodeTestCoverage(written);
  cases = decodeExecutionIndex(written);
  cart = modules.find((module) => module.file === named('src/cart.ts'));
});

afterAll(async () => {
  await rm(directory, { recursive: true, force: true });
});

const testsOn = (name: string, path: string): readonly string[] | undefined =>
  cart?.blocks.find((block) => block.name === name && block.path === path)?.testFiles;

describe('a module one test reaches as source and another as its build', () => {
  it('credits the branch an empty cart takes to the test that took it, and to no other', () => {
    expect(testsOn('total', 'if#0/then')).toEqual([named('test/source.case.ts')]);
  });

  it('credits the test that ran the build with the lines the build ran', () => {
    expect(testsOn('total', 'entry')).toEqual([named('test/build.case.ts'), named('test/source.case.ts')]);
    expect(testsOn('total', 'if#0/after')).toEqual([named('test/build.case.ts')]);
  });

  it('reads the line an empty cart returns on to the case that returned there, and to no other', () => {
    const readers = coveringTests(cases, { file: named('src/cart.ts'), line: 3 }).map((test) => test.name);

    expect(readers).toEqual(['totals an empty cart']);
  });
});

describe('a module another test shows the text of', () => {
  const holding = ({ tests }: TestCoverage) =>
    tests.filter(({ preconditions }) => preconditions.some(({ name }) => name === named('src/cart.ts'))).map(({ file }) => file);
  const edited = (line: number) => {
    const path = named('src/cart.ts');
    return `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -${line} +${line} @@\n-old\n+new\n`;
  };

  it('is held whole by the test that shows it, and by no test that ran it', async () => {
    expect(holding(decodeTestCoverage(await readFile(coverageFile)))).toEqual([named('test/shown.case.ts')]);
  });

  it.each([
    ['is the first in the record', []],
    ['joins the record of the test that ran the source', ['test/source.case.ts']],
  ])('is held by the test that shows it when a run of that test alone %s', async (_, first) => {
    const alone = await mkdtemp(resolve(tmpdir(), 'variance-authority-shown-'));
    try {
      if (first.length > 0) await runInto(alone, ...first);
      await runInto(alone, 'test/shown.case.ts');

      const recorded = resolve(alone, 'coverage.bin');
      expect(holding(decodeTestCoverage(await readFile(recorded)))).toEqual([named('test/shown.case.ts')]);
      expect(await selectTestFiles(recorded, edited(5))).toContain(named('test/shown.case.ts'));
    } finally {
      await rm(alone, { recursive: true, force: true });
    }
  });

  it('selects that test on an edit to any line, beside the tests that ran the line', async () => {
    expect(await selectTestFiles(coverageFile, edited(3))).toEqual([named('test/shown.case.ts'), named('test/source.case.ts')]);
    expect(await selectTestFiles(coverageFile, edited(5))).toContain(named('test/shown.case.ts'));
  });

  it('keeps what the other tests ran when that test alone runs again', async () => {
    const before = decodeTestCoverage(await readFile(coverageFile)).modules;
    await run('test/shown.case.ts');
    const again = decodeTestCoverage(await readFile(coverageFile));

    expect(again.modules).toEqual(before);
    expect(holding(again)).toEqual([named('test/shown.case.ts')]);
  });
});
