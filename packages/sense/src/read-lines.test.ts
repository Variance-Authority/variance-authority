import { describe, expect, it } from 'vitest';
import { linesOf } from './read.js';

describe('the line of an offset in a file read', () => {
  it('is 1-based, a newline belongs to the line it ends, and the next line starts after it', () => {
    const line = linesOf('ab\ncd\n\nef');

    expect([0, 2, 3, 5, 6, 7, 9].map(line)).toEqual([1, 1, 2, 2, 3, 4, 4]);
  });
});
