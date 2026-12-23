import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { recordedEyesAt, withCaseSections } from '@variance-authority/sense/cases';
import { commitRunsFile, readCommitRuns } from '@variance-authority/sense/commit-runs';
import { readTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { landRun, writeCommitRuns } from '@variance-authority/sense/landing';
import { markCarriedOwnStates, readOwnLayer } from '@variance-authority/sense/record-location';
import { testPlaces } from '@variance-authority/sense/suites';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { checkoutRead } from './checkout-read.js';
import { covering } from './covering.js';
import { DISCOUNTS, ROUNDS } from './mainline-fixture.js';
import { git, laidWorktree, LOCAL, publishedNext, publishedPartialNext, ranAlone, refetch } from './milestone-pin.fixture.js';
import { checkedOut, dated, FILE, journal, movedTo, PART, publishedSource, ranHere, sections, seenBy, SOURCE, WHOLE, wholeBy } from './record-move.fixture.js';
import { suiteBase } from './suite-base.js';

// `ci-info` decides CI once, when it loads, so the module is cut: these questions are asked outside CI.
vi.mock('ci-info', () => ({ isCI: false }));

/**
 * The cases a run landed without measuring coverage are this checkout's, and
 * a repin onto a newer milestone keeps or drops them by the rule it keeps
 * rows by, under whichever row of their file stands.
 */

let home: string;

beforeEach(async () => {
  // Real, because git records a worktree's primary checkout by its real path.
  home = await realpath(await mkdtemp(join(tmpdir(), 'variance-milestone-pin-cases-')));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

/** A run at `commit` that finished `test/total.test.ts`, ran `ROUNDS` and measured nothing. */
async function casesAlone(own: string, worktree: string, commit: string, by: string): Promise<void> {
  const run = { tests: [{ file: 'test/total.test.ts', complete: true }], commit };
  await landRun(own, { version: 3, instrumentation: 'fixture', commit, tests: [{ ...run.tests[0]!, preconditions: [] }], modules: [] }, worktree, undefined, {
    fresh: encodeAsSetExecutionIndex({ tests: [ROUNDS], modules: [] }),
    run,
    eyes: { watched: [ROUNDS.id], journals: [{ case: ROUNDS.id, attempt: 1, journal: journal(by) }] },
  });
}

/** A run at `commit` that measured `file` and ran `test`, so the record holds an index later cases are laid over. */
async function measured(own: string, worktree: string, commit: string, file: string, test: { readonly id: string; readonly file: string; readonly name: string }): Promise<void> {
  await landRun(own, ranAlone(commit, file), worktree, undefined, {
    fresh: encodeAsSetExecutionIndex({ tests: [test], modules: [] }),
    run: { tests: [{ file, complete: true }], commit },
    eyes: { watched: [test.id], journals: [{ case: test.id, attempt: 1, journal: journal('measured') }] },
  });
}

function crossers(record: TestCoverage): readonly string[] {
  return record.modules.find((module) => module.file === 'src/total.ts')?.blocks.flatMap((block) => block.testFiles) ?? [];
}

describe('the cases a checkout landed without coverage', () => {
  it('keeps the cases a run that measured nothing landed over a newer snapshot, under the snapshot\'s row of their file', async () => {
    const OTHER = { id: 'test/other.test.ts > other', file: 'test/other.test.ts', name: 'other' };
    const { ci, worktree, own } = await laidWorktree(home);
    const next = await publishedNext(home, ci, async (record) => {
      await writeFile(record, withCaseSections(await readFile(record), {
        index: encodeAsSetExecutionIndex({ tests: [DISCOUNTS, OTHER], modules: [] }),
        eyes: Buffer.from(`${JSON.stringify({
          version: 1,
          watched: [DISCOUNTS.id, OTHER.id],
          journals: [
            { case: DISCOUNTS.id, attempt: 1, journal: journal('milestone') },
            { case: OTHER.id, attempt: 1, journal: journal('milestone') },
          ],
        })}\n`),
      }));
    });
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await casesAlone(own, worktree, next, 'here');
    // Its cases are this checkout's, at the commit they ran at; the row of their file was never measured here.
    expect(await readOwnLayer(own)).toMatchObject({ ran: [], cased: [{ commit: next, files: ['test/total.test.ts'] }] });
    await refetch(home, worktree, next);

    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({
      repin: { repinned: true, kept: [], cased: ['test/total.test.ts'], dropped: [] },
      layer: { ran: [], cased: [{ commit: next, files: ['test/total.test.ts'] }] },
    });

    // The snapshot's row of `total.test.ts` answers for its coverage, and the case this checkout ran for its cases.
    expect(crossers(await readTestCoverage(own))).toEqual(['test/other.test.ts', 'test/total.test.ts']);
    expect(recordedEyesAt(own)).toEqual({
      watched: [OTHER.id, ROUNDS.id],
      journals: [
        { case: OTHER.id, attempt: 1, journal: journal('milestone') },
        { case: ROUNDS.id, attempt: 1, journal: journal('here') },
      ],
    });
  });

  it('drops the row a run measured under an older milestone, and keeps the cases a later run landed without measuring it', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    await measured(own, worktree, first, 'test/total.test.ts', ROUNDS);
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await casesAlone(own, worktree, next, 'here');
    expect(await readOwnLayer(own)).toMatchObject({
      ran: [{ commit: first, files: ['test/total.test.ts'] }],
      cased: [{ commit: next, files: ['test/total.test.ts'] }],
    });
    await refetch(home, worktree, next);

    // The row ran over older code than the snapshot and is replaced; the cases ran over the snapshot's own commit.
    const base = await suiteBase(worktree, { env: LOCAL });
    expect(base).toMatchObject({
      repin: { repinned: true, kept: [], cased: ['test/total.test.ts'], dropped: ['test/total.test.ts'], droppedBecause: { 'newer-record': 1 } },
      layer: { ran: [], cased: [{ commit: next, files: ['test/total.test.ts'] }] },
    });
    expect(await checkoutRead('unit', worktree, base as Parameters<typeof checkoutRead>[2])).toMatch(
      /, and 1 test file\(s\) that ran over older code than it are read from it now; the cases of 1 test file\(s\) ran here without coverage, under the mainline's rows$/,
    );
    expect(crossers(await readTestCoverage(own))).toEqual(['test/other.test.ts', 'test/total.test.ts']);
    expect(recordedEyesAt(own)?.journals).toContainEqual({ case: ROUNDS.id, attempt: 1, journal: journal('here') });
  });

  it('drops cases a run landed without measuring under an older milestone, and counts no row of theirs dropped', async () => {
    const OTHER = { id: 'test/other.test.ts > other', file: 'test/other.test.ts', name: 'other' };
    const { ci, first, worktree, own } = await laidWorktree(home);
    await measured(own, worktree, first, 'test/other.test.ts', OTHER);
    await casesAlone(own, worktree, first, 'cased');
    expect(await readOwnLayer(own)).toMatchObject({ cased: [{ commit: first, files: ['test/total.test.ts'] }] });
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await refetch(home, worktree, next);

    const base = await suiteBase(worktree, { env: LOCAL });
    expect(base).toMatchObject({ repin: { repinned: true, kept: [], cased: [], dropped: ['test/other.test.ts'], droppedBecause: { 'newer-record': 1 } } });
    expect((await readOwnLayer(own))?.cased).toBeUndefined();
    expect(JSON.stringify(recordedEyesAt(own) ?? {})).not.toContain('"cased"');
  });

  it('drops cases a run landed without measuring under an older milestone, though a later partial run keeps the row of their file', async () => {
    const PARTIAL = { id: 'test/total.test.ts > partial', file: 'test/total.test.ts', name: 'partial' };
    const { ci, first, worktree, own } = await laidWorktree(home);
    await measured(own, worktree, first, 'test/total.test.ts', ROUNDS);
    await casesAlone(own, worktree, first, 'cased');
    const next = await publishedNext(home, ci);
    await git(worktree, 'fetch', '--quiet', 'origin');
    await git(worktree, 'checkout', '--quiet', '--detach', next);
    await git(worktree, 'commit', '--quiet', '--allow-empty', '-m', 'after');
    const after = await git(worktree, 'rev-parse', 'HEAD');
    const partial = { tests: [{ file: 'test/total.test.ts', complete: false }], commit: after };
    await landRun(own, { ...ranAlone(after, 'test/total.test.ts'), tests: [{ ...partial.tests[0]!, preconditions: [] }] }, worktree, undefined, {
      fresh: encodeAsSetExecutionIndex({ tests: [PARTIAL], modules: [] }),
      run: partial,
      eyes: { watched: [PARTIAL.id], journals: [{ case: PARTIAL.id, attempt: 1, journal: journal('partial') }] },
    });
    expect(await readOwnLayer(own)).toMatchObject({
      ran: [{ commit: after, files: ['test/total.test.ts'] }],
      cased: [{ commit: first, files: ['test/total.test.ts'] }],
    });
    await refetch(home, worktree, next);

    // The row stands where the partial run measured it, and so do the cases it
    // ran; the cases the older run landed alone do not.
    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, kept: ['test/total.test.ts'], cased: [] } });
    expect((await readOwnLayer(own))?.cased).toBeUndefined();
    expect(JSON.stringify(recordedEyesAt(own) ?? {})).not.toContain('"cased"');
    expect(recordedEyesAt(own)?.journals).toContainEqual({ case: PARTIAL.id, attempt: 1, journal: journal('partial') });
  });
});

