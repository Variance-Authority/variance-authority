import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { applyPrune } from '@variance-authority/sense/record-upkeep';
import { pinnedMainlines, writeFetchedMainline } from '@variance-authority/sense/mainline';
import '../bin.fixture.js';
import { main } from '../bin.js';
import {
  CACHE_PRUNE_REASONS,
  COMMITS_BEHIND,
  planCachePrune,
  pruneCacheWhenDue,
  prunedExit,
  prunedLines,
  pruneNow,
  type CacheOwners,
} from './prune-cache.js';
import { cacheFinding, formatCache } from './doctor-cache.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';

const DAY = 24 * 60 * 60 * 1000;
/** Past the largest pid Linux or macOS hands out, so no process has it. */
const NO_PROCESS = 2 ** 22 + 1;
/** The cache a run of this tool uses, named for the run rather than by the repository. */
const CACHE_VARIABLE = 'VARIANCE_AUTHORITY_CACHE';
const cacheBefore = process.env[CACHE_VARIABLE];

afterEach(() => {
  if (cacheBefore === undefined) delete process.env[CACHE_VARIABLE];
  else process.env[CACHE_VARIABLE] = cacheBefore;
});
const NOW = Date.UTC(2026, 8, 27);

async function put(path: string, age: number): Promise<string> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, 'x');
  const when = (NOW - age) / 1000;
  await utimes(path, when, when);
  return path;
}

function commit(n: number): string {
  return n.toString(16).padStart(40, '0');
}

/** Git as a table: how far `HEAD` is past each commit. */
function owners(past: Record<string, number | false | undefined>): CacheOwners {
  return { now: NOW, past: async (sha) => past[sha] };
}

