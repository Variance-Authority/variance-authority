import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { daemonPlaces } from '@variance-authority/sense/source-index';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { answer, claim, questionsAt } from './daemon-files.js';

let cache: string;
let index: string;
let heartbeat: string;
let questions: string;
beforeEach(() => {
  cache = mkdtempSync(join(tmpdir(), 'va-daemon-'));
  index = join(cache, 'source-index.bin');
  ({ heartbeat, questions } = daemonPlaces(index));
});
afterEach(() => { rmSync(cache, { recursive: true, force: true }); });

const LONG_AGO = new Date(Date.now() - 60_000);

it('refuses a checkout another daemon keeps, however long ago that one last said so', () => {
  const held = claim(index, cache)!;
  utimesSync(heartbeat, LONG_AGO, LONG_AGO);
  expect(claim(index, cache)).toBeUndefined();
  held.release();
  expect(existsSync(heartbeat)).toBe(false);
  claim(index, cache)!.release();
});

it('takes a checkout whose daemon died, whatever files it left', () => {
  writeFileSync(heartbeat, '1\n');
  const held = claim(index, cache)!;
  expect(held.keep()).toBe('kept');
  held.release();
});

it('keeps saying it runs', () => {
  const held = claim(index, cache)!;
  utimesSync(heartbeat, LONG_AGO, LONG_AGO);
  expect(held.keep()).toBe('kept');
  expect(statSync(heartbeat).mtimeMs).toBeGreaterThan(LONG_AGO.getTime() + 30_000);
  held.release();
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

it('gives the checkout up to a daemon that took it once the cache was deleted, and leaves its file', () => {
  const first = claim(index, cache)!;
  for (const name of readdirSync(cache)) rmSync(join(cache, name), { recursive: true });
  const second = claim(index, cache)!;
  writeFileSync(heartbeat, '1\n');
  expect(first.keep()).toBe('taken');
  first.release();
  expect(readFileSync(heartbeat, 'utf8')).toBe('1\n');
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
  for (const name of ['a.ask', 'b.ask', 'ear']) writeFileSync(join(questions, name), '');
  expect([...questionsAt(index)].sort()).toEqual(['a.ask', 'b.ask']);
  answer(index, 'a.ask', true);
  answer(index, 'b.ask', false);
  expect(readdirSync(questions).sort()).toEqual(['b.ask', 'ear']);
  expect(readFileSync(join(questions, 'b.ask'), 'utf8')).not.toBe('');
  // Whoever asked may have given up and taken its question away.
  answer(index, 'gone.ask', false);
  answer(index, 'gone.ask', true);
  expect(questionsAt(index)).toEqual(['b.ask']);
  held.release();
});

it('stops on a file it cannot read or write, rather than taking it for one that is gone', () => {
  const held = claim(index, cache)!;
  rmSync(heartbeat);
  mkdirSync(heartbeat);
  mkdirSync(join(questions, 'a.ask'));
  expect(() => held.keep()).toThrow();
  expect(() => answer(index, 'a.ask', false)).toThrow();
  expect(() => held.release()).toThrow();
  rmSync(heartbeat, { recursive: true });
  held.release();
});
