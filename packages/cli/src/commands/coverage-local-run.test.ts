import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { prepareJourneys } from '@variance-authority/sense/journeys';
import { landRun } from '@variance-authority/sense/landing';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { ask, atRecord, checkout, FEE_TEST, json, made, PAY, PAY_FILE, REFUNDED } from './coverage-over-text.fixture.js';
import { recordOfRun } from './select-evidence.fixture.js';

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
  const coverage = recordOfRun(at, commit, [
    { test: { file: FEE_TEST, complete: true, preconditions: [] }, entered: { [PAY_FILE]: ['refund'] } },
  ]);
  await landRun(testCoverageFile(at, { suite: 'unit' }), coverage, at, {
    fresh: encodeAsSetExecutionIndex({
      tests: [{ id: '1', file: FEE_TEST, name: 'runs', stopped: false }],
      modules: coverage.modules.map(({ file, blocks }) => ({
        file,
        blocks: blocks.map(({ kind, name, path, startLine, endLine, testFiles }) => ({
          kind, name, path, startLine, endLine, source: true,
          crossings: testFiles.map(() => ({ test: 0, distance: 0, ...(kind === 'module' ? { loaded: true } : {}) })),
        })),
      })),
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

  it('reads the bridges once the index is brought up to the edits, as it did before the run', async () => {
    const { at, recorded } = await charged();
    await runBeforeCommitting(at, recorded);
    await updateSourceIndex(at);
    await prepareJourneys(at);

    expect(await json('--root', at, '--bridges')).toMatchObject({ count: { run: 3 }, bridges: { missed: [] } });
  });

  it('reads the bridges of a suite that has run only over uncommitted edits', async () => {
    const { at, recorded } = await charged();
    await runBeforeCommitting(at, recorded);
    await withoutTheCommits(at);
    await updateSourceIndex(at);
    await prepareJourneys(at);

    expect(await json('--root', at, '--bridges')).toMatchObject({ count: { run: 1 }, bridges: { cases: 1, missed: [] } });
  });
});
