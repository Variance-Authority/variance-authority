/** The one canvas two images are read on, whatever the size of each. */

import { heapOf, loaded, reach } from './judge.js';
import type { DecodedImage } from './mask.js';

/**
 * One size and the same bytes, which most captures are: no policy can mark such
 * a pair and no row of it moved, so nothing past this has to read it.
 */
export function identical(before: DecodedImage, after: DecodedImage): boolean {
  if (before.width !== after.width || before.height !== after.height) return false;
  const { memory, identical: same, __heap_base } = loaded();
  const beforeAt = heapOf(__heap_base);
  const afterAt = beforeAt + before.data.length;
  reach(memory, afterAt + after.data.length);
  const bytes = new Uint8Array(memory.buffer);
  bytes.set(before.data, beforeAt);
  bytes.set(after.data, afterAt);
  return same(beforeAt, afterAt, before.width * before.height) !== 0;
}

/**
 * Copy `image` onto an opaque white canvas, top-left aligned.
 *
 * `pixelmatch` requires equal dimensions and Playwright's own `toHaveScreenshot`
 * simply fails when they differ. Failing is the easy choice and the dishonest
 * one — it lets a layout change score "detected" without measuring anything. So
 * both are padded onto the union box and the padding is reported, which is the
 * more generous treatment: a story that grew by one row differs in that row
 * rather than in its entire area.
 *
 * White because a page's declared canvas is white. Transparent padding would
 * invent a difference wherever the shorter image's own background is opaque,
 * which is every subject.
 */
export function padTo(image: DecodedImage, width: number, height: number): DecodedImage {
  if (image.width === width && image.height === height) return image;

  // Row-major RGBA copy rather than `PNG.bitblt`, because the input here is
  // whatever decoder the caller chose and only `pngjs` produces a `PNG`. Same
  // result: an opaque white canvas with the image at the top left.
  const data = new Uint8Array(width * height * 4).fill(0xff);
  const rowBytes = image.width * 4;
  for (let y = 0; y < image.height; y += 1) {
    data.set(image.data.subarray(y * rowBytes, (y + 1) * rowBytes), y * width * 4);
  }
  return { width, height, data };
}
