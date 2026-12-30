import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { daemonPlaces, type Question } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { answer, claim, questionsAt } from './daemon-files.js';

let cache: string;
let index: string;
let hold: string;
let holder: string;
let questions: string;
let sources: string;
let selections: string;
beforeEach(() => {
  cache = mkdtempSync(join(tmpdir(), 'va-daemon-'));
  index = join(cache, 'source-index.bin');
  ({ hold, questions, sources, selections } = daemonPlaces(index));
  holder = `${hold}.holder`;
});
afterEach(() => { rmSync(cache, { recursive: true, force: true }); });

const asked = (name: string): Question => ({ kind: 'index', name });
const asking = (name: string): Question => ({ kind: 'selection', name });

it('refuses a checkout another daemon keeps, and takes it once that one is gone, whatever files it left', () => {
  const held = claim(index, cache)!;
  expect(claim(index, cache)).toBeUndefined();
  held.release();
  expect(existsSync(hold)).toBe(true);
  const next = claim(index, cache)!;
  expect(next.keep()).toBe('kept');
  next.release();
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
  writeFileSync(join(selections, 'a'), '');
  expect(questionsAt(index)).toHaveLength(3);
  expect(questionsAt(index)).toEqual(expect.arrayContaining([asked('a'), asked('b'), asking('a')]));
  answer(index, asked('a'), true);
  expect(readdirSync(selections)).toEqual(['a']);
  answer(index, asking('a'), true);
  answer(index, asked('b'), false);
  expect(readdirSync(questions).sort()).toEqual(['b']);
  expect(readFileSync(join(questions, 'b'), 'utf8')).not.toBe('');
  // Whoever asked may have given up and taken its question away.
  answer(index, asked('gone'), false);
  answer(index, asked('gone'), true);
  expect(questionsAt(index)).toEqual([asked('b')]);
  held.release();
});

it('stops on a file it cannot read or write, rather than taking it for one that is gone', () => {
  const held = claim(index, cache)!;
  rmSync(holder);
  mkdirSync(holder);
  mkdirSync(join(questions, 'a'));
  expect(() => held.keep()).toThrow();
  expect(() => answer(index, asked('a'), false)).toThrow();
  held.release();
});

it('takes away a question for the changed paths that it cannot write in, so whoever asked reads them itself', () => {
  const target = join(cache, 'target');
  for (const folder of [questions, sources, selections]) mkdirSync(folder, { recursive: true });
  writeFileSync(target, '');
  for (const updated of [true, false]) {
    // No user can write in a directory, and root can in a read-only file.
    mkdirSync(join(selections, '1-1'));
    symlinkSync(target, join(selections, '1-2'));
    answer(index, asking('1-1'), updated, 'paths');
    answer(index, asking('1-2'), updated, 'paths');
    expect(questionsAt(index)).toEqual([]);
  }
  expect(readFileSync(target, 'utf8')).toBe('');
});
