import { strictEqual } from 'node:assert';
import { add, pick, take } from '../src/own';

// A file that retries its tests gets no shared run: each break has a run of its own.
jest.retryTimes(1);

it('checks by expect', () => {
  expect(add(1)).toBe(2);
});

it('crashes on what it reads', () => {
  expect(pick(1).at).toBe(7);
});

it('checks by node:assert', () => {
  strictEqual(take(4), 1);
});
