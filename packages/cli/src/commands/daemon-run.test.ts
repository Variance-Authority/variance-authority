import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { daemonPlaces, sourceIndexPath } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keepCheckout } from './daemon-run.js';

/** Run once, after the checkout is taken and before its watch is set. */
let beforeTheWatch: (() => void) | undefined;
vi.mock('./daemon-watch.js', async (original) => {
  const watch = await original<typeof import('./daemon-watch.js')>();
  return {
    ...watch,
    hearTree: (...given: Parameters<typeof watch.hearTree>) => {
      const run = beforeTheWatch;
      beforeTheWatch = undefined;
      run?.();
      return watch.hearTree(...given);
    },
  };
});

let fixture: string;
let root: string;
let said: string;
let connection: AbortController;
let ended: Promise<void>;
beforeEach(() => {
  fixture = mkdtempSync(join(tmpdir(), 'va-daemon-run-'));
  root = join(fixture, 'checkout');
  mkdirSync(root);
  said = '';
  connection = new AbortController();
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(fixture, 'cache'));
  vi.stubEnv('WATCHMAN_SOCK', join(fixture, 'no-watchman'));
});
afterEach(async () => {
  connection.abort();
  await ended;
  vi.unstubAllEnvs();
  rmSync(fixture, { recursive: true, force: true });
});

function connect(): void {
  const say = (text: string): void => { said += text; };
  ended = keepCheckout(root, (_args, options) => spawn(process.execPath, ['-e', ''], options), { out: say, err: say }, connection.signal);
}

it('keeps the checkout after its files were deleted while it started', async () => {
  const { questions } = daemonPlaces(sourceIndexPath(root));
  beforeTheWatch = () => rmSync(questions, { recursive: true });
  connect();
  await vi.waitFor(() => expect(said).toContain('Keeping the index'), { timeout: 4_000 });
  expect(said).not.toContain('no daemon keeps this checkout');
  expect(existsSync(questions)).toBe(true);
});

it('says why none keeps the checkout when it fails with its files in place', async () => {
  const { questions } = daemonPlaces(sourceIndexPath(root));
  beforeTheWatch = () => {
    rmSync(questions, { recursive: true });
    writeFileSync(questions, '');
  };
  connect();
  await ended;
  expect(said).toContain('no daemon keeps this checkout');
});

it('says that the checkout is gone when it was deleted before this connection took it', async () => {
  rmSync(root, { recursive: true });
  connect();
  await ended;
  expect(said).toBe(`The checkout at ${root} is gone; its daemon stops\n`);
});
