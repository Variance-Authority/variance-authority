import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { TestCoverage } from './coverage.js';
import { readCommitRuns } from './commit-runs-read.js';
import { landRun } from './landing.js';
import { checkout, COMMITTED, FILE, FIRST_EDITED, recording, TESTS, type Checkout } from './landing.fixture.js';
import { readableRecord, refreshViews } from './local-view.js';
import { testCoverageFile } from './record-location.js';
import { recordRead } from './local-view-read.js';

const [FIRST, SECOND] = TESTS as [string, string];

/** The runs a reader is given after a run at the commit and one over an edit, `change` applied to the second. */
async function runsRead(at: Checkout, change: (run: TestCoverage) => TestCoverage) {
  const record = testCoverageFile(at.root, { cacheRoot: at.cacheRoot });
  await landRun(record, recording(COMMITTED, at.commit), at.root, at.cacheRoot);
  await writeFile(resolve(at.root, FILE), FIRST_EDITED, 'utf8');
  await landRun(record, change(recording(FIRST_EDITED, at.commit)), at.root, at.cacheRoot);
  const runs = await readCommitRuns(await readableRecord(record, at.root));
  return (runs?.standing ?? []).map(({ files, partly, texts }) => ({ files, partly, edited: Object.keys(texts ?? {}) }));
}

describe('the runs a reader is given where a run over an edit is laid over the commits’', () => {
  it('leaves a test file the edit’s run did not finish where it last finished, with that run beside it', async () => {
    await checkout(async (at) => {
      const read = await runsRead(at, (run) => ({ ...run, tests: run.tests.map((test) => (test.file === FIRST ? { ...test, complete: false } : test)) }));

      expect(read).toEqual([
        { files: [FIRST], partly: undefined, edited: [] },
        { files: [SECOND], partly: [FIRST], edited: [FILE] },
      ]);
    });
  });

  it('moves a test file the edit’s run finished to that run', async () => {
    await checkout(async (at) => {
      expect(await runsRead(at, (run) => run)).toEqual([{ files: TESTS, partly: undefined, edited: [FILE] }]);
    });
  });

  it('is found without waiting once made, and not after either record it was made of changed', async () => {
    await checkout(async (at) => {
      vi.stubEnv('VARIANCE_AUTHORITY_CACHE', at.cacheRoot);
      try {
        const record = testCoverageFile(at.root);
        await runsRead(at, (run) => run);
        await refreshViews(at.root);
        const made = await readCommitRuns(recordRead(at.root).file);
        await landRun(record, recording(FIRST_EDITED, at.commit), at.root, at.cacheRoot);

        expect(made?.standing.map(({ files, texts }) => ({ files, edited: Object.keys(texts ?? {}) }))).toEqual([{ files: TESTS, edited: [FILE] }]);
        expect(recordRead(at.root).file).toBe(record);
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });
});
