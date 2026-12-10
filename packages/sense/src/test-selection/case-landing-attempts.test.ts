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
import { writeTestCoverage } from './index.js';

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

/** A shard that ran `file`, and the attempts its seam kept; `undefined` when it kept none. Its seed carried the cases of `carried`. */
const shard = (file: string, attempts: readonly RecordedAttempt[] | undefined, carried: readonly string[] = []) =>
  shardOf(file, [...carried, file].map(id), [id(file)], attempts);

/**
 * A shard of `file` whose index holds `cases` and whose last-run layer names
 * `ran`, the cases it ran, or that has none when `ran` is `undefined`, as a
 * record that crossed a checkout has none; the attempts its seam kept,
 * `undefined` when none.
 */
async function shardOf(file: string, cases: readonly string[], ran: readonly string[] | undefined, attempts: readonly RecordedAttempt[] | undefined) {
  const path = join(root, `${file}-${(ran ?? cases).join('+')}.bin`);
  const last = { commit: 'c0ffee', at: '2026-12-04T00:00:00.000Z', files: [file], cases: ran };
  await writeTestCoverage(path, { version: 3, instrumentation: 'fixture', tests: [], modules: [] }, {
    index: casesIndex(cases),
    ...(ran === undefined ? {} : { last: Buffer.from(JSON.stringify(last)) }),
    ...(attempts === undefined ? {} : { attempts: attemptsSection(attempts, cases) }),
  });
  return { path, coverage: { commit: 'c0ffee', tests: [{ file, complete: true }], modules: [{ file: 'src/greet.ts', sourceDigest: 'v1:base' }] } };
}

/** The attempts a landing of `shards` leaves over a record of both files that held `held`. */
async function landed(shards: Awaited<ReturnType<typeof shard>>[], held?: readonly RecordedAttempt[]) {
  const previous = { index: index(files), ...(held === undefined ? {} : { attempts: attemptsSection(held, ids(index(files))) }) };
  const { sections } = await landCases(join(root, 'coverage.bin'), previous, root, shards, new Map([['src/greet.ts', 'v1:base']]));
  return sections.attempts === undefined ? undefined : keptAttemptsOf(sections.attempts, sections.index, ids(sections.index!));
}

describe('the attempts a landing leaves over a record that kept none', () => {
  it('are kept once its shards together ran every case the record holds', async () => {
    expect(await landed([await shard('a.test.ts', []), await shard('b.test.ts', retried('b.test.ts'))])).toEqual(retried('b.test.ts'));
    expect(await landed([await shard('b.test.ts', retried('b.test.ts')), await shard('a.test.ts', [])])).toEqual(retried('b.test.ts'));
  });

  it('are not kept while a case of the record ran in none of its shards, carried by a shard\'s seed or not', async () => {
    expect(await landed([await shard('b.test.ts', retried('b.test.ts'))])).toBeUndefined();
    expect(await landed([await shard('b.test.ts', retried('b.test.ts'), ['a.test.ts'])])).toBeUndefined();
  });
});

describe('the attempts a landing leaves when a shard that ran cases kept none', () => {
  it('are not kept, whichever shard came first and whatever the record held', async () => {
    const [kept, none] = [await shard('b.test.ts', retried('b.test.ts')), await shard('a.test.ts', undefined)];
    expect(await landed([none, kept])).toBeUndefined();
    expect(await landed([kept, none])).toBeUndefined();
    expect(await landed([none, kept], retried('a.test.ts'))).toBeUndefined();
  });
  it('are kept beside a shard that ran no case, and so had none to keep', async () => {
    const idle = { ...(await shardOf('a.test.ts', [id('a.test.ts')], [], undefined)), coverage: { commit: 'c0ffee', tests: [], modules: [] } };
    expect(await landed([idle, await shard('b.test.ts', [])], retried('a.test.ts'))).toEqual(retried('a.test.ts'));
  });
});

describe('the attempts a landing leaves over a record that kept them', () => {
  it('are the record\'s for a case no shard ran, and the shard\'s for one it ran', async () => {
    expect(await landed([await shard('b.test.ts', [])], [...retried('a.test.ts'), ...retried('b.test.ts')])).toEqual(retried('a.test.ts'));
  });
});

