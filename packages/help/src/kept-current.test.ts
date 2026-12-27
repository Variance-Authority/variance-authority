import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { daemonPlaces, holdFile } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keptCurrent } from './kept-current.js';

const MADE = '2026-01-01T00:00:00.000Z';
const LATER = Date.parse('2026-01-02T00:00:00.000Z');

let folder: string;
let index: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'variance-kept-'));
  index = join(folder, 'source-index');
});
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

/** A daemon that has the index current already, and lets one question go. */
const asked = async (kept: ReturnType<typeof keptCurrent>): Promise<void> => {
  const { hold, questions } = daemonPlaces(index);
  mkdirSync(questions, { recursive: true });
  const daemon = holdFile(hold)!;
  const done = kept.ask();
  const waiting = await vi.waitFor(() => { const [name] = readdirSync(questions); expect(name).toBeDefined(); return name!; });
  rmSync(join(questions, waiting));
  await done;
  daemon.release();
};

it('calls an answer uncompared, and a refusal outdated, where no daemon keeps the index', async () => {
  const kept = keptCurrent(index, true);
  await kept.ask();
  expect(kept.uncompared()).toBe(true);
  expect(kept.outdated(undefined, MADE, LATER)).toBe(true);
});

it('calls neither once the daemon brought the index up to the question, until it cannot be read again', async () => {
  const kept = keptCurrent(index, true);
  await asked(kept);
  expect(kept.uncompared()).toBe(false);
  expect(kept.outdated(undefined, MADE, LATER)).toBe(false);
  kept.unread();
  expect(kept.uncompared()).toBe(true);
});

it('leaves a server that compares for itself to say when its reading is older than the question', async () => {
  const kept = keptCurrent(index, false);
  await kept.ask();
  expect(kept.uncompared()).toBe(false);
  expect(kept.outdated(undefined, MADE, LATER)).toBe(true);
});
