import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { daemonPlaces, type Question } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { claim, type Claim, giveList, letGo, questionsAt, sayFailed } from './daemon-files.js';

/** Run once, right before the next folder is made. */
let beforeAFolder: (() => void) | undefined;
vi.mock('@variance-authority/sense/source-index', async (original) => {
  const sense = await original<typeof import('@variance-authority/sense/source-index')>();
  return {
    ...sense,
    makeCacheFolder: (...given: Parameters<typeof sense.makeCacheFolder>) => {
      const run = beforeAFolder;
      beforeAFolder = undefined;
      run?.();
      sense.makeCacheFolder(...given);
    },
  };
});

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

/** `claimed` with the checkout taken. */
const taken = (claimed: Claim): Claim => {
  expect(claimed.keep()).toBe('again');
  return claimed;
};

const asked = (name: string): Question => ({ kind: 'index', name });
const asking = (name: string): Question => ({ kind: 'selection', name });

it('refuses a checkout another daemon keeps, and takes it once that one is gone, whatever files it left', () => {
  const held = taken(claim(index, cache));
  expect(claim(index, cache).keep()).toBe('taken');
  held.release();
  expect(existsSync(hold)).toBe(true);
  const next = taken(claim(index, cache));
  expect(next.keep()).toBe('kept');
  next.release();
});

it('writes its files again after the cache is deleted', () => {
  const held = taken(claim(index, cache));
  for (const name of readdirSync(cache)) rmSync(join(cache, name), { recursive: true });
  expect(held.keep()).toBe('again');
  expect(held.keep()).toBe('kept');
  expect(questionsAt(index)).toEqual([]);
  expect(claim(index, cache).keep()).toBe('taken');
  held.release();
});

it('leaves a deleted cache folder deleted, and takes the checkout again once somebody made the folder', () => {
  const at = join(cache, 'kept', 'source-index.bin');
  const held = taken(claim(at, cache));
  rmSync(join(cache, 'kept'), { recursive: true });
  expect(held.keep()).toBe('away');
  expect(existsSync(join(cache, 'kept'))).toBe(false);
  mkdirSync(join(cache, 'kept'));
  expect(held.keep()).toBe('again');
  expect(held.keep()).toBe('kept');
  held.release();
});

it('takes the checkout again once the packages are installed anew over its deleted cache', () => {
  const packages = join(cache, 'node_modules');
  const held = taken(claim(join(packages, '.cache', 'source-index.bin'), cache));
  rmSync(join(packages, '.cache'), { recursive: true });
  expect(held.keep()).toBe('away');
  // Kept beside the new one, so the system cannot give both the same identity.
  renameSync(packages, join(cache, 'old'));
  expect(held.keep()).toBe('away');
  mkdirSync(packages);
  expect(held.keep()).toBe('again');
  held.release();
});

it('makes its deleted cache again at once where that is outside the checkout', () => {
  const root = mkdtempSync(join(tmpdir(), 'va-daemon-root-'));
  try {
    const held = taken(claim(join(cache, 'kept', 'source-index.bin'), root));
    rmSync(join(cache, 'kept'), { recursive: true });
    expect(held.keep()).toBe('again');
    held.release();
  } finally {
    rmSync(root, { recursive: true });
  }
});

it('gives the checkout up to a daemon that took it once the cache was deleted', () => {
  const first = taken(claim(index, cache));
  for (const name of readdirSync(cache)) rmSync(join(cache, name), { recursive: true });
  const second = taken(claim(index, cache));
  writeFileSync(holder, '{"pid":1}');
  expect(first.keep()).toBe('taken');
  first.release();
  expect(claim(index, cache).keep()).toBe('taken');
  second.release();
});

it('says the checkout is gone, and does not make it again', () => {
  const root = join(cache, 'checkout');
  mkdirSync(root);
  const held = taken(claim(join(root, 'cache', 'source-index.bin'), root));
  rmSync(root, { recursive: true });
  expect(held.keep()).toBe('gone');
  held.release();
  expect(existsSync(root)).toBe(false);
});