describe('the attempts a landing leaves when shards split one file\'s cases', () => {
  it('are each shard\'s for the cases it ran, never a row it carried for a case another shard ran', async () => {
    const [x, y] = ['a.test.ts > x', 'a.test.ts > y'];
    const failed = (test: string): RecordedAttempt => ({ case: test, attempt: 1, ended: 'failed' });
    const passed = (test: string): RecordedAttempt => ({ case: test, attempt: 1, ended: 'passed' });
    const shards = [
      await shardOf('a.test.ts', [x, y], [x], [passed(x), failed(y)]),
      await shardOf('a.test.ts', [x, y], [y], [failed(x), passed(y)]),
    ];
    const previous = { index: casesIndex([x, y]), attempts: attemptsSection([failed(x), failed(y)], [x, y]) };
    const { sections } = await landCases(join(root, 'coverage.bin'), previous, root, shards, new Map([['src/greet.ts', 'v1:base']]));
    expect(keptAttemptsOf(sections.attempts!, sections.index, ids(sections.index!))).toEqual([passed(x), passed(y)]);
  });
});

describe('a landing of shards whose records name no last run, as records that crossed a checkout', () => {
  it('credits them with no case, so their attempts are not kept and the record\'s stand', async () => {
    const shards = [await shardOf('a.test.ts', [id('a.test.ts')], undefined, []), await shardOf('b.test.ts', [id('b.test.ts')], undefined, retried('b.test.ts'))];
    expect(await landed(shards)).toBeUndefined();
    expect(await landed(shards, retried('a.test.ts'))).toEqual(retried('a.test.ts'));
  });
});

describe('a landing of shards that split one file and name no last run, as records that crossed a checkout', () => {
  it('credits neither with a case, so no carried row beats the record and its last-run layer names no case', async () => {
    const [x, y, z] = ['a.test.ts > x', 'a.test.ts > y', 'a.test.ts > z'];
    const failed = (test: string): RecordedAttempt => ({ case: test, attempt: 1, ended: 'failed' });
    const passed = (test: string): RecordedAttempt => ({ case: test, attempt: 1, ended: 'passed' });
    const shards = [
      await shardOf('a.test.ts', [x, y, z], undefined, [passed(x), failed(y), passed(z)]),
      await shardOf('a.test.ts', [x, y, z].reverse(), undefined, [failed(x), passed(y), passed(z)]),
    ];
    const previous = { index: casesIndex([x, y, z]), attempts: attemptsSection([failed(z)], [x, y, z]) };
    const { sections } = await landCases(join(root, 'coverage.bin'), previous, root, shards, new Map([['src/greet.ts', 'v1:base']]));
    const kept = sections.attempts === undefined ? undefined : keptAttemptsOf(sections.attempts, sections.index, ids(sections.index!));
    expect([undefined, [failed(z)]]).toContainEqual(kept);
    expect(lastCaseRunOf(sections)?.cases).toEqual([]);
  });
});

describe('a landing of shards that split one file and carried a case of it neither ran', () => {
  it('names only the cases the shards ran in its last-run layer, and keeps the record\'s attempts of the carried one', async () => {
    const [x, y, z] = ['a.test.ts > x', 'a.test.ts > y', 'a.test.ts > z'];
    const failed = (test: string): RecordedAttempt => ({ case: test, attempt: 1, ended: 'failed' });
    const passed = (test: string): RecordedAttempt => ({ case: test, attempt: 1, ended: 'passed' });
    const shards = [
      await shardOf('a.test.ts', [x, y, z], [x], [passed(x), failed(y), passed(z)]),
      await shardOf('a.test.ts', [x, y, z], [y], [failed(x), passed(y), passed(z)]),
    ];
    const previous = { index: casesIndex([x, y, z]), attempts: attemptsSection([failed(z)], [x, y, z]) };
    const { sections } = await landCases(join(root, 'coverage.bin'), previous, root, shards, new Map([['src/greet.ts', 'v1:base']]));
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
