import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { recordedTimes } from '@variance-authority/sense/recorded';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { cacheRootFor } from '@variance-authority/sense/cache-root';
import { changeHops } from '@variance-authority/sense/selection-run';
import { declaredSuites } from '@variance-authority/sense/suites';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import {
  lastFetchedMainline,
  mainlineReadRoot,
  readableTestCoverage,
  readFetchedMainline,
  seedTestCoverage,
} from '@variance-authority/sense/mainline';
import { recordOfCases } from '@variance-authority/sense/cases';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { withIndexLock } from '@variance-authority/sense/record-upkeep';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OperatorError } from '../exit.js';
import type { Env } from '../share-lines.js';
import { handBase, handedOutputs, moveBase, receiveBase } from './carry-handed.js';
import { mainlineBase, mainlineMissed, type MainlineMissed } from './mainline-base.js';
import { readMissedMainline } from './mainline-missed.js';
import { forgetLineAnswers, git, gitPublished, publishedAt, publishRaw } from './mainline-fixture.js';
import { suiteBase } from './suite-base.js';

/**
 * One job of a run reads the line, and every other job, a re-run of a failed
 * shard among them, stands on that read.
 *
 * The line moves while a run is under way, and a shard re-run a day later reads
 * a line that moved further. `carry hand` writes what one job read to a
 * directory the host moves as an artifact, and `carry receive` lays it in
 * another job's checkout, so every job selects from the same record. Each test
 * has two clones with caches of their own, as two CI jobs have.
 */

const LOCAL: Env = {};
let home: string;
let handed: string;

beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), 'variance-carry-handed-')));
  handed = join(home, 'handed');
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

/** A fresh clone of `origin` at `name`, reading from a cache of its own. */
async function job(origin: string, name: string): Promise<string> {
  const dir = join(home, name);
  await git(home, 'clone', '--quiet', origin, dir);
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, `${name}-cache`));
  return dir;
}

/** What a reader in `dir` answers for `unit`. */
async function read(dir: string) {
  return mainlineBase(dir, declaredSuites(dir)?.find((one) => one.name === 'unit'), { env: LOCAL });
}

/** A commit pushed to `ci`'s `main`, with the record CI made there published. */
async function moved(ci: string): Promise<string> {
  await git(ci, 'commit', '--quiet', '--allow-empty', '-m', 'next');
  await git(ci, 'push', '--quiet', 'origin', 'main');
  const commit = await git(ci, 'rev-parse', 'HEAD');
  await publishedAt(home, ci, commit);
  return commit;
}

/** A record of `dir`'s own, as a run landed there would leave it. */
async function ownRecordIn(dir: string): Promise<void> {
  const fetched = await mainlineBase(dir, declaredSuites(dir)?.find((one) => one.name === 'unit'), { env: LOCAL, fetch: 'always' });
  if (fetched === undefined || 'miss' in fetched) throw new Error('the line gave no record to copy');
  const own = testCoverageFile(dir, { suite: 'unit' });
  await mkdir(dirname(own), { recursive: true });
  await cp(fetched.coverage, own);
}

const refusal = async (doing: Promise<unknown>): Promise<string> => {
  const error = await doing.then(() => undefined, (thrown: unknown) => thrown);
  expect(error).toBeInstanceOf(OperatorError);
  return (error as OperatorError).message;
};

