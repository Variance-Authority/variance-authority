import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { gitIgnoresAll, gitState } from './index-daemon.js';

let root: string;
const git = (...args: string[]): void => { execFileSync('git', ['-C', root, '-c', 'user.name=a', '-c', 'user.email=a@a', ...args], { stdio: 'ignore' }); };

beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'variance-git-state-')); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); });

it('hears git move by a stage, a switch and a rule, and not by an edit', async () => {
  git('init', '-b', 'main');
  writeFileSync(join(root, 'a.ts'), 'export const a = 1;\n');
  const moves = {
    edit: () => writeFileSync(join(root, 'a.ts'), 'export const a = 2;\n'),
    add: () => git('add', '.'),
    commit: () => git('commit', '-m', 'one'),
    switch: () => git('switch', '-c', 'other'),
    exclude: () => writeFileSync(join(root, '.git/info/exclude'), 'out/\n# another length\n'),
  };
  const heard: string[] = [];
  for (const [name, move] of Object.entries(moves)) {
    const before = (await gitState(root))!;
    expect(before.moved()).toBe(false);
    move();
    if (before.moved()) heard.push(name);
  }
  expect(heard).toEqual(['add', 'commit', 'switch', 'exclude']);
});

it('knows one folder of a repository from the whole of it', async () => {
  git('init', '-b', 'main');
  mkdirSync(join(root, 'part'));
  expect([(await gitState(root))!.partial, (await gitState(join(root, 'part')))!.partial]).toEqual([false, true]);
});

it('has no git state outside a repository', async () => {
  expect(await gitState(root)).toBeUndefined();
});

it('is busy while git holds a lock', async () => {
  git('init', '-b', 'main');
  const state = (await gitState(root))!;
  expect(state.busy()).toBe(false);
  writeFileSync(join(root, '.git/index.lock'), '');
  expect(state.busy()).toBe(true);
});

it('says git ignores a set of paths only when it ignores every one, and never for a tracked file', async () => {
  git('init', '-b', 'main');
  for (const name of ['.gitignore', 'kept.log', 'one.log', 'two.log', 'a.ts']) writeFileSync(join(root, name), '*.log\n');
  git('add', '-f', '.gitignore', 'kept.log');
  expect(await gitIgnoresAll(root, ['one.log', 'two.log'])).toBe(true);
  expect(await gitIgnoresAll(root, ['one.log', 'a.ts'])).toBe(false);
  expect(await gitIgnoresAll(root, ['one.log', 'kept.log'])).toBe(false);
});
