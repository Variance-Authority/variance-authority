import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { landRun } from '@variance-authority/sense/landing';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { ask, atRecord, checkout, FEE_TEST, json, made, PAY, PAY_FILE, REFUNDED } from './coverage-over-text.fixture.js';
import { hashObject } from './review-fixture.js';

let cache: string;

beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), 'variance-coverage-local-cache-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await Promise.all([cache, ...made].map((dir) => rm(dir, { recursive: true, force: true })));
});

/** A checkout whose record at its commit holds a run of `charge` alone. */
const charged = () => checkout({ ...atRecord, refund: [] });

/** Edits the test of `refund` and lands its run over `text`, as a run before the commit does. */
async function runBeforeCommitting(at: string, commit: string, text = PAY): Promise<void> {
  await writeFile(join(at, PAY_FILE), text);
  await writeFile(join(at, FEE_TEST), "import { refund } from './pay';\nrefund(3);\n");
  const regions = [
    { kind: 'module', name: PAY_FILE, path: 'module', startLine: 1, endLine: 7, entered: true },
    { kind: 'function', name: 'charge', path: 'entry', startLine: 1, endLine: 3, entered: false },
    { kind: 'function', name: 'refund', path: 'entry', startLine: 5, endLine: 7, entered: true },
  ] as const;
  await landRun(testCoverageFile(at, { suite: 'unit' }), {
    version: 3,
    instrumentation: INSTRUMENTATION_ID,
    commit,
    tests: [{ file: FEE_TEST, complete: true, preconditions: [] }],
    modules: [{
      file: PAY_FILE,
      sourceDigest: digestString(text),
      sourceBlob: hashObject(text),
      instrumented: true,
      blocks: regions.map(({ entered, ...region }, ordinal) => ({
        ...region, ordinal, ...(ordinal === 0 ? {} : { owner: 0 }),
        digest: digestString(`${region.kind} ${region.name}`), source: true, testFiles: entered ? [FEE_TEST] : [],
      })),
    }],
  }, at, {
    fresh: encodeAsSetExecutionIndex({
      tests: [{ id: '1', file: FEE_TEST, name: 'runs', stopped: false }],
      modules: [{
        file: PAY_FILE,
        blocks: regions.map(({ entered, ...region }) => ({
          ...region, source: true,
          crossings: entered ? [{ test: 0, distance: 0, ...(region.kind === 'module' ? { loaded: true } : {}) }] : [],
        })),
      }],
    }),
    run: { tests: [{ file: FEE_TEST, complete: true }], commit },
  });
}

/** Removes the record at the commit, which leaves the run over uncommitted edits alone. */
async function withoutTheCommits(at: string): Promise<void> {
  const record = testCoverageFile(at, { suite: 'unit' });
  await Promise.all([record, commitRunsFile(record)].map((file) => rm(file)));
}

describe('coverage after a test ran over uncommitted edits', () => {
  it('counts the regions that test ran beside those the runs at the commit ran', async () => {
    const { at, recorded } = await charged();
    const before = await json('--root', at);
    await runBeforeCommitting(at, recorded);

    const after = await json('--root', at);

    expect(before.count).toMatchObject({ run: 2, over: { this: 2 } });
    expect(after.count).toMatchObject({ run: 3, over: { this: 3, older: 0, notKnown: 0 } });
  });

  it('counts a suite that has run only over uncommitted edits', async () => {
    const { at, recorded } = await charged();
    await runBeforeCommitting(at, recorded);
    await withoutTheCommits(at);

    const answer = await ask('--root', at);

    expect(answer).toMatchObject({ code: 0, err: '' });
    expect((await json('--root', at)).count).toMatchObject({ run: 1, over: { this: 1 } });
  });

  it('counts the regions of that only run as not known once the text it ran over is gone from disk', async () => {
    const { at, recorded } = await charged();
    await runBeforeCommitting(at, recorded, REFUNDED);
    await withoutTheCommits(at);
    await writeFile(join(at, PAY_FILE), PAY.replace('-amount', '-amount * 3'));

    expect((await json('--root', at)).count).toMatchObject({ run: 1, over: { this: 0, notKnown: 1 } });
  });
});