it.each([
  ['its first claim', false],
  ['a later one', true],
])('leaves a checkout deleted that went while %s was made', (_, later) => {
  const root = join(cache, 'checkout');
  const at = join(root, 'node_modules', '.cache', 'source-index.bin');
  mkdirSync(join(root, 'node_modules', '.cache'), { recursive: true });
  const held = claim(at, root);
  if (later) {
    taken(held);
    rmSync(daemonPlaces(at).questions, { recursive: true });
  }
  beforeAFolder = () => { rmSync(root, { recursive: true }); };
  expect(held.keep()).toBe('gone');
  expect(existsSync(root)).toBe(false);
  held.release();
});

it('waits when only the cache folder went while its files were made', () => {
  const at = join(cache, 'kept', 'source-index.bin');
  mkdirSync(join(cache, 'kept'));
  const held = claim(at, cache);
  beforeAFolder = () => { rmSync(join(cache, 'kept'), { recursive: true }); };
  expect(held.keep()).toBe('away');
  expect(held.keep()).toBe('away');
  expect(existsSync(join(cache, 'kept'))).toBe(false);
  mkdirSync(join(cache, 'kept'));
  expect(held.keep()).toBe('again');
  held.release();
});

it('finds no question in a folder that was deleted, and refuses a file in its place', () => {
  const at = join(cache, 'source-index.bin');
  const held = claim(at, cache);
  taken(held);
  const { questions } = daemonPlaces(at);
  rmSync(questions, { recursive: true });
  expect(questionsAt(at)).toEqual([]);
  writeFileSync(questions, '');
  expect(() => questionsAt(at)).toThrow('ENOTDIR');
  held.release();
  expect(() => claim(at, cache).keep()).toThrow('exists');
});

it('takes an answered question away, and writes in one whose update failed', () => {
  const held = taken(claim(index, cache));
  for (const name of ['a', 'b']) writeFileSync(join(questions, name), '');
  writeFileSync(join(selections, 'a'), '');
  expect(questionsAt(index)).toHaveLength(3);
  expect(questionsAt(index)).toEqual(expect.arrayContaining([asked('a'), asked('b'), asking('a')]));
  letGo(index, asked('a'));
  expect(readdirSync(selections)).toEqual(['a']);
  letGo(index, asking('a'));
  sayFailed(index, asked('b'));
  expect(readdirSync(questions).sort()).toEqual(['b']);
  expect(readFileSync(join(questions, 'b'), 'utf8')).not.toBe('');
  // Whoever asked may have given up and taken its question away.
  sayFailed(index, asked('gone'));
  letGo(index, asked('gone'));
  expect(questionsAt(index)).toEqual([asked('b')]);
  held.release();
});

it('stops on a file it cannot read or write, rather than taking it for one that is gone', () => {
  const held = taken(claim(index, cache));
  rmSync(holder);
  mkdirSync(holder);
  mkdirSync(join(questions, 'a'));
  expect(() => held.keep()).toThrow();
  expect(() => sayFailed(index, asked('a'))).toThrow();
  held.release();
});

it('takes away a question for the changed paths that it cannot write in, so whoever asked reads them itself', () => {
  const target = join(cache, 'target');
  for (const folder of [questions, sources, selections]) mkdirSync(folder, { recursive: true });
  writeFileSync(target, '');
  // No user can write in a directory, and root can in a read-only file.
  mkdirSync(join(selections, '1-1'));
  symlinkSync(target, join(selections, '1-2'));
  giveList(index, asking('1-1'), 'paths');
  giveList(index, asking('1-2'), 'paths');
  expect(questionsAt(index)).toEqual([]);
  expect(readFileSync(target, 'utf8')).toBe('');
});
