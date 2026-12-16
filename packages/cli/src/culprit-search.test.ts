import { expect, it } from 'vitest';
import { startedFailing, type Tally } from './culprit-search.js';

const FAILED: Tally = { passed: 0, failed: 1 };
const PASSED: Tally = { passed: 1, failed: 0 };

interface Try {
  readonly at: number;
  readonly files: readonly string[];
}

/** The search's end and the places it tried, each tree answering as `tree` says. */
function ended(files: readonly string[], length: number, tree: (file: string, at: number) => Tally, unready: readonly number[] = []) {
  const tried: number[] = [];
  const weights = [0, ...Array.from({ length }, () => 1)];
  const search = startedFailing<Try, ReadonlyMap<string, Tally> | undefined>(files, 0, length, weights, function* (at, group) {
    return yield { at, files: group };
  });
  let step = search.next();
  while (step.done !== true) {
    const { at, files: group } = step.value;
    tried.push(at);
    step = search.next(unready.includes(at) ? undefined : new Map(group.map((file) => [file, tree(file, at)])));
  }
  return { found: step.value, tried };
}

/** Where each file started failing in a line of `length` merges of one weight, and the places tried. */
function search(length: number, from: Readonly<Record<string, number>>, unready: readonly number[] = []) {
  return ended(Object.keys(from), length, (file, at) => (at >= from[file]! ? FAILED : PASSED), unready);
}

it('finds every place of a line in its logarithm of tries', () => {
  for (let first = 1; first <= 64; first += 1) {
    const { found, tried } = search(64, { a: first });
    expect(found).toEqual([{ kind: 'first', files: ['a'], first }]);
    expect(tried.length).toBeLessThanOrEqual(6);
  }
});

it('steps around a tree that cannot be made ready, and answers a range only when it hides the place', () => {
  expect(search(8, { a: 7 }, [4]).found).toEqual([{ kind: 'first', files: ['a'], first: 7 }]);
  expect(search(8, { a: 5 }, [4]).found).toEqual([{ kind: 'between', files: ['a'], after: 3, until: 5 }]);
});

it('searches on for each file where two part', () => {
  expect(search(16, { a: 3, b: 12 }).found).toEqual([{ kind: 'first', files: ['a'], first: 3 }, { kind: 'first', files: ['b'], first: 12 }]);
});

it('sets aside a file that passed and failed on one tree, and searches on for the rest', () => {
  const { found } = ended(['a', 'b'], 4, (file, at) => (file === 'b' ? { passed: 1, failed: 1 } : at >= 3 ? FAILED : PASSED));
  expect(found).toEqual([{ kind: 'mixed', files: ['b'], at: 2 }, { kind: 'first', files: ['a'], first: 3 }]);
});
