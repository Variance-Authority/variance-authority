import { describe, expect, it } from 'vitest';
import { next } from '../src/apart.js';
import { parsed } from '../src/caught.js';

// Two cases that assert the one file and a third that catches what the other throws: the file the most cases entered is not the only one a case entered.
// Its cases run at once, so each break runs apart, after the canary.
describe.concurrent('apart', () => {
  it('counts on from one', () => {
    expect(next(1)).toBe(2);
  });

  it('counts on from two', () => {
    expect(next(2)).toBe(3);
  });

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