describe('planCachePrune', () => {
  test('a suite index more than 200 commits behind HEAD is removed, and one 199 behind stays', async () => {
    const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-cache-'));
    const far = await put(join(cacheRoot, 'suite', 'web', `${commit(1)}.bin`), 3 * DAY);
    await put(join(cacheRoot, 'suite', 'web', `${commit(2)}.bin`), 2 * DAY);
    await put(join(cacheRoot, 'suite', 'web', `${commit(3)}.bin`), 0);

    const plan = await planCachePrune(
      { cacheRoot },
      owners({ [commit(1)]: COMMITS_BEHIND + 1, [commit(2)]: COMMITS_BEHIND - 1, [commit(3)]: 0 }),
    );

    expect(plan.remove.map((entry) => [entry.path, entry.reason])).toEqual([[far, 'behind']]);
  });

  test('a commit HEAD does not contain is kept at 13 days and removed at 15', async () => {
    const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-cache-'));
    const read = join(cacheRoot, 'share', 'read', 'unit');
    const old = await put(join(read, commit(1), 'coverage.bin'), 15 * DAY).then(dirname);
    await utimes(old, (NOW - 15 * DAY) / 1000, (NOW - 15 * DAY) / 1000);
    const young = await put(join(read, commit(2), 'coverage.bin'), 13 * DAY).then(dirname);
    await utimes(young, (NOW - 13 * DAY) / 1000, (NOW - 13 * DAY) / 1000);
    await put(join(read, commit(3), 'coverage.bin'), 0);

    const plan = await planCachePrune({ cacheRoot }, owners({ [commit(1)]: false, [commit(2)]: false, [commit(3)]: 0 }));

    expect(plan.remove.map((entry) => [entry.path, entry.reason])).toEqual([[old, 'off-line']]);
  });

  test('the mainline record a suite\'s fetched.json names stays, however far out of reach its commit is', async () => {
    const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-cache-'));
    const read = join(cacheRoot, 'share', 'read', 'unit');
    const named = await put(join(read, commit(1), 'coverage.bin'), 15 * DAY).then(dirname);
    await utimes(named, (NOW - 15 * DAY) / 1000, (NOW - 15 * DAY) / 1000);
    const other = await put(join(read, commit(2), 'coverage.bin'), 15 * DAY).then(dirname);
    await utimes(other, (NOW - 15 * DAY) / 1000, (NOW - 15 * DAY) / 1000);
    await put(join(read, commit(3), 'coverage.bin'), 0);
    await writeFetchedMainline(cacheRoot, 'unit', { mainline: 'main', commit: commit(1), fetched: new Date(NOW).toISOString() });

    const plan = await planCachePrune({ cacheRoot }, owners({ [commit(1)]: false, [commit(2)]: false, [commit(3)]: 0 }));

    expect(plan.remove.map((entry) => [entry.path, entry.reason])).toEqual([[other, 'off-line']]);
  });

  test('in the shared cache, a mainline record another checkout stands on stays, and only the reads are judged', async () => {
    const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-cache-'));
    const read = join(cacheRoot, 'share', 'read', 'unit');
    const pinned = await put(join(read, commit(1), 'coverage.bin'), 15 * DAY).then(dirname);
    await utimes(pinned, (NOW - 15 * DAY) / 1000, (NOW - 15 * DAY) / 1000);
    const other = await put(join(read, commit(2), 'coverage.bin'), 15 * DAY).then(dirname);
    await utimes(other, (NOW - 15 * DAY) / 1000, (NOW - 15 * DAY) / 1000);
    await put(join(read, commit(3), 'coverage.bin'), 0);

    const plan = await planCachePrune({ cacheRoot }, { ...owners({ [commit(1)]: false, [commit(2)]: false, [commit(3)]: 0 }), pinned: async () => [commit(1)] }, { reads: true });

    expect(plan.remove.map((entry) => [entry.path, entry.reason])).toEqual([[other, 'off-line']]);
  });

  test('in the shared cache, no mainline record is judged when git cannot list the checkouts that stand on them', async () => {
    const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-cache-'));
    const read = join(cacheRoot, 'share', 'read', 'unit');
    const old = await put(join(read, commit(2), 'coverage.bin'), 15 * DAY).then(dirname);
    await utimes(old, (NOW - 15 * DAY) / 1000, (NOW - 15 * DAY) / 1000);

    // No repository here, so no worktree list.
    expect(await pinnedMainlines(cacheRoot)).toBeUndefined();
    const plan = await planCachePrune({ cacheRoot }, { ...owners({ [commit(2)]: false }), pinned: () => pinnedMainlines(cacheRoot) }, { reads: true });

    expect(plan.remove).toEqual([]);
  });

  test('a commit git cannot answer for is kept, and said, until it is 30 days old', async () => {
    const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-cache-'));
    const young = await put(join(cacheRoot, 'suite', 'other', `${commit(1)}.bin`), 29 * DAY);
    const old = await put(join(cacheRoot, 'suite', 'other', `${commit(2)}.bin`), 31 * DAY);
    await put(join(cacheRoot, 'suite', 'other', `${commit(3)}.bin`), 0);

    const plan = await planCachePrune({ cacheRoot }, owners({}));

    expect(plan.remove.map((entry) => [entry.path, entry.reason])).toEqual([[old, 'unheld']]);
    expect(plan.kept.map((entry) => entry.path)).toEqual([young]);
  });

  test('the newest entry of a project stays, however far behind it is', async () => {
    const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-cache-'));
    await put(join(cacheRoot, 'suite', 'web', `${commit(1)}.bin`), 90 * DAY);

    const plan = await planCachePrune({ cacheRoot }, owners({ [commit(1)]: 5000 }));

    expect(plan.remove).toEqual([]);
  });

  test('a shared report is aged out at 14 days, and scans/ is removed whole', async () => {
    const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-cache-'));
    const old = await put(join(cacheRoot, 'report', 'aaaa.images.json'), 15 * DAY);
    await put(join(cacheRoot, 'report', 'bbbb.images.json'), 13 * DAY);
    await put(join(cacheRoot, 'scans', 'x', 'scan.bin'), 0);

    const plan = await planCachePrune({ cacheRoot }, owners({}), { measure: true });

    expect(plan.remove.map((entry) => [entry.path, entry.reason])).toEqual([
      [old, 'old-report'],
      [join(cacheRoot, 'scans'), 'unwritten'],
    ]);
    expect(plan.held).toBe(3);
  });
  test('the file texts an earlier version kept are removed from every layer, and the records stay', async () => {
    const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-cache-'));
    const top = join(cacheRoot, 'test-selection', 'repository');
    const work = join(top, '.work', 'worktree');
    for (const layer of [top, work]) {
      await put(join(layer, 'coverage.bin'), 0);
      await put(join(layer, '.texts', 'aaaa'), 0);
    }

    const plan = await planCachePrune({ cacheRoot }, owners({}));

    expect(plan.remove.map((entry) => [entry.path, entry.reason])).toEqual([
      [join(top, '.texts'), 'unwritten'],
      [join(work, '.texts'), 'unwritten'],
    ]);
  });
  test('a History summary not opened for 14 days is swept, and one opened since is kept', async () => {
    const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-cache-'));
    const old = await put(join(cacheRoot, 'history', 'aaaa.json'), 15 * DAY);
    await put(join(cacheRoot, 'history', 'bbbb.json'), 13 * DAY);

    const plan = await planCachePrune({ cacheRoot }, owners({}), { measure: true });

    expect(plan.remove.map((entry) => [entry.path, entry.reason])).toEqual([[old, 'old-summary']]);
    expect(plan.held).toBe(2);
  });
});

