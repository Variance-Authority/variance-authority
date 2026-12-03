import { describe, expect, it } from 'vitest';
import { EXTREME } from './extreme-policy.js';

describe('EXTREME.leftOut', () => {
  it('judges a test that ends clean in every unbroken run, and leaves out one that stops in all, in some, or in a run that leaves no record', () => {
    expect(EXTREME.leftOut([false, false, false], 0)).toBeUndefined();
    expect(EXTREME.leftOut([true, true], 1)).toBe('it stops with nothing broken (exit 1)');
    expect(EXTREME.leftOut([false, true, true], 1)).toMatch(/^it stops in 2 of 3 unbroken runs at once, so a break it stops on cannot be told from runs that collide/);
    expect(EXTREME.leftOut([false, undefined], 0)).toBe('the command leaves no record of how it ended');
  });
});
