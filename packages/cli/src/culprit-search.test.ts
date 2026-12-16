import { expect, it } from 'vitest';
import { startedFailing, type Tally } from './culprit-search.js';

const FAILED: Tally = { passed: 0, failed: 1 };
const PASSED: Tally = { passed: 1, failed: 0 };

/** Where each file started failing in a line of `length` merges of one weight, and the places tried. */
async function search(length: number, from: Readonly<Record<string, number>>, unready: readonly number[] = []) {
  const tried: number[] = [];
  const found = await startedFailing(Object.keys(from), 0, length, [0, ...Array.from({ length }, () => 1)], async (at, files) => {
    tried.push(at);
    return unready.includes(at) ? undefined : new Map(files.map((file) => [file, at >= from[file]! ? FAILED : PASSED]));
  });
  return { found, tried };
}

it('finds every place of a line in its logarithm of tries', async () => {
  for (let first = 1; first <= 64; first += 1) {
    const { found, tried } = await search(64, { a: first });
    expect(found).toEqual([{ kind: 'first', files: ['a'], first }]);
    expect(tried.length).toBeLessThanOrEqual(6);
  }
});

it('steps around a tree that cannot be made ready, and answers a range only when it hides the place', async () => {
  expect((await search(8, { a: 7 }, [4])).found).toEqual([{ kind: 'first', files: ['a'], first: 7 }]);
  expect((await search(8, { a: 5 }, [4])).found).toEqual([{ kind: 'between', files: ['a'], after: 3, until: 5 }]);
});

it('searches on for each file where two part', async () => {
  expect((await search(16, { a: 3, b: 12 })).found).toEqual([{ kind: 'first', files: ['a'], first: 3 }, { kind: 'first', files: ['b'], first: 12 }]);
});

it('sets aside a file that passed and failed on one tree, and searches on for the rest', async () => {
  const found = await startedFailing(['a', 'b'], 0, 4, [0, 1, 1, 1, 1], async (at, files) =>
    new Map(files.map((file) => [file, file === 'b' ? { passed: 1, failed: 1 } : at >= 3 ? FAILED : PASSED])));
  expect(found).toEqual([{ kind: 'mixed', files: ['b'], at: 2 }, { kind: 'first', files: ['a'], first: 3 }]);
});
