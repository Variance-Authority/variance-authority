import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { landRun } from '@variance-authority/sense/commit-runs';
import { readOwnLayer } from '@variance-authority/sense/record-location';
import { readTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { recordedEyesAt, withCaseSections } from '@variance-authority/sense/cases';
import { checkoutRead } from './checkout-read.js';
import { DISCOUNTS, ROUNDS } from './mainline-fixture.js';
import { git, laidWorktree, LOCAL, publishedNext, ranAlone, refetch } from './milestone-pin.fixture.js';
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

const journal = (by: string) => ({ complete: true, attention: [], by });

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
