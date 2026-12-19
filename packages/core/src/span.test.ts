import { describe, expect, it } from 'vitest';
import { spanOf, spanWindow } from './span.js';

describe('spanOf', () => {
  it('reads a count and a unit of hours, days, weeks or months', () => {
    expect(spanOf('2h')).toEqual({ count: 2, unit: 'h' });
    expect(spanOf('14d')).toEqual({ count: 14, unit: 'd' });
    expect(spanOf('2w')).toEqual({ count: 2, unit: 'w' });
    expect(spanOf('1m')).toEqual({ count: 1, unit: 'm' });
  });

  it('reads nothing that is not one: a zero, a leading zero, another unit, a space or a date', () => {
    for (const said of ['0d', '07d', '3y', '30s', '1 d', '2026-11-01', 'main']) expect(spanOf(said)).toBeUndefined();
  });

  it('measures a window of the units the caller takes in milliseconds, and no month', () => {
    expect(spanWindow('2h', ['h', 'd', 'w'])).toBe(7_200_000);
    expect(spanWindow('14d', ['d', 'w'])).toBe(14 * 86_400_000);
    expect(spanWindow('2w', ['d', 'w'])).toBe(14 * 86_400_000);
    expect(spanWindow('2h', ['d', 'w'])).toBeUndefined();
    expect(spanWindow('1m', ['h', 'd', 'w'])).toBeUndefined();
    expect(spanWindow('two hours', ['h'])).toBeUndefined();
  });
});
