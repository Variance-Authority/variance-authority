import { it } from 'vitest';
import { settle } from '../src/failed.js';

// Runs no assertion, and fails where the run that records it asks it to.
it('settles', () => {
  settle(1);
  if (process.env['PROVES_FIXTURE_FAIL'] === '1') throw new Error('asked to fail');
});
