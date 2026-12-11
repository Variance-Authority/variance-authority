import { existsSync, readFileSync, watch } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { supervised } from './supervised.js';

let root: string;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'variance-supervised-')));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('supervised', () => {
  it('stops a program at once when its signal aborted before it started, and says so once', async () => {
    let stopped = 0;
    const exit = await supervised(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)'], root, process.env, 'ignore', { after: 60_000, stopped: () => (stopped += 1), signal: AbortSignal.abort() });

    expect([exit, stopped]).toEqual([143, 1]);
  });

  it('says it stopped a program once when both its signal and its deadline stop it, and waits for it to end', async () => {
    const ready = join(root, 'ready');
    // It hears the stop, keeps going a while, then ends of its own.
    const program = `process.on('SIGTERM', () => {}); require('node:fs').writeFileSync(${JSON.stringify(ready)}, ''); setTimeout(() => {}, 1_500);`;
    const controller = new AbortController();
    let stopped = 0;
    // Stopped only once it hears the stop: before that, a stop ends it.
    const heard = new Promise<void>((settle) => {
      const watcher = watch(root, () => {
        if (!existsSync(ready)) return;
        watcher.close();
        settle();
      });
    });
    const running = supervised(process.execPath, ['-e', program], root, process.env, 'ignore', { after: 500, stopped: () => (stopped += 1), signal: controller.signal });
    await heard;
    controller.abort();

    expect([await running, stopped]).toEqual([0, 1]);
  });

  it('stops a process the program started in a group of its own, when the program is killed past its grace', async () => {
    const started = join(root, 'started');
    // A web server that a runner starts as the leader of its own group, and a runner that does not stop when asked.
    const server = `process.on('SIGTERM', () => {}); require('node:fs').writeFileSync(${JSON.stringify(started)}, String(process.pid)); setTimeout(() => {}, 60_000);`;
    const program = `process.on('SIGTERM', () => {}); require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(server)}], { detached: true, stdio: 'ignore' }); setTimeout(() => {}, 60_000);`;
    const heard = new Promise<void>((settle) => {
      const watcher = watch(root, () => {
        if (!existsSync(started) || readFileSync(started, 'utf8') === '') return;
        watcher.close();
        settle();
      });
    });
    const controller = new AbortController();
    const running = supervised(process.execPath, ['-e', program], root, process.env, 'ignore', { after: 60_000, stopped: () => {}, signal: controller.signal });
    await heard;
    controller.abort();
    await running;
    const pid = Number(readFileSync(started, 'utf8'));
    const alive = (): boolean => {
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    const left = alive();
    if (left) process.kill(pid, 'SIGKILL');

    expect(left).toBe(false);
  }, 15_000);

  it('leaves a server that was already up when the run started, as one a run reuses', async () => {
    const server = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)'], { detached: true, stdio: 'ignore' });
    try {
      await supervised(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)'], root, process.env, 'ignore', { after: 60_000, stopped: () => {}, signal: AbortSignal.abort() });

      expect(server.exitCode === null && server.signalCode === null).toBe(true);
    } finally {
      server.kill('SIGKILL');
    }
  });
});
