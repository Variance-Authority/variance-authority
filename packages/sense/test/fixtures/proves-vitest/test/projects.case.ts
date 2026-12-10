import { expect, it } from 'vitest';
import { rate, setUp, unread } from '../src/projects.js';

// Broken, it keeps the second project's copy of the test from starting.
if (process.env['FIXTURE_CHECKS'] !== undefined && !setUp()) throw new Error('not set up');

it('reads the rate', () => {
  setUp();
  unread();
  const read = rate();
  if (process.env['FIXTURE_CHECKS'] !== undefined) expect(read).toBe(7);
});
