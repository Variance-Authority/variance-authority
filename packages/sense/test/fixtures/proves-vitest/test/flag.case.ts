import { expect, it } from 'vitest';
import { doubled, on } from '../src/flag.js';

// Reads a value the module set as it loaded, and a function that reads it.
it('reads the flag the module set', () => {
  expect(on).toBe(2);
  expect(doubled()).toBe(4);
});
