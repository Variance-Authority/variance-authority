import { existsSync, readFileSync, watch } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { supervised } from './supervised.js';

let root: string;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'variance-supervised-')));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** Whether `pid` still runs: one killed lingers as a zombie until its parent reaps it, and that one runs nothing, and a kill lands only when the process is next scheduled, so it is read a few times before it counts as running. */
function alive(pid: number): boolean {
  for (let reads = 0; reads < 20; reads += 1) {
    const state = spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim();
    if (state === '' || state.startsWith('Z')) return false;
  }
  return true;
}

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

  it.each([
    ['when the program is killed past its grace', `process.on('SIGTERM', () => {});`],
    ['when the program ends as it is asked to stop, leaving the server up', ''],
  ])('stops a process the program started in a group of its own, %s', async (_, hearing) => {
    const started = join(root, 'started');
    // A web server that a runner starts as the leader of its own group, and does not stop when asked.
    const server = `process.on('SIGTERM', () => {}); require('node:fs').writeFileSync(${JSON.stringify(started)}, String(process.pid)); setTimeout(() => {}, 60_000);`;
    const program = `${hearing} require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(server)}], { detached: true, stdio: 'ignore' }); setTimeout(() => {}, 60_000);`;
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
    const left = alive(pid);
    if (left) process.kill(pid, 'SIGKILL');

    expect(left).toBe(false);
  }, 15_000);

  it('leaves nothing the run started, a server in a group of its own included, when the process supervising it exits while it runs', async () => {
    const started = join(root, 'started');
    const server = `process.on('SIGTERM', () => {}); require('node:fs').writeFileSync(${JSON.stringify(started)}, String(process.pid)); setTimeout(() => {}, 60_000);`;
    const program = `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(server)}], { detached: true, stdio: 'ignore' }); setTimeout(() => {}, 60_000);`;
    // The built module, as a process that runs it loads it: the supervising process exits once the server is up, with the run still going.
    const built = pathToFileURL(join(import.meta.dirname, '../../dist/janus/supervised.js')).href;
    const supervising = `
      const { existsSync, readFileSync } = await import('node:fs');
      const { supervised } = await import(${JSON.stringify(built)});
      void supervised(process.execPath, ['-e', ${JSON.stringify(program)}], ${JSON.stringify(root)}, process.env, 'ignore', { after: 60_000, stopped: () => {} });
      const up = setInterval(() => { if (existsSync(${JSON.stringify(started)}) && readFileSync(${JSON.stringify(started)}, 'utf8') !== '') { clearInterval(up); process.exit(0); } }, 20);
    `;
    const parent = spawn(process.execPath, ['--input-type=module', '-e', supervising], { stdio: 'ignore' });
    expect(await new Promise((settle) => parent.on('close', settle))).toBe(0);
    const pid = Number(readFileSync(started, 'utf8'));
    const left = alive(pid);
    if (left) process.kill(pid, 'SIGKILL');

    expect(left).toBe(false);
  }, 15_000);

  it('leaves a server that was already up when the run started, as one a run reuses', async () => {
    const server = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)'], { detached: true, stdio: 'ignore' });
    try {
      await supervised(process.execPath, ['-e', 'setTimeout(() => {}, 60_000)'], root, process.env, 'ignore', { after: 60_000, stopped: () => {}, signal: AbortSignal.abort() });

      expect(alive(server.pid!)).toBe(true);
    } finally {
      server.kill('SIGKILL');
    }
  });
});
