import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { INSTRUMENTATION_ID, instrument } from './instrument/index.js';
import { digestString } from './digest.js';
import { recordedFailures } from './recorded-failures.js';
import { recordedSince } from './recorded-since.js';
import { attemptsSection } from './test-selection/__fixtures__/attempts.js';
import { recordOfCases, withCaseSections } from './test-selection/case-record.js';
import { commitRunsFile, localRecordOf } from './test-selection/commit-runs-read.js';
import { landRun } from './test-selection/landing.js';
import { commitRunsText } from './test-selection/commit-runs-text.js';
import { coverageBlock } from './test-selection/coverage-rows.js';
import { writeTestCoverage } from './test-selection/coverage-snapshot.js';
import { encodeAsSetExecutionIndex } from './test-selection/execution-set-format.js';
import { recordDigestAt } from './test-selection/record-digest.js';
import { RecordWithoutCoverage } from './test-selection/format-validation.js';

const COMMIT = 'f'.repeat(40);
const ENDS: Readonly<Record<string, readonly string[]>> = {
  'test/broken.test.ts': ['failed', 'failed'],
  'test/retried.test.ts': ['failed', 'passed'],
  'test/sound.test.ts': ['passed'],
  'test/carried.test.ts': ['failed'],
};

async function recorded(landed: readonly string[], partly?: readonly string[]): Promise<string> {
  const at = join(mkdtempSync(join(tmpdir(), 'va-failures-')), 'coverage.bin');
  const files = Object.keys(ENDS);
  const sound = (file: string) => ENDS[file]?.at(-1) === 'passed';
  await writeTestCoverage(at, {
    version: 3, instrumentation: 'fixture-instrumentation', commit: COMMIT,
    modules: [{ file: 'src/limits.ts', sourceDigest: 'v1:0', instrumented: true, blocks: [{ ordinal: 0, kind: 'module', name: '<module>', path: '', digest: 'v1:0', startLine: 1, endLine: 1, source: true, testFiles: ['test/broken.test.ts', 'test/sound.test.ts'] }] }],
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
  writeFileSync(commitRunsFile(at), commitRunsText({ commit: COMMIT, latest, runs: 1, landings: [{ files: landed, ...(partly === undefined ? {} : { partly }), first: latest, latest, runs: 1 }] }));
  return at;
}

it('names the files the run failed and what each loaded, a file that crashed included, and neither a retried pass nor a carried failure', async () => {
  const at = await recorded(['test/broken.test.ts', 'test/crashed.test.ts', 'test/retried.test.ts', 'test/sound.test.ts']);
  const beside = ['test/retried.test.ts', 'test/sound.test.ts'];

  expect(await recordedFailures(at)).toEqual([
    { file: 'test/broken.test.ts', cases: ['holds'], read: ['src/limits.ts', 'test/broken.test.ts', 'vitest.config.ts'], beside },
    { file: 'test/crashed.test.ts', cases: [], beside },
  ]);
});

it('takes every case the record holds of a file run in part, when the run does not name which it ran', async () => {
  const at = await recorded(['test/broken.test.ts', 'test/sound.test.ts'], ['test/broken.test.ts']);

  expect(await recordedFailures(at)).toEqual([
    { file: 'test/broken.test.ts', cases: ['holds'], read: ['src/limits.ts', 'test/broken.test.ts', 'vitest.config.ts'], beside: ['test/sound.test.ts'] },
  ]);
});

/** A record of `FILE`'s cases `a` and `b` passing, then one of a later run over it that ended as `ends` says, through the writer a run uses. */
async function recordedOver(ends: Readonly<Record<string, string>>): Promise<string> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-failures-over-')));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=F', '-c', 'user.email=f@example.invalid', ...args], { cwd: root, encoding: 'utf8' }).trim();
  const text = 'export const one = 1;\n';
  writeFileSync(join(root, 'one.ts'), text);
  writeFileSync(join(root, 'one.test.ts'), '');
  git('init', '--quiet');
  git('add', '-A');
  const at = join(root, '.git', 'va', 'coverage.bin');
  for (const ended of [{ a: 'passed', b: 'passed' }, ends]) {
    git('commit', '--quiet', '--allow-empty', '-m', 'one');
    const commit = git('rev-parse', 'HEAD');
    const complete = Object.values(ended).length > 0 && Object.values(ended).every((each) => each === 'passed') && ended !== ends;
    const { sourceDigest, blocks } = instrument(text, 'one.ts', 'one.ts')!;
    const ran = Object.keys(ended);
    const rows = blocks.map((block) => coverageBlock(text, block));
    await landRun(at, {
      version: 3, instrumentation: INSTRUMENTATION_ID, commit,
      tests: [{ file: 'one.test.ts', complete, preconditions: [{ name: 'one.test.ts', digest: digestString('') }] }],
      modules: [{ file: 'one.ts', sourceDigest, instrumented: true, blocks: rows.map((row) => ({ ...row, testFiles: ['one.test.ts'] })) }],
    }, root, {
      fresh: encodeAsSetExecutionIndex({
        tests: ran.map((name) => ({ id: `one.test.ts > ${name}`, file: 'one.test.ts', name, stopped: false })),
        modules: [{ file: 'one.ts', blocks: rows.map(({ kind, name, path, startLine, endLine, source }) => ({ kind, name, path, startLine: startLine!, endLine: endLine!, source, crossings: ran.map((_, test) => ({ test, distance: 0 })) })) }],
      }),
      run: { tests: [{ file: 'one.test.ts', complete }], commit, attempts: Object.entries(ended).map(([name, end]) => ({ case: `one.test.ts > ${name}`, attempt: 1, ended: end })) },
    });
  }
  return at;
}

