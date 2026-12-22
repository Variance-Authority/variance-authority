import { test } from '../src/recorded.js';

// Runs between the two cases of `cart.spec.ts`, and stops the run there when the
// environment asks it to and `--max-failures` is 1.
test('stops the run', () => {
  if (process.env['FIXTURE_FAIL'] !== undefined) throw new Error('asked to fail');
});
