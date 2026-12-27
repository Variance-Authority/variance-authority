import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { askedPath, daemonCaughtUp, daemonPath } from './index-daemon.js';

let folder: string;
let index: string;
let said: string;
const say = (text: string): void => { said += text; };
const waiting = (): string[] => readdirSync(askedPath(index));

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'variance-index-daemon-'));
  index = join(folder, 'source-index');
  said = '';
  mkdirSync(askedPath(index));
  writeFileSync(daemonPath(index), '1\n');
});
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

it('does not wait where no daemon runs', async () => {
  rmSync(daemonPath(index));
  expect(await daemonCaughtUp(index, say)).toBe(false);
  expect(said).toBe('');
  expect(waiting()).toEqual([]);
});

it('waits until the daemon takes its file away', async () => {
  let done = false;
  const asked = daemonCaughtUp(index, say).then((caughtUp) => { done = true; return caughtUp; });
  await vi.waitFor(() => expect(waiting()).toHaveLength(1));
  expect(done).toBe(false);
  rmSync(join(askedPath(index), waiting()[0]!));
  expect(await asked).toBe(true);
  expect(said).toBe('');
});

it('says the update failed, and leaves no file', async () => {
  const asked = daemonCaughtUp(index, say);
  await vi.waitFor(() => expect(waiting()).toHaveLength(1));
  const question = join(askedPath(index), waiting()[0]!);
  renameSync(question, question.replace(/ask$/u, 'failed'));
  expect(await asked).toBe(false);
  expect(said).toContain('could not update the index');
  expect(waiting()).toEqual([]);
});

it('stops waiting for a daemon that died', async () => {
  const asked = daemonCaughtUp(index, say);
  await vi.waitFor(() => expect(waiting()).toHaveLength(1));
  const long = new Date(Date.now() - 60_000);
  utimesSync(daemonPath(index), long, long);
  expect(await asked).toBe(false);
  expect(said).toContain('`variance daemon` stopped');
  expect(existsSync(askedPath(index)) && waiting()).toEqual([]);
});
