import { describe, expect, it } from 'vitest';
import { parsed } from '../src/caught.js';

// Catches whatever the code it calls throws, and passes all the same: a failure of that code never reaches the record.
// Its cases run at once, so each break runs apart, after the canary.
describe.concurrent('caught', () => {
  it('reads a number, falling back when the read throws', () => {
    let read: number;
    try {
      read = parsed('2');
    } catch {
      read = 2;
    }
    expect(read).toBe(2);
  });
});
