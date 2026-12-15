import { describe, expect, it } from 'vitest';
import { left, right } from '../src/pair.js';

// Its cases run at once, so one switch could not tell which of them hit it.
describe.concurrent('pair', () => {
  it('reads left', async () => {
    await new Promise((wake) => setTimeout(wake, 5));
    expect(left(1)).toBe(0);
  });

  it('reads right', async () => {
    await new Promise((wake) => setTimeout(wake, 5));
    expect(right(1)).toBe(2);
  });
});