describe('a run stands on the record one job read', () => {
  it('reads the record handed on in another job, with a newer one on the line', async () => {
    const { ci, origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });
    await moved(ci);

    const shard = await job(origin, 'shard');
    await receiveBase(shard, handed);

    expect(await read(shard)).toMatchObject({ commit: first, earlier: { reused: 'handed' } });
  });

  it('stands on the same record in the job that handed it', async () => {
    const { ci, origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });
    await moved(ci);
    await git(plan, 'pull', '--quiet');

    expect(await read(plan)).toMatchObject({ commit: first, earlier: { reused: 'handed' } });
  });

  it('hands each test file\'s distance from the change, which a shard with no index of its own orders by', async () => {
    const { origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await writeFile(join(plan, 'test/total.test.ts'), "it('discounts twice', () => {});\n");
    await updateSourceIndex(plan);
    await handBase(plan, handed, { env: LOCAL });

    const shard = await job(origin, 'shard');
    await receiveBase(shard, handed);
    const base = await read(shard);
    if (base === undefined || 'miss' in base) throw new Error('the shard read no record');
    const times = recordedTimes(base.coverage);
    await writeFile(join(shard, 'src/other.ts'), '');
    expect(await changeHops(shard, times)).toEqual({ unread: expect.stringContaining('worked out for another change') });
    await rm(join(shard, 'src/other.ts'));
    await writeFile(join(shard, 'test/total.test.ts'), "it('discounts twice', () => {});\n");
    const hops = await changeHops(shard, times);

    expect(times).toMatchObject({ commit: first });
    expect(typeof hops === 'function' ? ['test/total.test.ts', 'test/other.test.ts'].map(hops) : hops).toEqual([0, undefined]);
  });

  it('says why no distance is handed where the checkout holds no source index', async () => {
    const { origin } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await writeFile(join(plan, 'src/total.ts'), 'export const applyDiscount = (price: number) => price;\n');

    expect((await handBase(plan, handed, { env: LOCAL })).lines).toContainEqual(expect.stringMatching(/^unit: no distance .* no source index is published/));
  });

  it('hands a record that holds cases and no coverage, and says no distance goes with it', async () => {
    const { ci, origin, first } = await gitPublished(home, { publish: false });
    await writeFile(testCoverageFile(ci, { suite: 'unit' }), recordOfCases({
      index: encodeAsSetExecutionIndex({ tests: [{ id: 'a', file: 'test/total.test.ts', name: 'discounts', stopped: false }], modules: [] }),
      last: Buffer.from(JSON.stringify({ commit: first, at: '2026-01-01T00:00:00.000Z', files: ['test/total.test.ts'], began: true, cases: [] })),
    }));
    await publishRaw(home, ci, first, { share: 'git' });
    const plan = await job(origin, 'plan');
    await updateSourceIndex(plan);

    const { lines } = await handBase(plan, handed, { env: LOCAL });

    expect(lines).toContainEqual(expect.stringMatching(/^unit: no distance .*the record holds cases and no coverage/));
    expect(existsSync(join(handed, 'handed.json'))).toBe(true);
  });

  it('hands only the record it read, and names the suites it read', async () => {
    const { origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await mkdir(join(mainlineReadRoot(cacheRootFor(plan), 'unit'), 'an-older-commit'), { recursive: true });

    const done = await handBase(plan, handed, { env: LOCAL });

    expect(done).toMatchObject({ suites: ['unit'], commits: [first] });
    expect(JSON.parse(await readFile(join(handed, 'handed.json'), 'utf8'))).toEqual({ suites: ['unit'] });
    expect(readFetchedMainline(join(handed, 'unit'))).toMatchObject({ commit: first });
    await expect(readFile(join(handed, 'unit', first, 'coverage.bin'))).resolves.toBeDefined();
    expect(existsSync(join(handed, 'unit', 'an-older-commit'))).toBe(false);
  });

  it('asks the line, however a checkout that kept its cache was handed before', async () => {
    const { ci, origin } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });
    const second = await moved(ci);
    await git(plan, 'pull', '--quiet');
    await forgetLineAnswers(join(home, 'plan-cache'));

    expect(await handBase(plan, `${handed}-again`, { env: LOCAL })).toMatchObject({ commits: [second] });
  });

  it('stands on the line\'s answer that it has no record, however long ago and whatever the line published since', async () => {
    const { ci, origin, first } = await gitPublished(home, { publish: false });
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });
    const missed = readMissedMainline(join(handed, 'unit'))!;
    await publishedAt(home, ci, first);

    const shard = await job(origin, 'shard');
    await receiveBase(shard, handed);
    const note = join(mainlineReadRoot(cacheRootFor(shard), 'unit'), 'missed.json');
    await writeFile(note, JSON.stringify({ ...JSON.parse(await readFile(note, 'utf8')), at: new Date(0).toISOString() }));

    expect(await read(shard)).toMatchObject({ miss: { kind: missed.miss.kind } });
    const asked = await mainlineBase(shard, declaredSuites(shard)?.find((one) => one.name === 'unit'), { env: LOCAL, fetch: 'always' });
    expect(asked).toMatchObject({ commit: first });
  });

  it('stands on the plan job having no credential, though a shard has one and the line holds a record', async () => {
    const { origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await writeFile(join(plan, 'variance.config.json'), JSON.stringify({
      suites: { unit: { kind: 'unit', carry: 'share' } },
      share: { kind: 'http', endpoint: 'https://share.invalid', mainlines: ['main'], token: { env: 'SHARE_TOKEN_NOT_SET' } },
    }));

    expect(await handBase(plan, handed, { env: LOCAL })).toMatchObject({ suites: ['unit'], commits: [] });

    const shard = await job(origin, 'shard');
    await receiveBase(shard, handed);

    expect(await read(shard)).toMatchObject({ miss: { kind: 'unconfigured' } });
    const asked = await mainlineBase(shard, declaredSuites(shard)?.find((one) => one.name === 'unit'), { env: LOCAL, fetch: 'always' });
    expect(asked).toMatchObject({ commit: first });
  });

  it('says a handed miss is the run\'s answer, which no clock ends', async () => {
    const { origin } = await gitPublished(home, { publish: false });
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });

    const shard = await job(origin, 'shard');
    await receiveBase(shard, handed);

    const missed = await read(shard) as MainlineMissed;
    expect(mainlineMissed(missed)).toContain('as this run read it');
    expect(mainlineMissed(missed)).not.toContain('minutes');
  });

  it('asks no line once the handed record is gone, and says so', async () => {
    const { ci, origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });
    const shard = await job(origin, 'shard');
    await receiveBase(shard, handed);
    await moved(ci);
    await rm(join(mainlineReadRoot(cacheRootFor(shard), 'unit'), first), { recursive: true });

    const answer = await read(shard);

    expect(answer).toMatchObject({ miss: { kind: 'unreadable' } });
    expect((answer as MainlineMissed).miss).toMatchObject({ detail: expect.stringContaining(first) });
  });

  it('passes over a suite the run read that this checkout does not carry', async () => {
    const { origin } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });
    const shard = await job(origin, 'shard');
    await writeFile(join(shard, 'variance.config.json'), JSON.stringify({
      suites: { other: { kind: 'unit', carry: 'share' } },
      share: { kind: 'git', mainlines: ['main'] },
    }));

    expect((await receiveBase(shard, handed)).lines.join('\n')).toContain('unit');
  });

  it('asks no line when the answer of a handed miss is lost', async () => {
    const { ci, origin } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await writeFile(join(plan, 'variance.config.json'), JSON.stringify({
      suites: { unit: { kind: 'unit', carry: 'share' } },
      share: { kind: 'http', endpoint: 'https://share.invalid', mainlines: ['main'], token: { env: 'SHARE_TOKEN_NOT_SET' } },
    }));
    await handBase(plan, handed, { env: LOCAL });
    const shard = await job(origin, 'shard');
    await receiveBase(shard, handed);
    await moved(ci);
    await rm(join(mainlineReadRoot(cacheRootFor(shard), 'unit'), 'missed.json'));

    expect(await read(shard)).toMatchObject({ miss: { kind: 'unreadable' } });
  });

  it('asks no line for a reader that selects another mainline than the run read', async () => {
    const { ci, origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });
    const shard = await job(origin, 'shard');
    await writeFile(join(shard, 'variance.config.json'), JSON.stringify({
      suites: { unit: { kind: 'unit', carry: 'share' } },
      share: { kind: 'git', mainlines: ['release'] },
    }));
    await receiveBase(shard, handed);
    await moved(ci);

    expect(await read(shard)).toMatchObject({ miss: { kind: 'unreadable', detail: expect.stringContaining(first) } });
  });

  it('stands on the handed record in a worktree whose primary checkout fetched a newer one', async () => {
    const { ci, origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });
    const second = await moved(ci);

    const primary = await job(origin, 'primary');
    const worktree = join(home, 'worktree');
    await git(primary, 'worktree', 'add', '--quiet', '--detach', worktree);
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', undefined);
    await receiveBase(worktree, handed);
    const unit = declaredSuites(primary)?.find((one) => one.name === 'unit');
    expect(await mainlineBase(primary, unit, { env: LOCAL, fetch: 'always' })).toMatchObject({ commit: second });

    expect(await read(worktree)).toMatchObject({ commit: first, earlier: { reused: 'handed' } });
    // A runner seam names no cache, so it is the walk of both that has to stop.
    expect(lastFetchedMainline(worktree, 'unit')).toMatchObject({ commit: first });
  });

  it('stands on a handed miss in a worktree whose primary checkout holds a record', async () => {
    const { origin } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await writeFile(join(plan, 'variance.config.json'), JSON.stringify({
      suites: { unit: { kind: 'unit', carry: 'share' } },
      share: { kind: 'http', endpoint: 'https://share.invalid', mainlines: ['main'], token: { env: 'SHARE_TOKEN_NOT_SET' } },
    }));
    expect(await handBase(plan, handed, { env: LOCAL })).toMatchObject({ commits: [] });

    const primary = await job(origin, 'primary');
    const worktree = join(home, 'worktree');
    await git(primary, 'worktree', 'add', '--quiet', '--detach', worktree);
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', undefined);
    await receiveBase(worktree, handed);
    const unit = declaredSuites(primary)?.find((one) => one.name === 'unit');
    expect(await mainlineBase(primary, unit, { env: LOCAL, fetch: 'always' })).toHaveProperty('commit');

    // A runner seam names no cache, so the miss has to stop the walk as a record does.
    expect(lastFetchedMainline(worktree, 'unit')).toBeUndefined();
  });

  it('reaches past no layer of a primary checkout for a handed miss', async () => {
    const { origin } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await writeFile(join(plan, 'variance.config.json'), JSON.stringify({
      suites: { unit: { kind: 'unit', carry: 'share' } },
      share: { kind: 'http', endpoint: 'https://share.invalid', mainlines: ['main'], token: { env: 'SHARE_TOKEN_NOT_SET' } },
    }));
    await handBase(plan, handed, { env: LOCAL });

    const primary = await job(origin, 'primary');
    const worktree = join(home, 'worktree');
    await git(primary, 'worktree', 'add', '--quiet', '--detach', worktree);
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', undefined);
    await receiveBase(worktree, handed);
    await ownRecordIn(primary);

    expect(await suiteBase(worktree, { suite: 'unit', env: LOCAL })).toMatchObject({ from: 'none' });
    expect(await readableTestCoverage(worktree, { suite: 'unit' })).toBe(testCoverageFile(worktree, { suite: 'unit' }));
    const own = testCoverageFile(worktree, { suite: 'unit' });
    await mkdir(dirname(own), { recursive: true });
    expect(await withIndexLock(own, (lock) => seedTestCoverage(lock, worktree, undefined))).toEqual({ held: true, value: undefined });
    expect(existsSync(own)).toBe(false);
  });

  it('stands on the handed record though a run on this runner left one of its own', async () => {
    const { ci, origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });
    await moved(ci);

    const shard = await job(origin, 'shard');
    await ownRecordIn(shard);
    await receiveBase(shard, handed);

    expect(await suiteBase(shard, { suite: 'unit', env: LOCAL })).toMatchObject({ from: 'mainline', mainline: { commit: first } });
  });

  it('hands nothing for a suite the share does not carry, and the manifest still arrives', async () => {
    const { origin } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await writeFile(join(plan, 'variance.config.json'), JSON.stringify({ suites: { unit: { kind: 'unit' } } }));

    expect(await handBase(plan, handed, { env: LOCAL })).toMatchObject({ suites: [], commits: [] });

    expect(await receiveBase(plan, handed)).toMatchObject({ suites: [] });
  });
});

