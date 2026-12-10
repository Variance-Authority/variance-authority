import { expect, it } from 'vitest';
import { judged } from '../src/judged.js';
import { isTwo } from './is-two.js';

// The case judges through a helper beside it, which the record does not probe.
it('judges through a helper', () => {
  expect(typeof judged).toBe('function');
  isTwo(judged(1));
});
