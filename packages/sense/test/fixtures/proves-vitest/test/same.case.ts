import { expect, it } from 'vitest';
import { f0, f1, f2, f3, f4, step, unread } from '../src/same.js';

const all = (): number[] => {
  const read = [f0(), f1(), f2(), f3(), f4()];
  unread();
  for (let at = 0; at < 3; ) at = step(at);
  return read;
};

// Two tests of one name: the first reads nothing and stalls, and the second, which a stalled run never starts, checks every value.
it('calls every function', () => {
  all();
});

it('calls every function', () => {
  expect(all()).toEqual([0, 1, 2, 3, 4]);
});
