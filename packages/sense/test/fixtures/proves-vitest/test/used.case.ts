import { expect, it } from 'vitest';
import { made } from '../src/made.js';

it('uses what was made before any check reads it', () => {
  // Reads a property of `undefined` once `at` is gone.
  expect(made().at.n).toBe(1);
});

it('checks what was made, then uses it', () => {
  const { at } = made();
  // Rejects it before the line below could crash on it.
  expect(at).toEqual({ n: 1 });
  expect(at.n + 1).toBe(2);
});
