import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { recordedFailures } from './recorded-failures.js';
import { attemptsSection } from './test-selection/__fixtures__/attempts.js';
import { withCaseSections } from './test-selection/case-record.js';
import { commitRunsFile } from './test-selection/commit-runs-read.js';
import { commitRunsText } from './test-selection/commit-runs-text.js';
import { encodeAsSetExecutionIndex } from './test-selection/execution-set-format.js';
import { writeTestCoverage } from './test-selection/coverage-snapshot.js';

const COMMIT = 'f'.repeat(40);
const PASSED = 'test/passed.test.ts';

/** The lookups that walk an array inside the engine, and `filter`, which walks it whole. */
const SCANS = ['includes', 'indexOf', 'lastIndexOf', 'find', 'findIndex', 'findLast', 'findLastIndex', 'some', 'every', 'filter'] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

/** A record of `size` test files, each of whose two cases failed and none of which finished, and one that passed. */
async function recorded(size: number): Promise<string> {
  const at = join(mkdtempSync(join(tmpdir(), 'va-failures-growth-')), 'coverage.bin');
  const files = Array.from({ length: size }, (_, at) => `test/f${String(at)}.test.ts`);
  await writeTestCoverage(at, {
    version: 3, instrumentation: 'fixture-instrumentation', commit: COMMIT,
    modules: [{ file: 'src/limits.ts', sourceDigest: 'v1:0', instrumented: true, blocks: [{ ordinal: 0, kind: 'module', name: '<module>', path: '', digest: 'v1:0', startLine: 1, endLine: 1, source: true, testFiles: files }] }],
    tests: [...files, PASSED].map((file) => ({ file, complete: file === PASSED, preconditions: [{ name: 'vitest.config.ts', digest: 'v1:0' }] })),
  });
  const cases = files.flatMap((file) => ['one', 'two'].map((name) => ({ id: `${file} > ${name}`, file, name, stopped: false })));
  writeFileSync(at, withCaseSections(readFileSync(at), {
    index: encodeAsSetExecutionIndex({
      tests: cases,
      modules: [{ file: 'src/total.ts', blocks: [{ kind: 'function', name: 'total', path: 'total', startLine: 1, endLine: 1, source: true, crossings: [{ test: 0, distance: 0 }] }] }],
    }),
    attempts: attemptsSection(cases.map(({ id }) => ({ case: id, attempt: 1, ended: 'failed' })), cases.map(({ id }) => id)),
  }));
  const latest = new Date(0).toISOString();
  writeFileSync(commitRunsFile(at), commitRunsText({ commit: COMMIT, latest, runs: 1, landings: [{ files: [...files, PASSED], first: latest, latest, runs: 1 }] }));
  return at;
}

/** The array elements the engine's own scans step over while the failures of a record of `size` files are read; each scan counts its whole array. */
async function stepsOfReading(size: number): Promise<number> {
  const at = await recorded(size);
  let steps = 0;
  for (const name of SCANS) {
    const scan = Array.prototype[name] as (this: unknown[], ...args: unknown[]) => unknown;
    vi.spyOn(Array.prototype, name).mockImplementation(function (this: unknown[], ...args: unknown[]) {
      steps += this.length;
      return scan.apply(this, args);
    });
  }
  let failures: Awaited<ReturnType<typeof recordedFailures>>;
  try {
    failures = await recordedFailures(at);
  } finally {
    vi.restoreAllMocks();
  }
  // Every file is named once, with both its cases and what it read, whatever the size.
  expect(failures).toEqual(Array.from({ length: size }, (_, at) => `test/f${String(at)}.test.ts`).sort().map((file) => (
    { file, cases: ['one', 'two'], read: ['src/limits.ts', file, 'vitest.config.ts'], beside: [PASSED] }
  )));
  return steps;
}

it('reads the failures of unfinished files in steps that grow with them, not with their square', async () => {
  const [small, large] = [await stepsOfReading(300), await stepsOfReading(600)];
  expect(large).toBeLessThanOrEqual(2 * small + 1000);
});
