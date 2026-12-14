import { aroundEach, describe, expect, it } from 'vitest';
import { less } from '../src/around.js';

describe('inside a hook', () => {
  // The hook's teardown fails on the fourth attempt alone, as state a case keeps across its repeats would: a shared run's closing one, after the clean one and one per break of `less`, and never in a run of its own.
  let attempts = 0;
  aroundEach(async (runTest) => {
    await runTest();
    attempts += 1;
    if (attempts === 4) throw new Error('closed otherwise');
  });

  it('reads left', () => {
    expect(less(1)).toBe(0);
  });
});

it('reads outside it', () => {
  expect(less(2)).toBe(1);
});
