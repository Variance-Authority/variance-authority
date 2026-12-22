import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { relationsOfFiles } from '@variance-authority/core/relate';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { distancesToSources, distanceToSource } from '@variance-authority/sense/covering';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { readFlags } from '../args.js';
import { parseReviewArgs } from '../review-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { changed } from './review-fixture.js';
import { nearTests } from './review-region.js';
import { review } from './review.js';
import * as since from './since.js';

// Both modules are stood in for to count what is asked of them; every answer is the real one.
vi.mock('@variance-authority/sense/covering', async (original) => {
  const actual = await original<typeof import('@variance-authority/sense/covering')>();
  return { ...actual, distanceToSource: vi.fn(actual.distanceToSource), distancesToSources: vi.fn(actual.distancesToSources) };
});
vi.mock('./since.js', async (original) => {
  const actual = await original<typeof since>();
  return { ...actual, diffPoint: vi.fn(actual.diffPoint) };
});

const LOCK = '{ "name": "shop", "lockfileVersion": 3, "packages": {} }\n';
const FILES = ['src/a.ts', 'src/b.ts', 'src/c.ts'];

/** A record of three modules, each entered by the test that imports it and by one that reaches it through `src/all.ts`. */
async function record(): Promise<string> {
  const file = join(await mkdtemp(join(tmpdir(), 'variance-near-')), 'coverage.bin');
  const tests = [...FILES.map((module) => testOf(module)), 'test/all.test.ts'];
  await writeTestCoverage(file, {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    tests: tests.map((test) => ({ file: test, complete: true, preconditions: [] })),
    modules: [...FILES, 'src/all.ts'].map((module) => ({
      file: module,
      sourceDigest: digestString(module),
      instrumented: true,
      blocks: [{
        ordinal: 0, kind: 'function', digest: digestString(module), name: 'run', path: 'entry', startLine: 1, endLine: 3, source: true,
        testFiles: module === 'src/all.ts' ? ['test/all.test.ts'] : [testOf(module), 'test/all.test.ts'],
      }],
    })),
  });
  return file;
}

const testOf = (module: string): string => module.replace('src/', 'test/').replace('.ts', '.test.ts');
const imported = (to: string) => ({ to, kind: 'imports' as const });
const relations = relationsOfFiles([
  ...FILES.map((file) => ({ file, edges: [] })),
  ...FILES.map((file) => ({ file: testOf(file), edges: [imported(file)] })),
  { file: 'src/all.ts', edges: FILES.map(imported) },
  { file: 'test/all.test.ts', edges: [imported('src/all.ts')] },
]);

describe('what a review of several changed files asks for', () => {
  const cwd = process.cwd();
  afterEach(() => {
    process.chdir(cwd);
    vi.clearAllMocks();
  });

  it('reads the record once for the tests near every file', async () => {
    const near = await nearTests(await record(), FILES, relations);

    expect([...near].map(([file, { near: tests }]) => [file, [...tests]])).toEqual(FILES.map((file) => [file, [testOf(file)]]));
    expect(vi.mocked(distanceToSource).mock.calls.length + vi.mocked(distancesToSources).mock.calls.length).toBe(1);
  });

  it("asks for each file's text at the base once, and still tells a created file", async () => {
    const { root, first, against } = await changed({ others: {
      'src/other.ts': ['export const one = 1;\n', 'export const one = 2;\n'],
      'package.json': ['{ "name": "shop" }\n', '{ "name": "shop", "main": "src/total.ts" }\n'],
      'package-lock.json': [LOCK, LOCK.replace('shop', 'store')],
    } });
    // With a runs record beside it the review also checks drift, which compares the same files' texts again.
    await writeFile(commitRunsFile(testCoverageFile(root)), JSON.stringify({
      commit: first, first: '2026-09-26T00:00:00.000Z', latest: '2026-09-26T00:00:00.000Z', runs: 1, files: ['test/total.test.ts'],
    }));
    await writeFile(join(root, 'src/fresh.ts'), 'export const fresh = 1;\n');
    const actual = await vi.importActual<typeof since>('./since.js');
    const asked: string[] = [];
    vi.mocked(since.diffPoint).mockImplementation(async (...args) => {
      const point = await actual.diffPoint(...args);
      return point === undefined ? undefined : { ...point, at: (path: string) => (asked.push(path), point.at(path)) };
    });

    const argv = ['--since', first, '--against', against, '--root', root];
    const answer = await review(parseReviewArgs(readFlags(argv, 'review', flagsFor('review'), synopsisFor('review'))));

    expect(answer.files.map(({ file, created }) => [file, created ?? false])).toEqual([
      ['config.json', false], ['package-lock.json', false], ['package.json', false], ['src/fresh.ts', true], ['src/other.ts', false], ['src/total.ts', false], ['test/total.test.ts', false],
    ]);
    expect(answer.runs).toBeDefined();
    expect(asked.sort()).toEqual(['config.json', 'package-lock.json', 'package.json', 'src/fresh.ts', 'src/other.ts', 'src/total.ts', 'test/total.test.ts', 'variance.config.json']);
  });
});
