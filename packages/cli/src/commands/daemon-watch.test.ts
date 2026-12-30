import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { TreeTold, TreeWatch, WatchmanMoved } from '@variance-authority/sense/source-index';
import { hearGit, hearTree, unheard } from './daemon-watch.js';

type Tell = (told: TreeTold) => void;
const WATCH: TreeWatch = { again: () => undefined, close: () => undefined };

/** What the system tells the questions with, and how its own watch of the checkout ends. */
let questions: Tell;
let own: { set(watch: TreeWatch): void; fail(why: Error): void };
let settled: WatchmanMoved | undefined;
let present: boolean;

vi.mock('@variance-authority/sense/source-index', async (actual) => ({
  ...await actual<object>(),
  watchmanMoved: async () => present ? { clock: 'c:1', files: [] } : undefined,
  watchmanSettled: async () => settled,
  watchQuestions: async (_index: string, tell: Tell) => { questions = tell; return WATCH; },
  watchTree: (_root: string, _index: string, tell: Tell) => {
    if (!present) { questions = tell; return Promise.resolve(WATCH); }
    return new Promise<TreeWatch>((set, fail) => { own = { set, fail }; });
  },
}));

let folder: string;
beforeEach(() => {
  settled = undefined;
  present = true;
  folder = mkdtempSync(join(tmpdir(), 'daemon-watch-'));
  for (const name of ['index.asked', 'index.asked-source', 'index.asked-changes']) mkdirSync(join(folder, name));
});
afterEach(() => rmSync(folder, { recursive: true }));

const heard = async (partial = false, index = 'index'): Promise<string[]> => {
  const told: string[] = [];
  await hearTree(folder, join(folder, index), { partial }, {
    moved: (files) => { told.push(files === undefined ? 'all moved' : files.join()); },
    asked: (question) => { told.push(question.name); },
  }, () => undefined);
  return told;
};
const ask = async (told: string[], question: string): Promise<void> => {
  questions({ files: [], asked: [{ kind: 'index', name: question }] });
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

it('finds a file that moved unheard once, and again when it is edited while git reads it', async () => {
  const git = (...args: string[]): void => { execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], { cwd: folder }); };
  const edit = (text: string): void => writeFileSync(join(folder, 'a.ts'), text);
  edit('1');
  git('init', '-q');
  git('add', '-A');
  git('commit', '-qm', 'base');
  const silent = unheard(folder);
  const found = async (known: string[]) => (await silent.read([], known, async () => undefined)).found;
  expect(await found([])).toBeUndefined();
  await silent.read(undefined, undefined, async () => undefined);
  expect(await found([])).toEqual([]);
  edit('22');
  expect(await found([])).toEqual(['a.ts']);
  expect(await found(['a.ts'])).toEqual([]);
  edit('333');
  // Told, it is stamped before git reads it, and what moved is said once, as told.
  expect(await silent.read(['a.ts'], undefined, async () => { edit('4444'); return undefined; })).toEqual({ changes: undefined, moved: ['a.ts'], found: [] });
  expect(await found([])).toEqual(['a.ts']);
  // The whole checkout was read: what git told of is no news to the next question.
  edit('55555');
  await silent.read(undefined, undefined, async () => ({ changed: ['a.ts'] }));
  expect(await found([])).toEqual([]);
  // Rewritten with the bytes git has: its times differ, so it is listed, and git tells of no change.
  edit('1');
  await silent.read(undefined, undefined, async () => ({ changed: [] }));
  expect(await found([])).toEqual([]);
  rmSync(join(folder, 'a.ts'));
  expect(await found([])).toEqual(['a.ts']);
});

it('finds each commit of a submodule, whose folder looks the same after it', async () => {
  const git = (at: string, ...args: string[]): void => { execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...args], { cwd: at }); };
  const sub = join(folder, 'sub');
  const commit = (message: string): void => git(sub, 'commit', '-q', '--allow-empty', '-m', message);
  git(folder, 'init', '-q');
  git(folder, 'init', '-q', 'sub');
  commit('base');
  git(folder, 'add', 'sub');
  git(folder, 'commit', '-qm', 'base');
  const silent = unheard(folder);
  const found = async (known: string[]) => (await silent.read([], known, async () => undefined)).found;
  await silent.read(undefined, undefined, async () => undefined);
  expect(await found([])).toEqual([]);
  commit('one');
  expect(await found([])).toEqual(['sub']);
  expect(await found([])).toEqual([]);
  git(sub, 'reset', '-q', '--hard', 'HEAD~1');
  commit('two');
  expect(await found([])).toEqual(['sub']);
});

it('cannot say what moved where git cannot', async () => {
  const silent = unheard(folder);
  const found = async (known: string[]) => (await silent.read([], known, async () => undefined)).found;
  await silent.read(undefined, undefined, async () => undefined);
  expect(await found([])).toBeUndefined();
});

it('takes everything as moved once for each time git moved, and never outside a repository', async () => {
  const told: (readonly string[] | undefined)[] = [];
  const moved = (paths: readonly string[] | undefined): void => { told.push(paths); };
  const outside = await hearGit(folder);
  execFileSync('git', ['init', '-q'], { cwd: folder });
  await outside.compared(moved);
  expect(told).toEqual([]);

  const git = await hearGit(folder);
  await git.compared(moved);
  expect(told).toEqual([]);
  writeFileSync(join(folder, 'a.ts'), '');
  execFileSync('git', ['add', 'a.ts'], { cwd: folder });
  await git.compared(moved);
  await git.compared(moved);
  expect(told).toEqual([undefined]);
  expect([git.partial, git.busy()]).toEqual([false, false]);
  writeFileSync(join(folder, '.git/index.lock'), '');
  expect(git.busy()).toBe(true);
});
