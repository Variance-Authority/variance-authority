import { expect, it } from 'vitest';
import { waits } from '../src/late.js';

const after = (ms: number, value: number): Promise<number> => new Promise((done) => setTimeout(() => done(value), ms));

// Clean, the case takes about 300 ms, so an attempt is stopped near 900 ms. A break that slows the first wait to 1050 ms is stopped before it wakes; its body then asserts the second wait, which fails near 1650 ms, after the next attempt has ended its body and while the runner waits for its assertions.
it('waits twice for one', async () => {
  const { first, second, value } = waits(true);
  await expect(after(first, 1)).resolves.toBe(1);
  await expect(after(second, value)).resolves.toBe(1);
  await after(300, 0);
}, 60_000);
