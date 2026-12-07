import { expect, it } from 'vitest';
import { label, step } from '../src/loop.js';

it('counts to three by steps', () => {
  let at = 0;
  while (at < 3) at = step(at) || at;
  expect(at).toBe(3);
});

it('labels a number', () => {
  expect(label(1)).toBe('#1');
});
