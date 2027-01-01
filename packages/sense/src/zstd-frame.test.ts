import { describe, expect, it } from 'vitest';
import { zstdFrame, zstdUnframed } from './zstd-frame.js';

describe('a zstd frame', () => {
  const bytes = Buffer.alloc(4096, 'a piece ');

  it('unpacks to the bytes it was made of, up to the limit itself', () => {
    expect(zstdUnframed(zstdFrame(bytes, 3))).toEqual(bytes);
    expect(zstdUnframed(zstdFrame(bytes, 3), 4096)).toEqual(bytes);
  });

  it('is nothing one byte past the limit, or when it is damaged', () => {
    expect(zstdUnframed(zstdFrame(bytes, 3), 4095)).toBeUndefined();
    expect(zstdUnframed(zstdFrame(bytes, 3).subarray(0, 12))).toBeUndefined();
  });
});
