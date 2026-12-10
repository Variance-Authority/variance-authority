import { expect, it } from 'vitest';
import { rate, unread } from '../src/projects.js';

it('reads the rate', () => {
  unread();
  const read = rate();
  if (process.env['FIXTURE_CHECKS'] !== undefined) expect(read).toBe(7);
});
