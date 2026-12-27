import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { askedPath, daemonAlive, daemonPath } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { answer, claim, keep, questionsAt, release } from './daemon.js';

let cache: string;
let index: string;
beforeEach(() => {
  cache = mkdtempSync(join(tmpdir(), 'va-daemon-'));
  index = join(cache, 'source-index.bin');
});
afterEach(() => { rmSync(cache, { recursive: true, force: true }); });

const LONG_AGO = new Date(Date.now() - 60_000);

it('refuses a checkout a running daemon keeps, and takes one whose daemon died', () => {
  expect(claim(index)).toBe(true);
  expect(claim(index)).toBe(false);
  utimesSync(daemonPath(index), LONG_AGO, LONG_AGO);
  expect(claim(index)).toBe(true);
});

it('keeps saying it runs', () => {
  claim(index);
  utimesSync(daemonPath(index), LONG_AGO, LONG_AGO);
  expect(keep(index, cache)).toBe(true);
  expect(daemonAlive(index)).toBe(true);
});

it('gives the checkout up to a daemon that took it, and leaves its file', () => {
  claim(index);
  writeFileSync(daemonPath(index), '1\n');
  expect(keep(index, cache)).toBe(false);
  release(index);
  expect(readFileSync(daemonPath(index), 'utf8')).toBe('1\n');
});

it('writes its files again after the cache is deleted', () => {
  claim(index);
  rmSync(daemonPath(index));
  rmSync(askedPath(index), { recursive: true });
  expect(keep(index, cache)).toBe('again');
  expect(keep(index, cache)).toBe(true);
  expect(questionsAt(index)).toEqual([]);
  release(index);
  expect(existsSync(daemonPath(index))).toBe(false);
});

it('says the checkout is gone, and does not make it again', () => {
  const root = join(cache, 'checkout');
  const inside = join(root, 'cache', 'source-index.bin');
  claim(inside);
  rmSync(root, { recursive: true });
  expect(keep(inside, root)).toBe('gone');
  expect(existsSync(root)).toBe(false);
});

it('leaves a dead daemon file to the process already taking it away, and takes it once that one died', () => {
  claim(index);
  utimesSync(daemonPath(index), LONG_AGO, LONG_AGO);
  const claimed = `${daemonPath(index)}.${statSync(daemonPath(index)).mtimeMs}`;
  mkdirSync(claimed);
  expect(claim(index)).toBe(false);
  utimesSync(claimed, LONG_AGO, LONG_AGO);
  expect(claim(index)).toBe(false);
  expect(claim(index)).toBe(true);
  expect(existsSync(claimed)).toBe(false);
});

it('takes an answered question away, and renames one whose update failed', () => {
  claim(index);
  for (const name of ['a.ask', 'b.ask', 'ear']) writeFileSync(join(askedPath(index), name), '');
  expect([...questionsAt(index)].sort()).toEqual(['a.ask', 'b.ask']);
  answer(index, 'a.ask', true);
  answer(index, 'b.ask', false);
  expect(readdirSync(askedPath(index)).sort()).toEqual(['b.failed', 'ear']);
  // Whoever asked may have given up and taken its question away.
  answer(index, 'gone.ask', false);
  answer(index, 'gone.ask', true);
  expect(questionsAt(index)).toEqual([]);
});
