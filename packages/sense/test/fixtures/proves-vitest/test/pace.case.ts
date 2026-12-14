import { expect, it } from 'vitest';
import { pace } from '../src/pace.js';

it('waits a moment', async () => {
  await new Promise<void>((done) => pace(done, true));
  expect(true).toBe(true);
}, 500);
