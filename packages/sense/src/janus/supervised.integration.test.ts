import { existsSync, watch } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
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
});
