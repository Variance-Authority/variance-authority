import { expect, it } from 'vitest';
import { go } from '../src/joined.js';

it('reads the larger', () => {
  expect(go(1, 2)).toBe(2);
});
