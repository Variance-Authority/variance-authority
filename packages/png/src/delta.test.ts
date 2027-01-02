import { describe, expect, it } from 'vitest';
import { SEVERITY_LEVELS, STRICT_POLICY } from '@variance-authority/raster';
import { colorDelta, limitOf } from './delta.js';
import { judgeRows } from './judge.js';

/**
 * The colour distance is written twice: here for the alignment, in Rust for the
 * judge. Thresholds set on either side of each pair's distance, as this file
 * computes it, tell the two apart at the last bits of a double.
 */
describe('the distance between two colours', () => {
  it('is the same to the alignment and to the judge, opaque or translucent', () => {
    const pixels = 400;
    const before = noise(pixels, 1);
    const after = noise(pixels, 2);

    for (let at = 0; at < pixels; at += 1) {
      const size = Math.abs(colorDelta(before, after, at * 4, at * 4));
      const threshold = Math.sqrt(size / 35215);
      const policies = [threshold * (1 - 1e-12), threshold * (1 + 1e-12)].map((each) => ({
        ...STRICT_POLICY,
        threshold: each,
      }));
      // The one pixel is a strip of its own, so the counts are its verdict, at its own place on the canvas.
      const { changed, mask } = judgeRows(
        { width: pixels, height: 1, data: before },
        { width: pixels, height: 1, data: after },
        [{ from: at, to: at + 1, source: [0] }],
        policies,
        { mask: 0 },
      );

      expect(changed).toEqual([1, 0]);
      expect(mask![at]).toBe(Math.max(1, SEVERITY_LEVELS.filter((level) => size > limitOf(level)).length));
    }
  });
});

/** Repeatable colours, half of them opaque. */
function noise(pixels: number, seed: number): Uint8Array {
  let state = seed * 2654435761;
  return Uint8Array.from({ length: pixels * 4 }, (_, at) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const byte = state >>> 24;
    return at % 4 === 3 && byte < 128 ? 255 : byte;
  });
}
