/// <depends path="../bin.ts" />
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { processAlive, sourceIndexPath } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN, EXIT_OPERATOR, OperatorError } from '../exit.js';
import { checkout, unprepared, unwalkable } from './index-checkout.fixture.js';
import { indexOutput } from './index-command.js';
import { awaitFollowUps, followUpsLockPath, followUpsLogPath, heldBy } from './index-follow-ups.js';

/**
 * `variance index --wait`, and `index` in CI: the follow-ups run in the process
 * a workstation's `index` detaches, and the run waits for it to end. Their
 * memory is then that process's, not added to what the walk still holds, and
 * the run prints the same lines and exits as it did when it made them itself.
 */

const cwd = process.cwd();
const BIN = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-index-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

/**
 * The pid `from` handed the lock beside `index` to; undefined once five seconds
 * pass without it. Polled, as `awaitFollowUps` polls: a hand-over is a rename,
 * and nothing announces it, while `awaitFollowUps` itself answers only once the
 * process it was handed to has finished or readied the index, by which time
 * that process may be done.
 */
async function handedOn(index: string, from: number | undefined): Promise<number | undefined> {
  for (let tries = 0; tries < 1000; tries++) {
    const held = heldBy(index)?.pid;
    if (held !== undefined && held !== from) return held;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  return undefined;
}

/** A pid nothing holds any more. */
function gone(): number {
  return spawnSync(process.execPath, ['-e', '']).pid!;
}

describe('variance index --wait', () => {
  // Spawned, because only the program can start this program again, and CI is read once, as the process loads.
  it.each([
    ['`--wait` on a workstation', ['index', '--wait'], 'false'],
    ['`index` in CI', ['index'], 'true'],
  ])('makes the follow-ups in a process of its own under %s, and prints their lines after the index\'s once it has ended', async (_, argv, ci) => {
    const root = await checkout();
    const index = sourceIndexPath(root);

    const indexed = spawnSync(process.execPath, [BIN, ...argv], { cwd: root, env: { ...process.env, CI: ci }, encoding: 'utf8' });

    expect(indexed.stdout).toBe(`source index built: 2 files, at ${index}\n${unprepared(root)}`);
    expect(indexed.status).toBe(EXIT_CLEAN);
    // The log is that process's: its own update found the index this run wrote, then its follow-ups.
    expect(readFileSync(followUpsLogPath(index), 'utf8')).toContain(`source index updated: 2 files, 0 read again, at ${index}\n${unprepared(root)}`);
    expect(existsSync(followUpsLockPath(index))).toBe(false);
  });

  it('exits as the operator\'s when that process could not walk the journeys, after every line, and leaves the lock marked with why for every other reader', async () => {
    const root = await checkout();
    unwalkable(root);
    const index = sourceIndexPath(root);

    const indexed = spawnSync(process.execPath, [BIN, 'index', '--wait'], { cwd: root, env: { ...process.env, CI: 'false' }, encoding: 'utf8' });

    expect(indexed.stdout.split('\n')).toContain("journeys: not prepared: commit 0123456789ab is not in this checkout's object store. Fetch it with `git fetch origin 0123456789abcdef0123456789abcdef01234567`, or check out every commit: `fetch-depth: 0` with `filter: tree:0` on `actions/checkout`");
    expect(indexed.stdout).toContain('questions: published at');
    expect(indexed.status).toBe(EXIT_OPERATOR);
    // Only this run heard it over the channel: a command that waited beside it, or comes next, reads it from the lock.
    expect(heldBy(index)?.failed).toEqual([expect.stringContaining("commit 0123456789ab is not in this checkout's object store")]);
    expect(await awaitFollowUps(index, () => undefined)).toMatchObject({ held: true, finished: true, lock: { failed: [expect.any(String)] } });
  });

  it('hands that process the lock while it runs, and refuses as the operator\'s, with its exit, when it ended without finishing, leaving its lock for the next reader to make them', async () => {
    const root = await checkout();
    const index = sourceIndexPath(root);
    const pid = gone();
    let held: number | undefined;

    const run = indexOutput({
      cwd: root,
      apart: (argv) => {
        expect(argv).toEqual(['index', '--follow-ups']);
        return { pid, ended: Promise.resolve().then(() => { held = heldBy(index)?.pid; return { code: 1, signal: null }; }) };
      },
    });

    await expect(run).rejects.toBeInstanceOf(OperatorError);
    await expect(run).rejects.toThrow(`process ${pid}, making the follow-ups \`variance index\` waited on, ended with exit code 1 before it finished; what it wrote is in ${followUpsLogPath(index)}`);
    expect(held).toBe(pid);
    // A gone process's lock is how the next command knows the follow-ups are unmade.
    expect(heldBy(index)?.pid).toBe(pid);
    expect(await awaitFollowUps(index, () => undefined)).toEqual({ held: true, lock: { pid, log: followUpsLogPath(index) }, finished: false });
  });

  it('carries what that process handed back, what it could not make with it, though another command let its lock go first', async () => {
    const root = await checkout();
    const index = sourceIndexPath(root);
    const told: string[] = [];

    const run = indexOutput({
      cwd: root,
      failed: (why) => told.push(why),
      apart: () => ({
        pid: gone(),
        ended: Promise.resolve().then(() => {
          // A command waiting on the lock took it as finished and let it go.
          rmSync(followUpsLockPath(index), { force: true });
          return { handed: { lines: ['code map: written'], alone: [], failed: ['journeys: not prepared: commit 0123456789ab is not here'] }, code: EXIT_OPERATOR, signal: null };
        }),
      }),
    });

    expect(await run).toBe(`source index built: 2 files, at ${index}\ncode map: written\n`);
    expect(told).toEqual(['journeys: not prepared: commit 0123456789ab is not here']);
  });

  it.each([
    ['exit code 0', { code: 0, signal: null }, ['questions: not published: disk is full']],
    ['exit code 1', { code: 1, signal: null }, []],
    ['exit code 2', { code: EXIT_OPERATOR, signal: null }, []],
    ['signal SIGKILL', { code: null, signal: 'SIGKILL' as const }, ['journeys: not prepared: commit 0123456789ab is not here']],
  ])('refuses as the operator\'s when that process handed its lines back, then ended with %s that what it could not make does not account for', async (how, ending, failed) => {
    const root = await checkout();
    const index = sourceIndexPath(root);
    const pid = gone();

    const run = indexOutput({
      cwd: root,
      apart: () => ({ pid, ended: Promise.resolve({ handed: { lines: ['code map: written'], alone: [], failed }, ...ending }) }),
    });

    await expect(run).rejects.toBeInstanceOf(OperatorError);
    await expect(run).rejects.toThrow(`process ${pid}, making the follow-ups \`variance index\` waited on, handed them back, then ended with ${how}; what it wrote is in ${followUpsLogPath(index)}`);
    // It never let its lock go, so the next command makes the follow-ups again.
    expect(heldBy(index)?.pid).toBe(pid);
  });

  it('stops that process when it is stopped itself, and ends once it has', async () => {
    const root = await checkout();
    const index = sourceIndexPath(root);
    const waiting = spawn(process.execPath, [BIN, 'index', '--wait'], { cwd: root, env: { ...process.env, CI: 'false' }, stdio: 'ignore' });
    const exited = once(waiting, 'exit');

    const apart = await handedOn(index, waiting.pid);
    waiting.kill('SIGTERM');

    // Ended by the same signal, and only once what it started has ended.
    expect((await exited)[1]).toBe('SIGTERM');
    expect(processAlive(apart!)).toBe(false);
    // Stopped, that process let nothing go: what it held is left for the next command to make.
    expect(heldBy(index)?.pid).toBe(apart);
  });

  it('makes the follow-ups itself when that process cannot be started', async () => {
    const root = await checkout();

    expect(await indexOutput({ cwd: root, apart: () => undefined }))
      .toBe(`source index built: 2 files, at ${sourceIndexPath(root)}\n${unprepared(root)}`);
  });
});
