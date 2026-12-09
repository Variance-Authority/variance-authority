import { expect, it } from 'vitest';
import { made } from '../src/made.js';
import { read } from '../src/read.js';

// What one source file makes, another reads before the case's assertion.
it('reads what was made', () => {
  expect(read(made())).toBe(1);
});
