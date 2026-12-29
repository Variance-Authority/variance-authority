import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TreeTold, TreeWatch, WatchmanMoved } from '@variance-authority/sense/source-index';
import { hearTree } from './daemon-watch.js';

type Tell = (told: TreeTold) => void;
const WATCH: TreeWatch = { again: () => undefined, close: () => undefined };

/** What the system tells the questions with, and how its own watch of the checkout ends. */
let questions: Tell;
let own: { set(watch: TreeWatch): void; fail(why: Error): void };
let settled: WatchmanMoved | undefined;

vi.mock('./daemon-files.js', () => ({ questionsAt: () => [] }));

vi.mock('@variance-authority/sense/source-index', async (actual) => ({
  ...await actual<object>(),
  watchmanMoved: async () => ({ clock: 'c:1', files: [] }),
  watchmanSettled: async () => settled,
  watchQuestions: async (_index: string, tell: Tell) => { questions = tell; return WATCH; },
  watchTree: () => new Promise<TreeWatch>((set, fail) => { own = { set, fail }; }),
}));

let folder: string;
beforeEach(() => {
  // These cases exercise a watch that starts after losing Watchman. macOS
  // starts its own watch alongside Watchman and covers that path over stdio.
  vi.stubGlobal('process', Object.create(process, { platform: { value: 'linux' } }));
  settled = undefined;
  folder = mkdtempSync(join(tmpdir(), 'daemon-watch-'));
  mkdirSync(join(folder, 'index.asked'));
});
afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(folder, { recursive: true });
});

const heard = async (partial = false): Promise<string[]> => {
  const told: string[] = [];
  await hearTree(folder, join(folder, 'index'), { partial }, {
    moved: (files) => { told.push(files === undefined ? 'all moved' : files.join()); },
    asked: (question) => { told.push(question); },
  }, () => undefined);
  return told;
};
const ask = async (told: string[], question: string): Promise<void> => {
  questions({ files: [], asked: [question] });
  await vi.waitFor(() => expect(told).toContain(question));
};

it('answers from the index while Watchman says nothing moved', async () => {
  settled = { clock: 'c:1', files: [] };
  const told = await heard();
  await ask(told, 'first');
  await ask(told, 'second');
  expect(told).toEqual(['first', 'second']);
});

it('takes everything as moved before each question of one folder of a repository, where no watch reaches all it reads', async () => {
  settled = { clock: 'c:1', files: [] };
  const told = await heard(true);
  await ask(told, 'first');
  await ask(told, 'second');
  expect(told).toEqual(['all moved', 'first', 'all moved', 'second']);
});

it('takes everything as moved before each question from the loss of Watchman until its own watch is set', async () => {
  const told = await heard();
  await ask(told, 'finds it gone');
  await ask(told, 'before the watch');
  expect(told).toEqual(['all moved', 'finds it gone', 'all moved', 'before the watch']);

  own.set(WATCH);
  await vi.waitFor(() => expect(told).toHaveLength(5));
  await ask(told, 'after it');
  expect(told.slice(4)).toEqual(['all moved', 'after it']);
});

it('takes everything as moved before each question where its own watch could not be set', async () => {
  const told = await heard();
  await ask(told, 'finds it gone');
  own.fail(new Error('no watch'));
  await ask(told, 'later');
  expect(told.slice(2)).toEqual(['all moved', 'later']);
});
