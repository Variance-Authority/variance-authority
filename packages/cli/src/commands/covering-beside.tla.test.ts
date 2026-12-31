import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { withCaseSections } from '@variance-authority/sense/cases';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { landRun } from '@variance-authority/sense/landing';
import { seedTestCoverage } from '@variance-authority/sense/mainline';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { withIndexLock } from '@variance-authority/sense/record-upkeep';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { replays } from '../../../../tools/tla-replay.js';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { covering } from './covering.js';
import { BEFORE, collectedBoth, GIT_SHARE, originAndCi, probedModule, PROBED, PUSH, ranWhole, totalCoverage, totalModule } from './mainline-fixture.js';
import { git, LOCAL } from './milestone-pin.fixture.js';
import { suiteBase } from './suite-base.js';
import { publishSuite } from './suite-share.js';
import cases from './__fixtures__/beside-read.cases.json' with { type: 'json' };

/** @spec TLA+ ../../../../tools/tla-test-plans/evidence/BesideRead.tla */

vi.mock('ci-info', () => ({ isCI: false }));

type Test = 'ran' | 'partly' | 'unrun' | 'deleted';
type Reach = 'enters' | 'loads' | 'none';
type Question = (typeof cases)[number]['question'];

/** The model's four tests: one the run here ran whole, one it ran only in part, one it left out, one the checkout deleted since the mainline ran it. */
const FILES: Readonly<Record<Test, string>> = { ran: 'test/ran.test.ts', partly: 'test/partly.test.ts', unrun: 'test/unrun.test.ts', deleted: 'test/deleted.test.ts' };
const TESTS = Object.keys(FILES) as Test[];

let home: string;
beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'variance-beside-read-')));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

/** CI's record of the four tests at the first commit, each reaching `src/total.ts` as `mainline` says, published to the mainline. */
async function mainlinePublished(mainline: Question['mainline']): Promise<{ origin: string; first: string }> {
  const { origin, ci } = await originAndCi(home);
  await mkdir(join(ci, 'src'));
  await mkdir(join(ci, 'test'));
  await writeFile(join(ci, 'src/total.ts'), BEFORE);
  await writeFile(join(ci, 'src/probed.ts'), PROBED);
  for (const test of TESTS) await writeFile(join(ci, FILES[test]), `it('${test}', () => {});\n`);
  await writeFile(join(ci, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'share' } }, share: GIT_SHARE }));
  await git(ci, 'add', '-A');
  await git(ci, 'commit', '--quiet', '-m', 'first');
  const first = await git(ci, 'rev-parse', 'HEAD');
  await git(ci, 'remote', 'add', 'origin', origin);
  await git(ci, 'push', '--quiet', 'origin', 'main');

  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'ci-cache'));
  const record = testCoverageFile(ci, { suite: 'unit' });
  await mkdir(dirname(record), { recursive: true });
  const reaching = TESTS.filter((test) => mainline[test] !== 'none');
  const loading = TESTS.filter((test) => mainline[test] === 'loads').map((test) => FILES[test]);
  const covering = reaching.map((test) => FILES[test]);
  const applyDiscount = {
    ordinal: 1, owner: 0, kind: 'function' as const, digest: digestString('applyDiscount'), name: 'applyDiscount', path: 'applyDiscount',
    startLine: 1, endLine: 3, source: true, testFiles: covering, ...(loading.length === 0 ? {} : { loadedBy: loading }),
  };
  await writeTestCoverage(record, totalCoverage(first, TESTS.map((test) => FILES[test]), [totalModule(covering), applyDiscount]));
  const crossings = reaching.map((test) => ({ test: TESTS.indexOf(test), distance: 0, ...(mainline[test] === 'loads' ? { loaded: true as const } : {}) }));
  const index = encodeAsSetExecutionIndex({
    tests: TESTS.map((test) => ({ id: `${FILES[test]} > ${test}`, file: FILES[test], name: test, stopped: false })),
    modules: [{ file: 'src/total.ts', blocks: [{ kind: 'function', name: 'applyDiscount', path: 'applyDiscount', startLine: 1, endLine: 3, source: true, crossings }] }],
  });
  await writeFile(record, withCaseSections(await readFile(record), { index }));
  await ranWhole(record, first, TESTS.map((test) => FILES[test]));
  const done = await publishSuite(ci, 'unit', { env: PUSH }, { collected: await collectedBoth(home, TESTS.map((test) => FILES[test])) });
  expect(done).toHaveProperty('published');
  return { origin, first };
}

