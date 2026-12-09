import { expect, it } from 'vitest';
import { kept } from '../src/kept.js';

// Only a break sends the source into the file it hands a refusal to.
it('keeps what is given', () => {
  expect(kept(1)).toBe(1);
});
