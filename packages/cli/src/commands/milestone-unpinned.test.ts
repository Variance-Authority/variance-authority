import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { landRun } from '@variance-authority/sense/landing';
import { seedTestCoverage } from '@variance-authority/sense/mainline';
import { readOwnLayer, testCoverageFile } from '@variance-authority/sense/record-location';
import { withIndexLock } from '@variance-authority/sense/record-upkeep';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { covering } from './covering.js';
import { collectedBoth, gitPublished, PUSH } from './mainline-fixture.js';
import { git, LOCAL, ranAlone } from './milestone-pin.fixture.js';
import { suiteBase } from './suite-base.js';
import { publishSuite } from './suite-share.js';

vi.mock('ci-info', () => ({ isCI: false }));

let home: string;
beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'variance-unpinned-')));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

/** A worktree of a clone of `origin`, its cache the laptop's, and the path its `unit` record is written at. */
async function worktreeOf(origin: string) {
  const primary = join(home, 'clone');
  await git(home, 'clone', '--quiet', origin, primary);
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));
  const worktree = join(home, 'feature');
  await git(primary, 'worktree', 'add', '--quiet', '--detach', worktree);
  return { worktree, own: testCoverageFile(worktree, { suite: 'unit' }) };
}

const ALONE = { id: 'test/other.test.ts > stands alone', file: 'test/other.test.ts', name: 'stands alone', stopped: false };

/** One run of `test/other.test.ts` alone, under `instrumentation`, entering `src/probed.ts` and nothing else. */
async function ranOther(own: string, worktree: string, commit: string, instrumentation: string) {
  const crossings = [{ test: 0, distance: 0 }];
  await landRun(own, { ...ranAlone(commit, ALONE.file), instrumentation }, worktree, {
    fresh: encodeAsSetExecutionIndex({
      tests: [ALONE],
      modules: [{ file: 'src/probed.ts', blocks: [{ kind: 'module', name: '', path: '', startLine: 1, endLine: 1, source: true, crossings }] }],
    }),
    run: { tests: [{ file: ALONE.file, complete: true }], commit },
  });
}

/** What `covering --file <file> --suite unit` answers in `worktree`, or the refusal it gives. */
async function asked(worktree: string, file = 'src/total.ts') {
  const argv = ['--file', file, '--root', worktree, '--suite', 'unit'];
  return covering(parseCoveringArgs(readFlags(argv, 'covering', flagsFor('covering'), synopsisFor('covering'))))
    .catch((error: unknown) => ({ refused: String(error) }));
}

/** The answer names each test file of `tests` once, and `says` neither claims an old ledger nor leaves out the mainline commit. */
function readBeside(answer: Awaited<ReturnType<typeof asked>>, tests: readonly string[], commit: string) {
  expect(answer).toMatchObject({ source: { commit } });
  if ('refused' in answer) return;
  expect([...new Set(answer.tests?.map((test) => test.file))]).toEqual(tests);
  expect(answer.tests?.filter((test) => test.file === tests[0])).toHaveLength(1);
  expect(answer.source?.says).not.toMatch(/before checkouts kept a ledger/);
  expect(answer.source?.says).toContain(commit.slice(0, 9));
}

it('a first run under other probes than the mainline record, of one test file, still leaves the mainline answering the files it did not load', async () => {
  const { origin, first } = await gitPublished(home);
  const { worktree, own } = await worktreeOf(origin);
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'next-probes'))).toMatchObject({ value: { from: 'nothing' } });
  await ranOther(own, worktree, first, 'next-probes');
  expect(await readOwnLayer(own)).toBeUndefined();

  readBeside(await asked(worktree), ['test/total.test.ts'], first);
  // A file the run here entered is answered by its own row.
  readBeside(await asked(worktree, 'src/probed.ts'), ['test/other.test.ts'], first);
  // The question wrote nothing: the next run under the new probes lands on the checkout's record.
  await ranOther(own, worktree, first, 'next-probes');
  readBeside(await asked(worktree), ['test/total.test.ts'], first);
});

it('a first run before any mainline record is kept, of one test file, still leaves the mainline record fetched later answering the files it did not load', async () => {
  const { ci, origin, first } = await gitPublished(home, { publish: false });
  const { worktree, own } = await worktreeOf(origin);
  expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'fixture'))).toMatchObject({ value: undefined });
  await ranOther(own, worktree, first, 'fixture');

  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'ci-cache'));
  const done = await publishSuite(ci, 'unit', { env: PUSH }, { collected: await collectedBoth(home) });
  expect(done).toHaveProperty('published');
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));
  expect(await suiteBase(worktree, { env: LOCAL, fetch: 'always' })).toMatchObject({ from: 'own' });

  readBeside(await asked(worktree), ['test/total.test.ts'], first);
  readBeside(await asked(worktree, 'src/probed.ts'), ['test/other.test.ts'], first);
});

it('a test file the mainline record holds and this checkout deleted is not named, and a file no record holds is still refused as unloaded', async () => {
  const { origin, first } = await gitPublished(home);
  const { worktree, own } = await worktreeOf(origin);
  await git(worktree, 'rm', '--quiet', 'test/total.test.ts');
  await git(worktree, 'commit', '--quiet', '-m', 'drop the total test');
  const head = (await git(worktree, 'rev-parse', 'HEAD')).trim();
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'next-probes'))).toMatchObject({ value: { from: 'nothing' } });
  // The whole suite here is the one test file left.
  await ranOther(own, worktree, head, 'next-probes');

  expect(await asked(worktree)).toMatchObject({ refused: expect.stringMatching(/is not in the index at/) });
  readBeside(await asked(worktree, 'src/probed.ts'), ['test/other.test.ts'], first);
});
