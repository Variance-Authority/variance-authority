import { existsSync } from 'node:fs';
import { appendFile, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { digestString } from '../digest.js';
import type { TestCoverage } from './coverage.js';
import { localRecordOf, readCommitRuns } from './commit-runs-read.js';
import { decodeTestCoverage } from './format.js';
import { landRun } from './landing.js';
import { checkout, COMMITTED, FILE, FIRST_EDITED, NOTED, recording, TESTS, type Checkout } from './landing.fixture.js';
import { localEntries } from './local-entries.js';
import { testCoverageFile } from './record-location.js';

/** A runner's teardown: a run of `COMMITTED` or an edit of it lands over whatever its checkout holds. */
const [FIRST, SECOND] = TESTS as [string, string];

const recordIn = (at: Checkout): string => testCoverageFile(at.root, { cacheRoot: at.cacheRoot });

/** Put `text` on disk and land a run over it, `change` applied to the run. */
async function ranOver(at: Checkout, text: string, change = (run: TestCoverage) => run): Promise<string> {
  await writeFile(resolve(at.root, FILE), text, 'utf8');
  await landRun(recordIn(at), change(recording(text, at.commit)), at.root, at.cacheRoot);
  return recordIn(at);
}

const only = (...files: string[]) => (run: TestCoverage): TestCoverage => ({
  ...run,
  tests: run.tests.filter(({ file }) => files.includes(file)),
  modules: run.modules.map((module) => ({
    ...module,
    blocks: module.blocks.map((block) => ({ ...block, testFiles: block.testFiles.filter((file) => files.includes(file)) })),
  })),
});

const failing = (test: string) => (run: TestCoverage): TestCoverage =>
  ({ ...run, tests: run.tests.map((row) => (row.file === test ? { ...row, complete: false } : row)) });

const testsIn = async (record: string): Promise<readonly string[]> =>
  existsSync(record) ? decodeTestCoverage(await readFile(record)).tests.map(({ file }) => file) : [];

const entries = (at: Checkout) => localEntries(localRecordOf(recordIn(at)), at.root, TESTS, [at.commit]);

describe('which record a run is written to', () => {
  it('writes a run over an edit beside the record of the commits, which it leaves as it was', async () => {
    await checkout(async (at) => {
      const record = await ranOver(at, COMMITTED);
      const before = await readFile(record);

      await ranOver(at, FIRST_EDITED);

      expect((await readFile(record)).equals(before)).toBe(true);
      expect(await testsIn(localRecordOf(record))).toEqual(TESTS);
      expect((await readCommitRuns(localRecordOf(record)))?.landings.map(({ texts }) => texts)).toEqual([{ [FILE]: digestString(FIRST_EDITED) }]);
    });
  });

  it('stores no text of a file the tests ran over, whatever they were run over', async () => {
    await checkout(async (at) => {
      await ranOver(at, NOTED);
      await ranOver(at, FIRST_EDITED);

      const held = await readdir(at.cacheRoot, { recursive: true, withFileTypes: true });
      expect(held.filter((entry) => entry.isFile()).map(({ name }) => name).filter((name) => !name.startsWith('coverage'))).toEqual([]);
      expect(held.map(({ name }) => name)).not.toContain('.texts');
    });
  });

  it('writes a run to the record of the commits when the only edit is to a file no test of it loaded', async () => {
    await checkout(async (at) => {
      await writeFile(resolve(at.root, 'src/other.ts'), 'export const other = 1;\n', 'utf8');
      await at.git('add', '--all');
      await at.git('commit', '--quiet', '--message', 'another module');
      await writeFile(resolve(at.root, 'src/other.ts'), 'export const other = 2;\n', 'utf8');

      const record = await ranOver({ ...at, commit: await at.git('rev-parse', 'HEAD') }, COMMITTED);

      expect(await testsIn(record)).toEqual(TESTS);
      expect(existsSync(localRecordOf(record))).toBe(false);
    });
  });

  it('writes a run over an edit put back while it went to the local record, though git calls the tree clean', async () => {
    await checkout(async (at) => {
      await landRun(recordIn(at), recording(FIRST_EDITED, at.commit), at.root, at.cacheRoot);

      expect(existsSync(recordIn(at))).toBe(false);
      expect(await testsIn(localRecordOf(recordIn(at)))).toEqual(TESTS);
      expect(entries(at)).toEqual({ held: [SECOND], failed: [] });
    });
  });

  it('writes a run to the record of the commits when a plugin handed the runner another text of a file nobody edited', async () => {
    await checkout(async (at) => {
      // The run starts after the checkout was written, so the difference is no edit of it.
      const started = vi.spyOn(process, 'uptime').mockReturnValue(0);
      try {
        await landRun(recordIn(at), recording(FIRST_EDITED, at.commit), at.root, at.cacheRoot);
      } finally {
        started.mockRestore();
      }

      expect(await testsIn(recordIn(at))).toEqual(TESTS);
      expect(existsSync(localRecordOf(recordIn(at)))).toBe(false);
    });
  });

  it('takes the tests a run at a commit ran out of the local record, and the record with the last of them', async () => {
    await checkout(async (at) => {
      const record = await ranOver(at, FIRST_EDITED);

      await ranOver(at, COMMITTED, only(FIRST));
      expect(await testsIn(localRecordOf(record))).toEqual([SECOND]);

      await ranOver(at, COMMITTED, only(SECOND));
      expect(existsSync(localRecordOf(record))).toBe(false);
    });
  });
});

describe('what the local record says of the tests that ran over edits', () => {
  it('holds the last run of each test alone', async () => {
    await checkout(async (at) => {
      await ranOver(at, FIRST_EDITED, failing(FIRST));
      expect(entries(at)).toEqual({ held: [SECOND], failed: [FIRST] });

      await ranOver(at, FIRST_EDITED);
      expect(entries(at)).toEqual({ held: TESTS, failed: [] });
    });
  });

  it('keeps a failure once the edit is gone, and over a run of another test', async () => {
    await checkout(async (at) => {
      await ranOver(at, FIRST_EDITED, failing(FIRST));
      await ranOver(at, NOTED, only(SECOND));
      await writeFile(resolve(at.root, FILE), COMMITTED, 'utf8');

      expect(entries(at).failed).toEqual([FIRST]);
    });
  });

  it('holds the pass of the test that read the setup file on disk, not of the one that read another text of it', async () => {
    await checkout(async (at) => {
      const setup = 'test/setup.ts';
      await writeFile(resolve(at.root, setup), 'export {};\n', 'utf8');
      await at.git('add', '--all');
      await at.git('commit', '--quiet', '--message', 'a setup file');
      await appendFile(resolve(at.root, setup), '// edited\n', 'utf8');
      const text = await readFile(resolve(at.root, setup), 'utf8');

      await ranOver({ ...at, commit: await at.git('rev-parse', 'HEAD') }, COMMITTED, (run) => ({
        ...run,
        tests: run.tests.map((row) => ({
          ...row,
          preconditions: [...row.preconditions, { name: setup, digest: digestString(row.file === FIRST ? text : 'export {};\n') }],
        })),
      }));

      expect(entries(at).held).toEqual([FIRST]);
    });
  });
});
