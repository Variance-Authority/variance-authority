import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { daemonPlaces } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { answer, claim, questionsAt, worktreeAnswer, worktreePending, worktreeQuestionsAt } from './daemon-files.js';

let cache: string;
let index: string;
let hold: string;
let holder: string;
let questions: string;
let worktrees: string;
beforeEach(() => {
  cache = mkdtempSync(join(tmpdir(), 'va-daemon-'));
  index = join(cache, 'source-index.bin');
  ({ hold, questions, worktrees } = daemonPlaces(index));
  holder = `${hold}.holder`;
});
afterEach(() => { rmSync(cache, { recursive: true, force: true }); });

it('refuses a checkout another daemon keeps, and takes it once that one is gone, whatever files it left', () => {
  const held = claim(index, cache)!;
  expect(claim(index, cache)).toBeUndefined();
  held.release();
  expect(existsSync(hold)).toBe(true);
  const next = claim(index, cache)!;
  expect(next.keep()).toBe('kept');
  next.release();
});

it('can keep the source index with no usable capture mailbox', () => {
  writeFileSync(worktrees, '');
  const held = claim(index, cache)!;
  try {
    expect(held.keep()).toBe('kept');
  } finally {
    held.release();
  }
});

it('can poll a missing capture mailbox without hiding a missing source mailbox', () => {
  expect(worktreeQuestionsAt(index)).toEqual([]);
  expect(() => questionsAt(index)).toThrow();
});

it('writes its files again after the cache is deleted', () => {
  const held = claim(index, cache)!;
  for (const name of readdirSync(cache)) rmSync(join(cache, name), { recursive: true });
  expect(held.keep()).toBe('again');
  expect(held.keep()).toBe('kept');
  expect(questionsAt(index)).toEqual([]);
  expect(claim(index, cache)).toBeUndefined();
  held.release();
});

it('gives the checkout up to a daemon that took it once the cache was deleted', () => {
  const first = claim(index, cache)!;
  for (const name of readdirSync(cache)) rmSync(join(cache, name), { recursive: true });
  const second = claim(index, cache)!;
  writeFileSync(holder, '{"pid":1}');
  expect(first.keep()).toBe('taken');
  first.release();
  expect(claim(index, cache)).toBeUndefined();
  second.release();
});

it('says the checkout is gone, and does not make it again', () => {
  const root = join(cache, 'checkout');
  const held = claim(join(root, 'cache', 'source-index.bin'), root)!;
  rmSync(root, { recursive: true });
  expect(held.keep()).toBe('gone');
  held.release();
  expect(existsSync(root)).toBe(false);
});

it('takes an answered question away, and writes in one whose update failed', () => {
  const held = claim(index, cache)!;
  for (const name of ['a', 'b']) writeFileSync(join(questions, name), '');
  expect([...questionsAt(index)].sort()).toEqual(['a', 'b']);
  answer(index, 'a', true);
  answer(index, 'b', false);
  expect(readdirSync(questions).sort()).toEqual(['b']);
  expect(readFileSync(join(questions, 'b'), 'utf8')).not.toBe('');
  // Whoever asked may have given up and taken its question away.
  answer(index, 'gone', false);
  answer(index, 'gone', true);
  expect(questionsAt(index)).toEqual(['b']);
  held.release();
});

it('stops on a file it cannot read or write, rather than taking it for one that is gone', () => {
  const held = claim(index, cache)!;
  rmSync(holder);
  mkdirSync(holder);
  mkdirSync(join(questions, 'a'));
  expect(() => held.keep()).toThrow();
  expect(() => answer(index, 'a', false)).toThrow();
  held.release();
});

it.skipIf(process.platform === 'win32')('answers the original worktree question once without following a link or recreating a cancelled question', () => {
  const held = claim(index, cache)!;
  mkdirSync(worktrees);
  const question = 'Abc123';
  const file = join(worktrees, question);
  const target = join(cache, 'unrelated');
  const prepared = { marker: 'same-git-view', store: 'prepared-worktree-Xyz456', tree: 'captured-tree' };
  try {
    writeFileSync(file, '');
    expect(worktreePending(index, question)).toBe(true);
    worktreeAnswer(index, question, prepared);
    worktreeAnswer(index, question, undefined);
    expect(worktreePending(index, question)).toBe(false);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ marker: prepared.marker, capture: prepared.store, tree: prepared.tree });
    rmSync(file);
    expect(worktreePending(index, question)).toBe(false);
    worktreeAnswer(index, question, prepared);
    expect(existsSync(file)).toBe(false);
    writeFileSync(target, '');
    symlinkSync(target, file);
    expect(worktreePending(index, question)).toBe(false);
    expect(worktreePending(index, '../unrelated')).toBe(false);
    expect(worktreePending(index, 'invalid\0name')).toBe(false);
    worktreeAnswer(index, question, prepared);
    worktreeAnswer(index, '../unrelated', prepared);
    expect(readFileSync(target, 'utf8')).toBe('');
  } finally {
    held.release();
  }
});
