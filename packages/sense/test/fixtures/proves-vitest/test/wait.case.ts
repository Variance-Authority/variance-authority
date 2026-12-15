import { expect, it } from 'vitest';
import { settle, twice } from '../src/wait.js';

it('waits for its timer', async () => {
  await new Promise<void>((done) => settle(done));
  expect(true).toBe(true);
}, 60_000);

it('doubles a number', () => {
  expect(twice(2)).toBe(4);
});
