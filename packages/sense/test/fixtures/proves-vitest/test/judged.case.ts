import { expect, it } from 'vitest';
import { judged } from '../src/judged.js';

// The case asserts once on something its break leaves alone, and judges what the function returns with a plain throw
// of its own, not an assertion library's.
it('judges by throwing', () => {
  expect(typeof judged).toBe('function');
  if (judged(1) !== 2) throw new Error('judged wrongly');
});