test('pruneCacheWhenDue prunes once a day and says what it took', async () => {
  const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-cache-'));
  await put(join(cacheRoot, 'scans', 'scan.bin'), 0);

  const first = await pruneCacheWhenDue({ cacheRoot }, owners({}));
  expect(existsSync(join(cacheRoot, 'scans'))).toBe(false);
  expect(prunedLines({ selection: undefined, commits: first })).toMatch(
    /^cache: freed 0\.0 MiB in .*: 1 directory nothing writes any more\n$/u,
  );

  await put(join(cacheRoot, 'scans', 'scan.bin'), 0);
  expect(await pruneCacheWhenDue({ cacheRoot }, owners({}))).toBeUndefined();
  expect(existsSync(join(cacheRoot, 'scans'))).toBe(true);
});

test('a prune that could not remove an entry names it and the error, and exits as the operator\'s to fix', async () => {
  const cacheRoot = join(await mkdtemp(resolve(tmpdir(), 'va-prune-cache-')), 'cache');
  const scans = join(cacheRoot, 'scans');
  await put(join(scans, 'scan.bin'), 0);
  const plan = await planCachePrune({ cacheRoot }, owners({}));
  // Between the plan and its removal the cache became a file: no path through
  // it resolves, for any user on any platform.
  await rm(cacheRoot, { recursive: true });
  await writeFile(cacheRoot, 'x');

  const pruned = { selection: undefined, commits: await applyPrune(plan) };

  expect(prunedLines(pruned)).toBe(
    `cache: could not remove ${scans}, a directory nothing writes any more: ${pruned.commits.unremoved[0]?.error}\n`,
  );
  expect(pruned.commits.unremoved[0]?.error).toMatch(/^ENOTDIR\b/u);
  expect(prunedExit(pruned)).toBe(EXIT_OPERATOR);

  await rm(cacheRoot);
  await put(join(scans, 'scan.bin'), 0);
  const again = await pruneNow({ cacheRoot });
  expect(existsSync(scans)).toBe(false);
  expect(prunedExit(again)).toBe(EXIT_CLEAN);
});

test('doctor reports what the next prune removes, by rule, and what it keeps and why', () => {
  const lines = formatCache(
    cacheFinding({
      root: '/cache',
      held: 20 * 1024 * 1024,
      remove: [
        { path: '/cache/scans', bytes: 8 * 1024 * 1024, words: CACHE_PRUNE_REASONS.unwritten },
        { path: '/cache/suite/web/1.bin', bytes: 1024 * 1024, words: CACHE_PRUNE_REASONS.behind },
        { path: '/cache/suite/web/2.bin', bytes: 1024 * 1024, words: CACHE_PRUNE_REASONS.behind },
      ],
      kept: [{ path: '/cache/suite/other/3.bin', reason: 'a commit this clone does not hold; kept until 30 days old' }],
    }),
  );

  expect(lines).toEqual([
    'cache: 20.0 MiB besides renders',
    '  /cache',
    '  `variance run` prunes it once a day; `variance prune` prunes it now',
    '  the next prune removes 10.0 MiB:',
    '    1 directory nothing writes any more, 8.0 MiB',
    `    2 commits more than ${COMMITS_BEHIND} behind HEAD, 2.0 MiB`,
    '  kept, because the rule for them could not be checked:',
    '    1: a commit this clone does not hold; kept until 30 days old',
  ]);
});

test('`variance prune` removes what other runs left now, though the cache was pruned a minute ago, and says what it freed', async () => {
  const cacheRoot = await mkdtemp(resolve(tmpdir(), 'va-prune-command-'));
  process.env[CACHE_VARIABLE] = cacheRoot;
  // A layer of a checkout that is still there, holding the scratch of a run
  // whose process has exited, in a cache whose daily prune is not due.
  const layer = join(cacheRoot, 'test-selection', 'elsewhere');
  await mkdir(layer, { recursive: true });
  await writeFile(join(layer, 'checkout.json'), JSON.stringify({ checkout: cacheRoot, primary: cacheRoot }));
  await writeFile(join(cacheRoot, 'test-selection', '.pruned'), '');
  const dead = join(layer, `.run-${NO_PROCESS}-left`);
  await mkdir(dead);
  const hoursAgo = (Date.now() - 2 * 60 * 60 * 1000) / 1000;
  await utimes(dead, hoursAgo, hoursAgo);
  let out = '';

  const code = await main(['prune'], { out: (text) => { out += text; }, err: (text) => { out += text; } });

  expect(code).toBe(0);
  expect(existsSync(dead)).toBe(false);
  expect(out).toBe(`cache: freed 0.0 MiB in ${join(cacheRoot, 'test-selection')}: 1 run whose process is gone\n`);
});