/**
 * A worktree that deleted the `deleted` test and then ran, laid on nothing, the
 * tests `first` says — `ran` and `partly` in part, `unrun` too whole — each
 * entering `src/probed.ts` only, the record saying it holds part of the suite
 * where `said` says so.
 */
async function ranHere(origin: string, first: string, question: Question): Promise<string> {
  const primary = join(home, 'clone');
  await git(home, 'clone', '--quiet', origin, primary);
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'laptop-cache'));
  const worktree = join(home, 'feature');
  await git(primary, 'worktree', 'add', '--quiet', '--detach', worktree);
  await git(worktree, 'config', 'user.email', 'fixture@example.test');
  await git(worktree, 'config', 'user.name', 'Fixture');
  await git(worktree, 'rm', '--quiet', FILES.deleted);
  await git(worktree, 'commit', '--quiet', '-m', 'drop a test');
  const head = (await git(worktree, 'rev-parse', 'HEAD')).trim();
  expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  const own = testCoverageFile(worktree, { suite: 'unit' });
  expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, 'next-probes'))).toMatchObject({ value: { from: 'nothing' } });
  const ran = (question.first === 'part' ? ['ran', 'partly'] : ['ran', 'partly', 'unrun']) as Test[];
  const files = ran.map((test) => FILES[test]);
  const block = { kind: 'module' as const, name: '', path: '', startLine: 1, endLine: 1, source: true, crossings: ran.map((_, test) => ({ test, distance: 0 })) };
  await landRun(own, {
    version: 3,
    instrumentation: 'next-probes',
    commit: head,
    tests: files.map((file) => ({ file, complete: file !== FILES.partly, preconditions: [] })),
    modules: [probedModule(files)],
    ...(question.said === 'part' ? { part: true } : {}),
  }, worktree, {
    fresh: encodeAsSetExecutionIndex({
      tests: ran.map((test) => ({ id: `${FILES[test]} > ${test}`, file: FILES[test], name: test, stopped: false })),
      modules: [{ file: 'src/probed.ts', blocks: [block] }],
    }),
    run: { tests: files.map((file) => ({ file, complete: file !== FILES.partly })), commit: head },
  });
  return worktree;
}

/** What `covering --file src/total.ts --suite unit` answers of each test, or that it refused. */
async function answered(worktree: string): Promise<{ refused: boolean; tests: Record<Test, Reach> }> {
  const argv = ['--file', 'src/total.ts', '--root', worktree, '--suite', 'unit'];
  const answer = await covering(parseCoveringArgs(readFlags(argv, 'covering', flagsFor('covering'), synopsisFor('covering'))))
    .catch((error: unknown) => {
      // Only the own record's answer that no test it ran loaded the file is a refusal; any other throw fails the case.
      if (String(error).includes('`src/total.ts` is not in the index at') && String(error).includes('suites/unit/coverage.bin')) return { refused: String(error) };
      throw error;
    });
  const tests = { ran: 'none', partly: 'none', unrun: 'none', deleted: 'none' } as Record<Test, Reach>;
  if ('refused' in answer) return { refused: true, tests };
  // A test that ran the file is named in the range it ran, marked when it ran it only while the module loaded.
  for (const range of answer.ranges ?? []) {
    for (const { file, loaded } of range.tests) {
      const test = TESTS.find((one) => FILES[one] === file);
      if (test !== undefined && tests[test] !== 'enters') tests[test] = loaded === true ? 'loads' : 'enters';
    }
  }
  for (const { file } of answer.files ?? []) {
    const test = TESTS.find((one) => FILES[one] === file);
    if (test !== undefined) tests[test] = 'enters';
  }
  return { refused: false, tests };
}

replays('answers $scenario', cases, async (question) => {
  const { origin, first } = await mainlinePublished(question.mainline);
  return answered(await ranHere(origin, first, question));
});
