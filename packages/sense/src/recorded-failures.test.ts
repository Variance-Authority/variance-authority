import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { recordedFailures } from './recorded-failures.js';
import { attemptsSection } from './test-selection/__fixtures__/attempts.js';
import { withCaseSections } from './test-selection/case-record.js';
import { commitRunsFile } from './test-selection/commit-runs.js';
import { commitRunsText } from './test-selection/commit-runs-text.js';
import { writeTestCoverage } from './test-selection/index.js';
import { encodeAsSetExecutionIndex } from './test-selection/execution-set-format.js';

const COMMIT = 'f'.repeat(40);
const ENDS: Readonly<Record<string, readonly string[]>> = {
  'test/broken.test.ts': ['failed', 'failed'],
  'test/retried.test.ts': ['failed', 'passed'],
  'test/sound.test.ts': ['passed'],
  'test/carried.test.ts': ['failed'],
};

async function recorded(landed: readonly string[]): Promise<string> {
  const at = join(mkdtempSync(join(tmpdir(), 'va-failures-')), 'coverage.bin');
  const files = Object.keys(ENDS);
  const sound = (file: string) => ENDS[file]?.at(-1) === 'passed';
  await writeTestCoverage(at, {
    version: 3, instrumentation: 'fixture-instrumentation', commit: COMMIT, modules: [],
    tests: [...files, 'test/crashed.test.ts'].map((file) => ({ file, complete: sound(file), preconditions: [{ name: 'vitest.config.ts', digest: 'v1:0' }] })),
  });
  const rows = files.flatMap((file) => ENDS[file]!.map((ended, at) => ({ case: file, attempt: at + 1, ended })));
  writeFileSync(at, withCaseSections(readFileSync(at), {
    index: encodeAsSetExecutionIndex({
      tests: files.map((file) => ({ id: file, file, name: 'holds', stopped: false })),
      modules: [{ file: 'src/total.ts', blocks: [{ kind: 'function', name: 'total', path: 'total', startLine: 1, endLine: 1, source: true, crossings: [{ test: 0, distance: 0 }] }] }],
    }),
    attempts: attemptsSection(rows, files),
  }));
  const latest = new Date(0).toISOString();
  writeFileSync(commitRunsFile(at), commitRunsText({ commit: COMMIT, latest, runs: 1, landings: [{ files: landed, first: latest, latest, runs: 1 }] }));
  return at;
}

it('names the files the run failed, a file that crashed included, and neither a retried pass nor a carried failure', async () => {
  const at = await recorded(['test/broken.test.ts', 'test/crashed.test.ts', 'test/retried.test.ts', 'test/sound.test.ts']);
  const beside = ['test/retried.test.ts', 'test/sound.test.ts'];

  expect(await recordedFailures(at)).toEqual([
    { file: 'test/broken.test.ts', cases: ['holds'], read: ['src/total.ts', 'test/broken.test.ts', 'vitest.config.ts'], beside },
    { file: 'test/crashed.test.ts', cases: [], beside },
  ]);
});
