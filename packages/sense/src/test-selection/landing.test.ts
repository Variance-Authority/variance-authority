import { existsSync } from 'node:fs';
import { appendFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { sourceIndexPath } from '../source-index.js';
import { digestString } from '../digest.js';
import type { TestCoverage } from './coverage.js';
import { commitRunsFile, localRecordOf, readCommitRuns } from './commit-runs-read.js';
import { decodeTestCoverage, type RunCoverage } from './format.js';
import { landRun } from './landing.js';
import { checkout, COMMITTED, FILE, FIRST_EDITED, NOTED, recording, TESTS, type Checkout } from './landing.fixture.js';
import { localEntries } from './local-entries.js';
import { testCoverageFile } from './record-location.js';

const interrupted = vi.hoisted(() => ({ next: false }));

vi.mock('./record-bytes.js', async (actual) => {
  const real = await actual<typeof import('./record-bytes.js')>();
  return {
    ...real,
    writeCoverageBytes: async (...args: Parameters<typeof real.writeCoverageBytes>) => {
      await real.writeCoverageBytes(...args);
      if (!interrupted.next) return;
      interrupted.next = false;
      throw new Error('stopped');
    },
  };
});

/** A runner's teardown: a run of `COMMITTED` or an edit of it lands over whatever its checkout holds. */
const [FIRST, SECOND] = TESTS as [string, string];

const recordIn = (at: Checkout): string => testCoverageFile(at.root, { cacheRoot: at.cacheRoot });

/** Put `text` on disk and land a run over it, `change` applied to the run. */
async function ranOver(at: Checkout, text: string, change = (run: TestCoverage): RunCoverage => run): Promise<string> {
  await writeFile(resolve(at.root, FILE), text, 'utf8');
  await landRun(recordIn(at), change(recording(text, at.commit)), at.root);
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

const landedIn = async (at: Checkout) => ({ commits: await testsIn(recordIn(at)), local: await testsIn(localRecordOf(recordIn(at))) });

const entries = (at: Checkout) => localEntries(localRecordOf(recordIn(at)), at.root, TESTS.map((test) => ({ test, kinds: ['region'], incomplete: false, unheld: false })), [at.commit]);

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
      await landRun(recordIn(at), recording(FIRST_EDITED, at.commit), at.root);

      expect(existsSync(recordIn(at))).toBe(false);
      expect(await testsIn(localRecordOf(recordIn(at)))).toEqual(TESTS);
      expect(entries(at)).toEqual({ held: [SECOND], failed: [] });
    });
  });

  it('keeps a run in the local record when it read another text than the commit holds, though nothing says the file was edited', async () => {
    await checkout(async (at) => {
      // The file was put back by something that left its times older than the run.
      const started = vi.spyOn(process, 'uptime').mockReturnValue(0);
      try {
        await landRun(recordIn(at), recording(FIRST_EDITED, at.commit), at.root);
      } finally {
        started.mockRestore();
      }

      expect(await landedIn(at)).toEqual({ commits: [], local: TESTS });
    });
  });

  it.each([
    ['a fixture at another text than the commit holds', 'test/setup.ts', 'export const setup = 2;\n', 'local'],
    ['a file the commit lacks', 'test/absent.ts', 'export {};\n', 'local'],
    ['a name that is no file', 'service:prices', 'v1', 'local'],
    ['a fixture at the text the commit holds', 'test/setup.ts', 'export {};\n', 'commits'],
    ['a built file that git ignores', 'dist/built.js', 'export {};\n', 'commits'],
  ])('lands a run that rests on %s in one record alone', async (_, name, text, where) => {
    await checkout(async (at) => {
      await mkdir(resolve(at.root, 'dist'));
      await writeFile(resolve(at.root, '.gitignore'), 'dist/\n', 'utf8');
      await writeFile(resolve(at.root, 'dist/built.js'), 'export {};\n', 'utf8');
      await writeFile(resolve(at.root, 'test/setup.ts'), 'export {};\n', 'utf8');
      await at.git('add', '--all');
      await at.git('commit', '--quiet', '--message', 'a setup file');

      await ranOver({ ...at, commit: await at.git('rev-parse', 'HEAD') }, COMMITTED, (run) => ({
        ...run,
        tests: run.tests.map((row) => ({ ...row, preconditions: [...row.preconditions, { name, digest: digestString(text) }] })),
      }));

      expect(await landedIn(at)).toEqual(where === 'local' ? { commits: [], local: TESTS } : { commits: TESTS, local: [] });
    });
  });

  it('keeps a run in the local record, holding none of its passes, when another commit was checked out while it went', async () => {
    await checkout(async (at) => {
      const ran = recording(COMMITTED, at.commit);
      await writeFile(resolve(at.root, 'src/other.ts'), 'export const other = 1;\n', 'utf8');
      await at.git('add', '--all');
      await at.git('commit', '--quiet', '--message', 'another module');

      await landRun(recordIn(at), ran, at.root);

      expect(await landedIn(at)).toEqual({ commits: [], local: TESTS });
      expect(entries(at).held).toEqual([]);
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

describe('what the record says of the suite it holds', () => {
  const part = (run: TestCoverage): RunCoverage => ({ ...only(FIRST)(run), part: true });

  it('holds part of the suite while every run laid on it since nothing left test files out', async () => {
    await checkout(async (at) => {
      const record = await ranOver(at, COMMITTED, part);
      expect((await readCommitRuns(record))?.part).toBe(true);

      await ranOver(at, COMMITTED, part);
      expect((await readCommitRuns(record))?.part).toBe(true);

      await ranOver(at, COMMITTED);
      expect((await readCommitRuns(record))?.part).toBeUndefined();

      await ranOver(at, COMMITTED, part);
      expect((await readCommitRuns(record))?.part).toBeUndefined();
    });
  });
});

describe('what the local record says of the tests that ran over edits', () => {
  it('needs no source index when the only pass entered the edited region', async () => {
    await checkout(async (at) => {
      await ranOver(at, FIRST_EDITED, failing(SECOND));
      await writeFile(resolve(at.root, FILE), COMMITTED, 'utf8');

      expect(entries(at)).toEqual({ held: [], failed: [SECOND] });
      expect(existsSync(sourceIndexPath(at.root))).toBe(false);
    });
  });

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

describe('a local record whose write was cut short', () => {
  /** Land a run of `text` that stops once the record is on disk and before its runs are. */
  async function stopped(at: Checkout, text: string, change?: (run: TestCoverage) => TestCoverage): Promise<void> {
    interrupted.next = true;
    await expect(ranOver(at, text, change)).rejects.toThrow('stopped');
  }

  it('holds no pass when the record was replaced and the runs beside it were not', async () => {
    await checkout(async (at) => {
      await ranOver(at, FIRST_EDITED);
      expect(entries(at).held).toEqual(TESTS);

      await stopped(at, NOTED);
      await writeFile(resolve(at.root, FILE), FIRST_EDITED, 'utf8');
      expect(entries(at).held).toEqual([]);
    });
  });

  it('leaves no runs beside a record written again with the same bytes', async () => {
    await checkout(async (at) => {
      const run = recording(FIRST_EDITED, at.commit);
      const land = (): Promise<string> => ranOver(at, FIRST_EDITED, () => run);
      await land();
      await land();
      const before = await readFile(localRecordOf(recordIn(at)));

      await stopped(at, FIRST_EDITED, () => run);

      expect((await readFile(localRecordOf(recordIn(at)))).equals(before)).toBe(true);
      expect(existsSync(commitRunsFile(localRecordOf(recordIn(at))))).toBe(false);
      expect(entries(at).held).toEqual([]);
    });
  });

  it('holds no pass by runs that name another record, or none', async () => {
    await checkout(async (at) => {
      await ranOver(at, FIRST_EDITED);
      const beside = commitRunsFile(localRecordOf(recordIn(at)));
      const { snapshot, ...unbound } = JSON.parse(await readFile(beside, 'utf8')) as Record<string, unknown>;
      expect(snapshot).toMatch(/^sha256:[0-9a-f]{64}$/);

      for (const runs of [unbound, { ...unbound, snapshot: `sha256:${'0'.repeat(64)}` }]) {
        await writeFile(beside, JSON.stringify(runs), 'utf8');
        expect(entries(at).held).toEqual([]);
        expect(await readCommitRuns(localRecordOf(recordIn(at)))).toBeUndefined();
      }
    });
  });

  it('keeps a failure the record holds, though the runs beside it were never written', async () => {
    await checkout(async (at) => {
      await ranOver(at, FIRST_EDITED);
      await stopped(at, NOTED, failing(FIRST));
      expect(entries(at)).toEqual({ held: [], failed: [FIRST] });
    });
  });
});
