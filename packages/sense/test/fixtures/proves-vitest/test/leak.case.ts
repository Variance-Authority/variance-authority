import { expect, it } from 'vitest';
import { remember, twice } from '../src/leak.js';

// Passes once per module load: a second attempt in the same worker finds the first one's call remembered.
it('remembers its first call and doubles without reading it', () => {
  expect(remember(1)).toBe(1);
  twice(2);
});
