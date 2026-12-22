import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keptAttemptsOf } from './attempts-kept.js';
import type { RecordedAttempt } from './attempts-record.js';
import { attemptsSection } from './__fixtures__/attempts.js';
import { landCases, layCases } from './case-landing.js';
import { lastCaseRunOf } from './case-last-run.js';
import { decodeExecutionIndex } from './execution-format.js';
import { encodeAsSetExecutionIndex } from './execution-set-format.js';
import { writeTestCoverage } from './coverage-snapshot.js';

const files = ['a.test.ts', 'b.test.ts'];
const id = (file: string): string => `${file} > greets`;
const retried = (file: string): RecordedAttempt[] => [
  { case: id(file), attempt: 1, ended: 'failed', duration: 2, message: 'expected hello' },
  { case: id(file), attempt: 2, ended: 'passed', duration: 1 },
];

/** The ids of the cases `bytes` holds, in row order. */
const ids = (bytes: Uint8Array): string[] => decodeExecutionIndex(bytes).tests.map((test) => test.id);

/** A case index of one case a file, each calling `greet`. */
const index = (of: readonly string[]): Uint8Array => casesIndex(of.map(id));

/** A case index of the cases `of`, each in the file its id names, each calling `greet`. */
function casesIndex(of: readonly string[]): Uint8Array {
  const tests = of.map((test) => {
    const [file = '', name = ''] = test.split(' > ');
    return { id: test, file, name, stopped: false };
  });
  const block = { ordinal: 0, kind: 'function' as const, digest: 'function', name: 'greet', path: 'greet', startLine: 1, endLine: 1, source: true };
  return encodeAsSetExecutionIndex({
    tests,
    modules: [{ file: 'src/greet.ts', blocks: [{ ...block, crossings: tests.map((_, test) => ({ test, distance: 0 })) }] }],
  });
}

let root: string;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'variance-landing-attempts-'));
  for (const file of files) await writeFile(join(root, file), '');
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** A record whose run ran every case of `ran`, one a file, and kept `attempts`, `undefined` when it kept none. Its seed carried the cases of `carried`. */
const record = (ran: readonly string[], attempts: readonly RecordedAttempt[] | undefined, carried: readonly string[] = []) =>
  recordOf(ran, [...carried, ...ran].map(id), ran.map(id), attempts);

/**
 * The record a landing lays, as the combine of a run's shards writes it: a run
 * of `ran`'s files whose index holds `cases` and whose last-run layer names
 * `run`, the cases it ran, or that has none when `run` is `undefined`, as a
 * record that crossed a checkout has none; the attempts its seams kept,
 * `undefined` when none.
 */
async function recordOf(ran: readonly string[], cases: readonly string[], run: readonly string[] | undefined, attempts: readonly RecordedAttempt[] | undefined) {
  const tests = [...new Set(ran.map((test) => test.split(' > ')[0]!))];
  const path = join(root, `${(run ?? cases).join('+')}.bin`);
  const last = { commit: 'c0ffee', at: '2026-12-04T00:00:00.000Z', files: tests, cases: run };
  await writeTestCoverage(path, { version: 3, instrumentation: 'fixture', tests: [], modules: [] }, {
    index: casesIndex(cases),
    ...(run === undefined ? {} : { last: Buffer.from(JSON.stringify(last)) }),
    ...(attempts === undefined ? {} : { attempts: attemptsSection(attempts, cases) }),
  });
  return { path, coverage: { commit: 'c0ffee', tests: tests.map((file) => ({ file, complete: true })), modules: [{ file: 'src/greet.ts', sourceDigest: 'v1:base' }] } };
}

/** The attempts a landing of `landed` leaves over a record of both files that held `held`. */
async function landed(landed: Awaited<ReturnType<typeof record>>, held?: readonly RecordedAttempt[]) {
  const previous = { index: index(files), ...(held === undefined ? {} : { attempts: attemptsSection(held, ids(index(files))) }) };
  const { sections } = await landCases(join(root, 'coverage.bin'), previous, root, landed, new Map([['src/greet.ts', 'v1:base']]));
  return sections.attempts === undefined ? undefined : keptAttemptsOf(sections.attempts, sections.index, ids(sections.index!));
}

describe('the attempts a landing leaves over a record that kept none', () => {
  it('are kept once its run ran every case the record holds', async () => {
    expect(await landed(await record(files, retried('b.test.ts')))).toEqual(retried('b.test.ts'));
  });

  it('are not kept while a case of the record did not run, carried by the run\'s seed or not', async () => {
    expect(await landed(await record(['b.test.ts'], retried('b.test.ts')))).toBeUndefined();
    expect(await landed(await record(['b.test.ts'], retried('b.test.ts'), ['a.test.ts']))).toBeUndefined();
  });
});

describe('the attempts a landing leaves when the run that ran cases kept none', () => {
  it('are not kept, whatever the record held', async () => {
    expect(await landed(await record(files, undefined))).toBeUndefined();
    expect(await landed(await record(files, undefined), retried('a.test.ts'))).toBeUndefined();
  });
});

describe('the attempts a landing leaves over a record that kept them', () => {
  it('are the record\'s for a case the run did not run, and the run\'s for one it ran', async () => {
    expect(await landed(await record(['b.test.ts'], []), [...retried('a.test.ts'), ...retried('b.test.ts')])).toEqual(retried('a.test.ts'));
  });
});

describe('a landing of a record that names no last run, as one that crossed a checkout', () => {
  it('credits it with no case, so its attempts are not kept and the record\'s stand', async () => {
    const crossed = await recordOf(files, files.map(id), undefined, retried('b.test.ts'));
    expect(await landed(crossed)).toBeUndefined();
    expect(await landed(crossed, retried('a.test.ts'))).toEqual(retried('a.test.ts'));
  });
});

describe('a landing of a record whose run carried a case of a file it ran in part', () => {
  it('names only the cases the run ran in its last-run layer, and keeps the record\'s attempts of the carried one', async () => {
    const [x, y, z] = ['a.test.ts > x', 'a.test.ts > y', 'a.test.ts > z'];
    const failed = (test: string): RecordedAttempt => ({ case: test, attempt: 1, ended: 'failed' });
    const passed = (test: string): RecordedAttempt => ({ case: test, attempt: 1, ended: 'passed' });
    const ran = await recordOf([x, y], [x, y, z], [x, y], [passed(x), passed(y), passed(z)]);
    const previous = { index: casesIndex([x, y, z]), attempts: attemptsSection([failed(z)], [x, y, z]) };
    const { sections } = await landCases(join(root, 'coverage.bin'), previous, root, ran, new Map([['src/greet.ts', 'v1:base']]));
    expect(lastCaseRunOf(sections)?.cases).toEqual([x, y]);
    expect(keptAttemptsOf(sections.attempts!, sections.index, ids(sections.index!))).toEqual([passed(x), passed(y), failed(z)]);
  });
});

describe('the attempts of one run laid over the record', () => {
  it('are not kept when they take more than the record keeps of its cases, and the run says so rather than failing', async () => {
    const said = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    try {
      const many = Array.from({ length: 400 }, (_, n): RecordedAttempt => ({ case: id('a.test.ts'), attempt: n + 1, ended: 'failed', message: 'x'.repeat(500) }));
      const sections = await layCases({ index: index(files), attempts: attemptsSection([], ids(index(files))) }, index(files), root, { tests: [{ file: 'a.test.ts', complete: true }], attempts: many });
      expect(sections.attempts).toBeUndefined();
      expect(said).toHaveBeenCalledWith(expect.stringContaining('past what the record keeps'));
    } finally {
      said.mockRestore();
    }
  });
});