it('names a file that failed in a run recorded over an earlier record', async () => {
  expect(await recordedFailures(await recordedOver({ a: 'failed', b: 'passed' }))).toEqual([{ file: 'one.test.ts', cases: ['a'], read: ['one.test.ts', 'one.ts'], beside: [] }]);
});

it('names a case that ran out of time, and not one the run stopped before its end', async () => {
  expect(await recordedFailures(await recordedOver({ a: 'timedOut', b: 'interrupted' }))).toEqual([{ file: 'one.test.ts', cases: ['a'], read: ['one.test.ts', 'one.ts'], beside: [] }]);
});

it('says the record names no failed case of a file that did not finish', async () => {
  expect(await recordedFailures(await recordedOver({ a: 'passed', b: 'passed' }))).toEqual([{ file: 'one.test.ts', cases: [], unsure: true, read: ['one.test.ts', 'one.ts'], beside: [] }]);
});

it('reads no case of the earlier record as one a file that crashed ran', async () => {
  expect(await recordedFailures(await recordedOver({}))).toEqual([{ file: 'one.test.ts', cases: [], read: ['one.test.ts', 'one.ts'], beside: [] }]);
});

it('reads what ran at a commit since an instant, with no time where none was recorded', async () => {
  const at = await recorded(['test/broken.test.ts', 'test/sound.test.ts']);

  const { ran, failed } = await recordedSince(at, COMMIT, 0);
  expect([...ran]).toEqual([['test/broken.test.ts', null], ['test/sound.test.ts', null]]);
  expect(failed).toMatchObject([{ file: 'test/broken.test.ts', cases: ['holds'] }]);
  expect(await recordedSince(at, COMMIT, 1)).toEqual({ ran: new Map(), failed: [] });
  expect((await recordedSince(at, 'e'.repeat(40), 0)).ran.size).toBe(0);
});

it('refuses a run whose record is gone, rather than reading it as one that ran nothing', async () => {
  const at = await recorded(['test/broken.test.ts']);
  rmSync(at);

  await expect(recordedSince(at, COMMIT, 0)).rejects.toThrow('nothing is recorded there');
});

it('reads nothing from a run over uncommitted edits, which is not a run of the commit', async () => {
  const at = await recorded(['test/broken.test.ts', 'test/sound.test.ts']);
  const local = await recorded(['test/sound.test.ts', 'test/crashed.test.ts']);
  copyFileSync(local, localRecordOf(at));
  const runs = JSON.parse(readFileSync(commitRunsFile(local), 'utf8')) as object;
  writeFileSync(commitRunsFile(localRecordOf(at)), JSON.stringify({ ...runs, snapshot: recordDigestAt(local) }));

  const { ran, failed } = await recordedSince(at, COMMIT, 0);
  expect([...ran.keys()]).toEqual(['test/broken.test.ts', 'test/sound.test.ts']);
  expect(failed.map(({ file }) => file)).toEqual(['test/broken.test.ts']);
});

it('refuses a record that holds cases and no coverage, as every reader of its coverage does', async () => {
  const recording = join(mkdtempSync(join(tmpdir(), 'va-failures-')), 'coverage.bin');
  writeFileSync(recording, recordOfCases({}));

  await expect(recordedFailures(recording)).rejects.toThrow(new RecordWithoutCoverage().message);
});
