import { describe, expect, it } from '@jest/globals';
import { total } from '../src/work';

describe('total', () => {
  // Built as the describe body runs, before any case.
  const sum = total([1, 2, 3]);

  it('adds', () => {
    expect(sum).toBe(6);
  });

  it('adds again', () => {
    expect(total([4])).toBe(4);
  });
});
