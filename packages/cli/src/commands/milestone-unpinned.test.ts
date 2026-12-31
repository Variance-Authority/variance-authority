import { appendFile, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { landRun } from '@variance-authority/sense/landing';
import { seedTestCoverage } from '@variance-authority/sense/mainline';
import { readOwnLayer, testCoverageFile } from '@variance-authority/sense/record-location';
import { withIndexLock } from '@variance-authority/sense/record-upkeep';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { covering } from './covering.js';
import { collectedBoth, DISCOUNTS, gitPublished, probedModule, PUSH, recordIn, ROUNDS } from './mainline-fixture.js';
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
  vi.restoreAllMocks();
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

/**
 * One run of `test/other.test.ts` alone, under `instrumentation`, entering `src/probed.ts` and nothing else: a
 * run that left `test/total.test.ts` out, and says so, unless `whole` says it was the whole suite. Its test file declares it reads `declares`.
 * With `partly`, it also ran that one case of another test file, whose other cases it left out.
 */
async function ranOther(own: string, worktree: string, commit: string, instrumentation: string, whole?: 'whole', declares: readonly string[] = [], partly?: typeof ALONE) {
  const cases = partly === undefined ? [ALONE] : [ALONE, partly];
  const crossings = cases.map((_, test) => ({ test, distance: 0 }));
  const ran = ranAlone(commit, ALONE.file);
  const preconditions = await Promise.all(declares.map(async (name) => ({ name, digest: digestString(await readFile(join(worktree, name), 'utf8')) })));
  const files = cases.map(({ file }) => ({ file, complete: file === ALONE.file }));
  const tests = files.map((test) => ({ ...test, preconditions }));
  await landRun(own, { ...ran, tests, modules: [probedModule(cases.map(({ file }) => file))], instrumentation, ...(whole === undefined ? { part: true } : {}) }, worktree, {
    fresh: encodeAsSetExecutionIndex({
      tests: cases,
      modules: [{ file: 'src/probed.ts', blocks: [{ kind: 'module', name: '', path: '', startLine: 1, endLine: 1, source: true, crossings }] }],
    }),
    run: { tests: files, commit },
  });
}

/** What `covering --file <file> --suite unit` answers in `worktree`, or the refusal it gives. */
async function asked(worktree: string, file = 'src/total.ts', more: readonly string[] = []) {
  const argv = ['--file', file, '--root', worktree, '--suite', 'unit', ...more];
  return covering(parseCoveringArgs(readFlags(argv, 'covering', flagsFor('covering'), synopsisFor('covering'))))
    .catch((error: unknown) => ({ refused: String(error) }));
}

/**
 * The answer names the test files `tests` and no other, the first by its one case, from the record `by` names:
 * the mainline's at `commit`, or this checkout's own, whose note says it keeps no ledger.
 */
function answered(answer: Awaited<ReturnType<typeof asked>>, tests: readonly string[], by: { readonly mainline: string } | 'own') {
  expect(answer).not.toHaveProperty('refused');
  if ('refused' in answer) return;
  expect(answer.files?.map(({ file }) => file)).toEqual(tests);
  // Its one case, read from one record alone.
  expect(answer.files?.[0]).toMatchObject({ cases: 1, of: 1 });
  if (by === 'own') {
    expect(answer.source).toMatchObject({ from: 'checkout', says: expect.stringMatching(/keeps no ledger: its first run was laid on no base/) });
    return;
  }
  expect(answer).toMatchObject({ at: by.mainline, source: { from: 'mainline' } });
  expect(answer.source?.says).toContain(`published at ${by.mainline}`);
  expect(answer.source?.says).toContain("because this checkout's own record holds part of the suite and no test it ran loaded the file");
  expect(answer.source?.says).toContain('the test files it ran here whole, and those no longer on disk, are not read from it');
}

it('a first run under other probes than the mainline record, of one test file, still leaves the mainline answering the files it did not load', async () => {
  const { origin, first } = await gitPublished(home);
  const { worktree, own } = await worktreeOf(origin);
  await writeFile(join(worktree, 'notes.md'), 'an edit no test reads\n');
  await git(worktree, 'add', 'notes.md');
  await git(worktree, 'commit', '--quiet', '-m', 'an edit no test reads');
  const head = (await git(worktree, 'rev-parse', 'HEAD')).trim();
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'next-probes'))).toMatchObject({ value: { from: 'nothing' } });
  await ranOther(own, worktree, head, 'next-probes');
  expect(await readOwnLayer(own)).toBeUndefined();

  const answer = await asked(worktree);
  answered(answer, ['test/total.test.ts'], { mainline: first });
  // It ran where the mainline ran it, not where this checkout ran its own.
  expect(answer).toMatchObject({ ran: { stands: [{ commit: first, tests: ['test/total.test.ts'] }] } });
  expect(head).not.toBe(first);
  // A buffer handed on standard input is read once: the mainline's answer is framed against it, as against the same text in a file.
  const edited = `// an edit not saved\n${await readFile(join(worktree, 'src/total.ts'), 'utf8')}`;
  await writeFile(join(home, 'buffer.ts'), edited);
  vi.spyOn(process, 'stdin', 'get').mockReturnValue(Readable.from([Buffer.from(edited)]) as typeof process.stdin);
  expect(await asked(worktree, 'src/total.ts', ['--text', '-'])).toEqual(await asked(worktree, 'src/total.ts', ['--text', join(home, 'buffer.ts')]));
  // A file the run here entered is answered by the own record alone.
  answered(await asked(worktree, 'src/probed.ts'), ['test/other.test.ts'], 'own');
  // The question wrote nothing: the next run under the new probes lands on the checkout's record.
  await ranOther(own, worktree, first, 'next-probes');
  answered(await asked(worktree, 'src/probed.ts'), ['test/other.test.ts'], 'own');
  expect(await asked(worktree, 'src/probed.ts')).toMatchObject({ at: first });
  answered(await asked(worktree), ['test/total.test.ts'], { mainline: first });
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

  answered(await asked(worktree), ['test/total.test.ts'], { mainline: first });
  answered(await asked(worktree, 'src/probed.ts'), ['test/other.test.ts'], 'own');
});

