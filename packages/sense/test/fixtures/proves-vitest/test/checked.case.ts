import { describe, expect, it } from 'vitest';
import { checked } from '../src/checked.js';

// Asserts that the code it calls throws, with no message: whatever the code throws passes it, a break that stops the throw fails it.
// Its cases run at once, so each break runs apart, after the canary.
describe.concurrent('checked', () => {
  it('throws on a negative', () => {
    expect(() => checked(-1)).toThrow();
  });
});