/** Which run each case of a test file is read from and dated by, where no history of `record-move.tla.test.ts` goes. */
describe('the cases of a test file a checkout ran, after a move to a newer mainline', () => {
  it('reads a case the checkout never ran from the newer mainline, though the older one read it from a run off its line and a rebase carried the file', async () => {
    const { ci, worktree, own } = await laidWorktree(home);
    // The pull request's run, whose commit main never held: the mainline's record still stands the file there.
    await git(ci, 'checkout', '--quiet', '-b', 'merged-by-squash');
    await git(ci, 'commit', '--quiet', '--allow-empty', '-m', 'off the line');
    const off = await git(ci, 'rev-parse', 'HEAD');
    await git(ci, 'push', '--quiet', 'origin', 'merged-by-squash');
    await git(ci, 'checkout', '--quiet', 'main');
    await writeFile(join(ci, 'src/total.ts'), SOURCE);
    await git(ci, 'add', 'src/total.ts');
    const second = await publishedPartialNext(home, ci, off, FILE, wholeBy('off the line'));
    await movedTo(home, worktree, second);
    expect(await dated(own)).toEqual({ discounts: [off], refunds: [off] });
    const here = await ranHere(own, worktree, second, PART, 'here');
    await markCarriedOwnStates(own, new Set([here, off]));

    const third = await publishedNext(home, ci, wholeBy('M3'));
    await movedTo(home, worktree, third);

    expect(seenBy(own)).toEqual({ discounts: 'here', refunds: 'M3' });
    expect(await dated(own)).toEqual({ discounts: [here], refunds: [third] });
  });

  it('keeps a whole run a partial one followed before a rebase carried both, through two newer mainlines', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    const second = await publishedSource(home, ci);
    const whole = await ranHere(own, worktree, first, { ...PART, finished: true }, 'whole');
    const part = await ranHere(own, worktree, first, PART, 'part');
    await markCarriedOwnStates(own, new Set([whole, part]));
    await movedTo(home, worktree, second);
    await movedTo(home, worktree, await publishedNext(home, ci, wholeBy('M3')));

    // The whole run found `refunds` gone from the file, so the mainline's does not come back.
    expect(seenBy(own)).toEqual({ discounts: 'part' });
    expect(await dated(own)).toEqual({ discounts: [part] });
  });

  it('keeps the stand of a whole run a rebase carried, though the cases a later run landed alone are the mainline\'s again', async () => {
    const { ci, first, worktree, own } = await laidWorktree(home);
    const second = await publishedSource(home, ci);
    const whole = await ranHere(own, worktree, first, { ran: WHOLE, finished: true, named: true }, 'whole');
    await markCarriedOwnStates(own, new Set([whole]));
    await checkedOut(worktree, first);
    await git(worktree, 'commit', '--quiet', '--allow-empty', '-m', 'alone');
    const alone = await git(worktree, 'rev-parse', 'HEAD');
    const run = { tests: [{ file: FILE, complete: true }], commit: alone };
    const { index, eyes } = sections(PART.ran, 'alone');
    await landRun(own, { version: 3, instrumentation: 'fixture', commit: alone, tests: [{ ...run.tests[0]!, preconditions: [] }], modules: [] }, worktree, undefined, { fresh: index, run, eyes });
    expect(await readOwnLayer(own)).toMatchObject({ ran: [{ commit: whole, files: [FILE] }], cased: [{ commit: alone, files: [FILE] }] });
    await movedTo(home, worktree, second);

    const runs = await readCommitRuns(own);
    expect((await readOwnLayer(own))?.ran).toMatchObject([{ commit: whole, files: [FILE] }]);
    expect(testPlaces({ commit: runs?.commit, runs, tests: [FILE] }).places.get(FILE)?.commit).toBe(whole);
    expect(Object.values(seenBy(own))).not.toContain('alone');
  });

  it('reads a case from the newer mainline where a later run may have run it too and does not say', async () => {
    const { ci, worktree, own } = await laidWorktree(home);
    const next = await publishedSource(home, ci);
    await ranHere(own, worktree, next, PART, 'named');
    const silent = await ranHere(own, worktree, next, PART, 'silent');
    const runs = (await readCommitRuns(own))!;
    await writeCommitRuns(commitRunsFile(own), { ...runs, landings: runs.landings.map(({ cases: _, ...landing }) => landing) });
    await refetch(home, worktree, next);
    expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true, to: next } });
    expect(await git(worktree, 'rev-parse', 'HEAD')).toBe(silent);

    expect(seenBy(own)).toEqual({ discounts: 'M2', refunds: 'M2' });
    expect(await dated(own)).toEqual({ discounts: [next], refunds: [next] });
  });

  it.each(['before', 'after'])('names the case a partial run left out on its line, and the mainline commit it ran at, the newer mainline read %s the run', async (read) => {
    const { ci, worktree, own } = await laidWorktree(home);
    const next = await publishedSource(home, ci);
    const newer = async () => {
      await refetch(home, worktree, next);
      expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true } });
    };
    await checkedOut(worktree, next);
    if (read === 'before') await newer();
    await ranHere(own, worktree, next, { ran: { discounts: ['applyDiscount'] }, finished: false, named: true }, 'here');
    if (read === 'after') await newer();

    const argv = ['--file', 'src/total.ts', '--line', '8', '--root', worktree, '--execution', own];
    const { tests, ran } = await covering(parseCoveringArgs(readFlags(argv, 'covering', flagsFor('covering'), synopsisFor('covering'))));
    expect(tests.map(({ name }) => name)).toEqual(['refunds']);
    expect(ran?.stands).toMatchObject([{ commit: next, tests: [FILE] }]);
  });
});
