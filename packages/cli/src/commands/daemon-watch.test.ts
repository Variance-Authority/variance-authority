import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TreeTold, TreeWatch, WatchmanMoved } from '@variance-authority/sense/source-index';
import { hearTree, type Watcher } from './daemon-watch.js';

type Tell = (told: TreeTold) => void;
const WATCH: TreeWatch = { again: () => undefined, close: () => undefined };

/** What the system tells the questions with, and how its own watch of the checkout ends. */
let questions: Tell;
let worktreeQuestions: Tell;
let own: { set(watch: TreeWatch): void; fail(why: Error): void };
let settled: WatchmanMoved | undefined;
let openingFailure: Error | undefined;
let captureOpen: () => Promise<TreeWatch>;
let sourceWatch: TreeWatch;

vi.mock('@variance-authority/sense/source-index', async (actual) => ({
  ...await actual<object>(),
  watchmanMoved: async () => ({ clock: 'c:1', files: [] }),
  watchmanSettled: async () => settled,
  watchQuestions: async (_index: string, tell: Tell) => { questions = tell; if (openingFailure !== undefined) throw openingFailure; return sourceWatch; },
  watchWorktreeQuestions: async (_root: string, _index: string, tell: Tell) => { worktreeQuestions = tell; return captureOpen(); },
  watchTree: () => new Promise<TreeWatch>((set, fail) => { own = { set, fail }; }),
}));

let folder: string;
beforeEach(() => {
  settled = undefined;
  openingFailure = undefined;
  captureOpen = async () => WATCH;
  sourceWatch = WATCH;
  folder = mkdtempSync(join(tmpdir(), 'daemon-watch-'));
  mkdirSync(join(folder, 'index.asked'));
  mkdirSync(join(folder, 'index.worktrees'));
});
afterEach(() => rmSync(folder, { recursive: true }));

const start = async (partial = false): Promise<{ told: string[]; watch: Watcher }> => {
  const told: string[] = [];
  const watch = await hearTree(folder, join(folder, 'index'), { partial }, {
    moved: (files) => { told.push(files === undefined ? 'all moved' : files.join()); },
    asked: (question) => { told.push(question); },
    capture: (question) => { told.push(`capture ${question}`); },
  }, () => undefined);
  return { told, watch };
};
const heard = async (partial = false): Promise<string[]> => (await start(partial)).told;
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

it('passes a worktree question once without asking the source watcher to settle', async () => {
  const told = await heard();
  worktreeQuestions({ files: [], asked: ['Abc123'] });
  worktreeQuestions({ files: [], asked: ['Abc123'] });
  expect(told).toEqual(['capture Abc123']);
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

it('takes existing requests from both mailboxes and recovers a missed capture without refreshing source', async () => {
  settled = { clock: 'c:1', files: [] };
  writeFileSync(join(folder, 'index.asked', 'source'), '');
  writeFileSync(join(folder, 'index.worktrees', 'Abc123'), '');
  const { told, watch } = await start();
  try {
    await vi.waitFor(() => expect(told).toEqual(['capture Abc123', 'source']));
    writeFileSync(join(folder, 'index.worktrees', 'Def456'), '');
    watch.beat(false);
    watch.beat(false);
    await vi.waitFor(() => expect(told).toEqual(['capture Abc123', 'source', 'capture Def456']));
    writeFileSync(join(folder, 'index.asked', 'missed source'), '');
    watch.beat(false);
    watch.beat(false);
    await vi.waitFor(() => expect(told.slice(3)).toEqual(['all moved', 'missed source']));
  } finally {
    watch.close();
  }
});

it('closes a reopened capture watch even when shutdown comes before it is ready', async () => {
  const close = vi.fn();
  const { watch } = await start();
  let ready!: (watch: TreeWatch) => void;
  captureOpen = () => new Promise((resolve) => { ready = resolve; });
  watch.beat(true);
  watch.close();
  ready({ ...WATCH, close });
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
});

it('closes the earlier capture watch when cache reopens overlap', async () => {
  const first = vi.fn();
  const second = vi.fn();
  const { watch } = await start();
  const openings: ((watch: TreeWatch) => void)[] = [];
  captureOpen = () => new Promise((resolve) => { openings.push(resolve); });
  watch.beat(true);
  watch.beat(true);
  openings[1]!({ ...WATCH, close: second });
  openings[0]!({ ...WATCH, close: first });
  try {
    await vi.waitFor(() => expect(first).toHaveBeenCalledOnce());
    expect(second).not.toHaveBeenCalled();
  } finally {
    watch.close();
  }
  expect(second).toHaveBeenCalledOnce();
});

it('reports a failed capture reopen and keeps answering source questions', async () => {
  const say = vi.fn();
  const told: string[] = [];
  settled = { clock: 'c:1', files: [] };
  const watch = await hearTree(folder, join(folder, 'index'), { partial: false }, {
    moved: () => undefined,
    asked: (question) => { told.push(question); },
    capture: () => undefined,
  }, say);
  try {
    captureOpen = async () => { throw new Error('capture mailbox cannot be reopened'); };
    watch.beat(true);
    await vi.waitFor(() => expect(say).toHaveBeenCalledWith('Error: capture mailbox cannot be reopened'));
    await ask(told, 'source after capture failed');
  } finally {
    watch.close();
  }
});

it('closes the capture watcher when opening the source question watcher fails', async () => {
  const close = vi.fn();
  openingFailure = new Error('source mailbox is unavailable');
  captureOpen = async () => ({ ...WATCH, close });
  await expect(start()).rejects.toThrow('source mailbox is unavailable');
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
});

it('closes the source watcher if opening the capture watcher rejects', async () => {
  const close = vi.fn();
  sourceWatch = { ...WATCH, close };
  captureOpen = async () => { throw new Error('capture check failed'); };
  await expect(start()).rejects.toThrow('capture check failed');
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
});