it('a run of the whole suite here, which deleted a test file the mainline record holds, refuses a file it never loaded as unloaded', async () => {
  const { origin, first } = await gitPublished(home);
  const { worktree, own } = await worktreeOf(origin);
  await git(worktree, 'rm', '--quiet', 'test/total.test.ts');
  await git(worktree, 'commit', '--quiet', '-m', 'drop the total test');
  const head = (await git(worktree, 'rev-parse', 'HEAD')).trim();
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'next-probes'))).toMatchObject({ value: { from: 'nothing' } });
  // The whole suite here is the one test file left.
  await ranOther(own, worktree, head, 'next-probes', 'whole');

  expect(await asked(worktree)).toMatchObject({ refused: expect.stringMatching(/is not in the index at/) });
  answered(await asked(worktree, 'src/probed.ts'), ['test/other.test.ts'], 'own');
});

it('a file the mainline\'s tests only load, which the first run here did not load, is the mainline\'s to answer and not refused', async () => {
  const { ci, origin, first } = await gitPublished(home, { publish: false });
  // CI's run at the first commit, its one case running `src/total.ts` only while the module loaded.
  await recordIn(ci, first, ['test/total.test.ts'], [DISCOUNTS], 'fixture', undefined, true);
  expect(await publishSuite(ci, 'unit', { env: PUSH }, { collected: await collectedBoth(home) })).toHaveProperty('published');
  const { worktree, own } = await worktreeOf(origin);
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'next-probes'))).toMatchObject({ value: { from: 'nothing' } });
  await ranOther(own, worktree, first, 'next-probes');

  const answer = await asked(worktree);
  expect(answer).not.toHaveProperty('refused');
  // The mainline's one case ran the file only while it loaded: no test file calls into it.
  expect(answer).toMatchObject({ at: first, source: { from: 'mainline' }, files: [], ranges: [{ state: 'loaded', tests: [] }] });
});

it('a file the first run did not load, edited here since the mainline ran it, is framed by the mainline record\'s own text of it', async () => {
  const { origin, first } = await gitPublished(home);
  const { worktree, own } = await worktreeOf(origin);
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'next-probes'))).toMatchObject({ value: { from: 'nothing' } });
  await ranOther(own, worktree, first, 'next-probes');
  await appendFile(join(worktree, 'src/total.ts'), '// a line the mainline never ran\n');

  const answer = await asked(worktree);
  answered(answer, ['test/total.test.ts'], { mainline: first });
  // The mainline's snapshot maps the edited text onto the one it ran; the own record holds no text of the file to map it by.
  expect(answer).toMatchObject({ frame: 'mapped' });
});

it('a file the first run\'s test only declares it reads, which no run here loaded as a module, is the own record\'s to answer', async () => {
  const { origin, first } = await gitPublished(home);
  const { worktree, own } = await worktreeOf(origin);
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'next-probes'))).toMatchObject({ value: { from: 'nothing' } });
  await ranOther(own, worktree, first, 'next-probes', undefined, ['src/total.ts']);

  const answer = await asked(worktree);
  expect(answer).toMatchObject({ preconditionOf: [ALONE.file], source: { from: 'checkout' } });
});

it('a test file the first run ran only in part, its case that enters the file left out, is still the mainline\'s to answer for', async () => {
  const { origin, first } = await gitPublished(home);
  const { worktree, own } = await worktreeOf(origin);
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'next-probes'))).toMatchObject({ value: { from: 'nothing' } });
  // `-t rounds`: the mainline's `discounts`, the case that enters `src/total.ts`, did not run here.
  await ranOther(own, worktree, first, 'next-probes', undefined, [], ROUNDS);

  answered(await asked(worktree), ['test/total.test.ts'], { mainline: first });
});

it('a file neither the first run nor the mainline ever loaded is refused by the own record', async () => {
  const { origin, first } = await gitPublished(home);
  const { worktree, own } = await worktreeOf(origin);
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'next-probes'))).toMatchObject({ value: { from: 'nothing' } });
  await writeFile(join(worktree, 'src/idle.ts'), 'export const idle = 1;\n');
  await git(worktree, 'add', 'src/idle.ts');
  await git(worktree, 'commit', '--quiet', '-m', 'a file no test loads');
  await ranOther(own, worktree, (await git(worktree, 'rev-parse', 'HEAD')).trim(), 'next-probes');

  const answer = await asked(worktree, 'src/idle.ts');
  expect(answer).toMatchObject({ refused: expect.stringMatching(/`src\/idle\.ts` is not in the index at/) });
  expect(answer).toMatchObject({ refused: expect.stringContaining(own) });
});
