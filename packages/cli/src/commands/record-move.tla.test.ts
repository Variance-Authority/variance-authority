import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { markCarriedOwnStates } from '@variance-authority/sense/record-location';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import moves from './__fixtures__/record-move.cases.json' with { type: 'json' };
import { laidWorktree, LOCAL, publishedWhole, pushedNext, refetch } from './milestone-pin.fixture.js';
import { checkedOut, dated, held, publishedSource, ranHere, wholeBy, type Run } from './record-move.fixture.js';
import { suiteBase } from './suite-base.js';

/**
 * Which run each case of a test file is read from and dated by, after each
 * history of runs, rebases and moves to a newer mainline record the model plans.
 *
 * @spec TLA+ ../../../../tools/tla-test-plans/evidence/RecordMove.tla
 */

// `ci-info` decides CI once, when it loads, so the module is cut: these questions are asked outside CI.
vi.mock('ci-info', () => ({ isCI: false }));

let home: string;

beforeEach(async () => {
  // Real, because git records a worktree's primary checkout by its real path.
  home = await realpath(await mkdtemp(join(tmpdir(), 'variance-record-move-')));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

replays('after $history: each case is read from the last run that ran it, and dated by it', moves, async (question) => {
  const steps = question.steps as readonly (Run | { readonly did: 'move' | 'carry' })[];
  const { ci, first, worktree, own } = await laidWorktree(home);
  const second = await publishedSource(home, ci);
  const mainline = [first, second, ...(steps.some((step) => 'over' in step && step.over === 3) || steps.filter(({ did }) => did === 'move').length === 2 ? [await pushedNext(ci)] : [])];
  const ranAt: string[] = [];
  let pinned = 0;
  for (const step of steps) {
    if ('over' in step) {
      ranAt.push(await ranHere(own, worktree, mainline[step.over - 1]!, step, `run ${ranAt.length + 1}`));
    } else if (step.did === 'carry') {
      await markCarriedOwnStates(own, new Set(ranAt));
    } else {
      const to = mainline[++pinned]!;
      if (pinned === 2) await publishedWhole(home, ci, to, wholeBy('M3'));
      // The newer record is the one read once the checkout stands over its commit, where its runs left it.
      if (ranAt.length === 0) await checkedOut(worktree, to);
      await refetch(home, worktree, to);
      expect(await suiteBase(worktree, { env: LOCAL })).toMatchObject({ repin: { repinned: true } });
    }
  }

  const called = new Map([...mainline.map((commit, at) => [commit, `M${at + 1}`] as const), ...ranAt.map((commit, at) => [commit, `run ${at + 1}`] as const)]);
  const dates = await dated(own);
  const rows = Object.entries(held(own)).map(([name, { by, regions }]) =>
    [name, { by, dated: dates[name]!.map((commit) => called.get(commit!) ?? 'no run').join(' or '), regions: distinct(regions) }] as const);
  // A case the record does not hold is gone from the file.
  return { readFrom: { discounts: 'gone', refunds: 'gone', ...Object.fromEntries(rows) } };
});
