import { describe, expect, it } from 'vitest';
import { spanOf } from './span.js';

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
});
