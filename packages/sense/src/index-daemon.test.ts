import { existsSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { daemonCaughtUp, daemonPlaces, daemonRuns } from './index-daemon.js';

let folder: string;
let index: string;
let said: string;
let daemon: { release(): void };
const say = (text: string): void => { said += text; };
const waiting = (): string[] => readdirSync(daemonPlaces(index).questions);

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'variance-index-daemon-'));
  index = join(folder, 'source-index');
  said = '';
  mkdirSync(daemonPlaces(index).questions);
  daemon = daemonRuns(index);
});
afterEach(() => { daemon.release(); rmSync(folder, { recursive: true, force: true }); });

it('does not wait where no daemon runs', async () => {
  daemon.release();
  rmSync(daemonPlaces(index).runs);
  expect(await daemonCaughtUp(index, say)).toBeUndefined();
  expect(said).toBe('');
  expect(waiting()).toEqual([]);
});

it('does not wait for a daemon that was killed, whatever files it left', async () => {
  daemon.release();
  expect(existsSync(daemonPlaces(index).runs)).toBe(true);
  expect(await daemonCaughtUp(index, say)).toBeUndefined();
  expect(said).toBe('');
});

it('waits for a daemon that runs, however long ago it wrote its files', async () => {
  const long = new Date(Date.now() - 60_000);
  utimesSync(daemonPlaces(index).runs, long, long);
  const asked = daemonCaughtUp(index, say);
  await vi.waitFor(() => expect(waiting()).toHaveLength(1));
  rmSync(join(daemonPlaces(index).questions, waiting()[0]!));
  expect(await asked).toBe(true);
});

it('waits until the daemon takes its file away', async () => {
  let done = false;
  const asked = daemonCaughtUp(index, say).then((caughtUp) => { done = true; return caughtUp; });
  await vi.waitFor(() => expect(waiting()).toHaveLength(1));
  expect(done).toBe(false);
  rmSync(join(daemonPlaces(index).questions, waiting()[0]!));
  expect(await asked).toBe(true);
  expect(said).toBe('');
});

it('says the update failed, and leaves no file', async () => {
  const asked = daemonCaughtUp(index, say);
  await vi.waitFor(() => expect(waiting()).toHaveLength(1));
  writeFileSync(join(daemonPlaces(index).questions, waiting()[0]!), 'failed\n');
  expect(await asked).toBe(false);
  expect(said).toContain('could not update the index');
  expect(waiting()).toEqual([]);
});

it('stops waiting for a daemon that died', async () => {
  const asked = daemonCaughtUp(index, say);
  await vi.waitFor(() => expect(waiting()).toHaveLength(1));
  daemon.release();
  expect(await asked).toBe(false);
  expect(said).toContain('`variance daemon` stopped');
  expect(existsSync(daemonPlaces(index).questions) && waiting()).toEqual([]);
});

it('does not count a question as answered when the cache is deleted under it', async () => {
  const asked = daemonCaughtUp(index, say);
  await vi.waitFor(() => expect(waiting()).toHaveLength(1));
  rmSync(daemonPlaces(index).questions, { recursive: true });
  expect(await asked).toBe(false);
  expect(said).toContain('the cache was deleted');
});

it('does not count a question as answered when the cache was made anew under it', async () => {
  const { questions } = daemonPlaces(index);
  const asked = daemonCaughtUp(index, say);
  await vi.waitFor(() => expect(waiting()).toHaveLength(1));
  const anew = join(folder, 'anew');
  mkdirSync(anew);
  renameSync(questions, join(folder, 'before'));
  renameSync(anew, questions);
  expect(await asked).toBe(false);
});

it('asks for the index alone in a folder of its own, and learns there that the update failed', async () => {
  const { sources } = daemonPlaces(index);
  mkdirSync(sources);
  const asked = daemonCaughtUp(index, say, 'source');
  await vi.waitFor(() => expect(readdirSync(sources)).toHaveLength(1));
  expect(waiting()).toEqual([]);
  writeFileSync(join(sources, readdirSync(sources)[0]!), 'failed\n');
  expect(await asked).toBe(false);
  expect(readdirSync(sources)).toEqual([]);
});
