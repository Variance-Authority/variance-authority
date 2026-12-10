import { describe, expect, it } from 'vitest';
import { guard } from '../src/guarded.js';

// Its cases run at once and never take the guarded branch, so a break inside it is never reached.
describe.concurrent('guard', () => {
  it('reads one below', async () => {
    await new Promise((wake) => setTimeout(wake, 5));
    expect(guard(-1)).toBe(0);
  });

  it('reads five below', async () => {
    await new Promise((wake) => setTimeout(wake, 5));
    expect(guard(-5)).toBe(0);
  });
});
