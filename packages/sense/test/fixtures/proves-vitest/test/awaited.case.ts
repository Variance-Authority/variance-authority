import { expect, it } from 'vitest';
import { settle } from '../src/awaited.js';

it('expects its timer to settle', async () => {
  await expect(new Promise<void>((done) => settle(done))).resolves.toBeUndefined();
});