describe('a job refuses to read the line on its own', () => {
  it('when nothing was handed', async () => {
    const { origin } = await gitPublished(home);
    const shard = await job(origin, 'shard');

    expect(await refusal(receiveBase(shard, join(home, 'absent')))).toContain('carry hand');
  });

  it('to write into a directory that holds anything, an earlier hand included', async () => {
    const { origin } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });

    expect(await refusal(handBase(plan, plan, { env: LOCAL }))).toContain(plan);
    expect(await refusal(handBase(plan, handed, { env: LOCAL }))).toContain(handed);

    expect(existsSync(join(plan, '.git'))).toBe(true);
  });

  it('when the manifest names a suite the directory holds nothing for', async () => {
    const { origin } = await gitPublished(home);
    const shard = await job(origin, 'shard');
    await mkdir(handed);
    await writeFile(join(handed, 'handed.json'), JSON.stringify({ suites: ['unit'] }));

    expect(await refusal(receiveBase(shard, handed))).toContain('unit');
  });

  it('when the handed record does not read, because a reader would pass over it and ask the line', async () => {
    const { origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });
    await writeFile(join(handed, 'unit', first, 'coverage.bin'), 'not a record');

    const shard = await job(origin, 'shard');

    await ownRecordIn(shard);
    const own = testCoverageFile(shard, { suite: 'unit' });

    expect(await refusal(receiveBase(shard, handed))).toContain('unit');
    expect(existsSync(own)).toBe(true);
  });

  it('when the handed record is not there', async () => {
    const { origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    await handBase(plan, handed, { env: LOCAL });
    await rm(join(handed, 'unit', first), { recursive: true });

    const shard = await job(origin, 'shard');

    expect(await refusal(receiveBase(shard, handed))).toContain('unit');
  });
});

describe('what a workflow reads of it', () => {
  it('names the commit the records were made at, which a pull request merges its head with', () => {
    expect(handedOutputs({ suites: ['unit', 'web'], commits: ['abc'], lines: [] })).toEqual(['commit=abc']);
  });

  it('names none when the suites\' records were made at different commits, or none was read', () => {
    expect(handedOutputs({ suites: ['unit', 'web'], commits: ['abc', 'def'], lines: [] })).toEqual(['commit=']);
    expect(handedOutputs({ suites: [], commits: [], lines: [] })).toEqual(['commit=']);
  });

  it('prints outputs to the output stream and what it read to the error stream under github', async () => {
    const { origin, first } = await gitPublished(home);
    const plan = await job(origin, 'plan');
    const out: string[] = [];
    const err: string[] = [];

    await moveBase({ command: 'carry', direction: 'hand', dir: handed, format: 'github' }, plan, { out: (text) => out.push(text), err: (text) => err.push(text) });

    expect(out.join('')).toBe(`commit=${first}\n`);
    expect(err.join('')).toContain(first.slice(0, 12));
  });
});
