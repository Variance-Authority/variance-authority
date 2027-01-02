import { describe, expect, it } from 'vitest';
import { PNG } from 'pngjs';
import { changeImages, compareRasters, comparePngs, diffImage, pngjsDecoder } from '@variance-authority/png';
import type { Raster, RenderIdentity } from '@variance-authority/core/format';
import { keepImage, sharpDecoder } from './index.js';

/**
 * The rule that makes the decoder a speed setting instead of a verdict setting.
 *
 * A run may pick libvips or `pngjs` depending on what a machine can load, and
 * `decoderFor` degrades silently when the native addon is missing. That is only
 * safe while the two produce the *same pixels*: a decoder that differed by one
 * byte would make a subject `changed` on a laptop and `unchanged` in CI, with
 * nothing in either report to say why.
 *
 * So this asserts bytes, not verdicts. Comparing verdicts would pass while both
 * decoders were wrong in the same direction, which is the failure a parity suite
 * exists to catch.
 */

const IDENTITY: RenderIdentity = {
  renderer: 'test',
  engine: 'test@1',
  platform: 'linux/x64',
  deviceScaleFactor: 1,
  fonts: [],
};

function png(width: number, height: number, paint: (x: number, y: number) => [number, number, number, number]): Buffer {
  const image = new PNG({ width, height });
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4;
      const [r, g, b, a] = paint(x, y);
      image.data[at] = r;
      image.data[at + 1] = g;
      image.data[at + 2] = b;
      image.data[at + 3] = a;
    }
  }
  return PNG.sync.write(image);
}

function rasterOf(bytes: Buffer, width: number, height: number): Raster {
  return {
    documentDigest: 'sha256-test' as Raster['documentDigest'],
    identity: IDENTITY,
    width,
    height,
    bytes: bytes.toString('base64'),
    missingFonts: [],
  };
}

const CASES: readonly [string, Buffer][] = [
  ['flat opaque colour', png(16, 16, () => [12, 34, 56, 255])],
  ['a gradient, so every filter type gets exercised', png(64, 48, (x, y) => [x * 3, y * 5, (x + y) % 256, 255])],
  ['partial transparency', png(16, 16, (x) => [200, 100, 50, x * 16])],
  ['fully transparent, where a premultiplying decoder would lose the colour', png(8, 8, () => [255, 0, 0, 0])],
  ['one pixel', png(1, 1, () => [1, 2, 3, 4])],
];

describe('sharp and pngjs decode identically', () => {
  it.each(CASES)('%s', async (_name, bytes) => {
    const [fast, portable] = await Promise.all([
      sharpDecoder.decode(bytes),
      pngjsDecoder.decode(bytes),
    ]);

    expect(fast.width).toBe(portable.width);
    expect(fast.height).toBe(portable.height);
    expect(Buffer.from(fast.data).equals(Buffer.from(portable.data))).toBe(true);
  });

  it.each(CASES)('%s, kept as a WebP', async (_name, bytes) => {
    // A kept baseline is a lossless WebP. libvips reads it with its own libwebp
    // and pngjsDecoder with libwebp as WebAssembly, so the two must agree byte
    // for byte, and both see the capture: a fully transparent pixel stays
    // transparent, and the colour under it is not kept.
    const kept = await keepImage(bytes);
    const [fast, portable, capture] = await Promise.all([
      sharpDecoder.decode(kept),
      pngjsDecoder.decode(kept),
      pngjsDecoder.decode(bytes),
    ]);

    expect({ width: fast.width, height: fast.height }).toEqual({ width: capture.width, height: capture.height });
    expect(Buffer.from(fast.data).equals(Buffer.from(portable.data))).toBe(true);
    expect(seen(fast.data)).toEqual(seen(capture.data));
  });

  it('reaches the same comparison, including the mask', async () => {
    // The bytes agreeing is the load-bearing claim; this checks it survives the
    // whole path, because a decoder could also disagree about `width` and stay
    // byte-identical on a square image.
    const before = png(40, 24, (x, y) => [x * 2, y * 2, 0, 255]);
    const after = png(40, 24, (x, y) => (x > 30 && y > 10 ? [255, 0, 0, 255] : [x * 2, y * 2, 0, 255]));

    const [fast, portable] = await Promise.all([
      compareRasters(rasterOf(before, 40, 24), rasterOf(after, 40, 24), { decoder: sharpDecoder }),
      compareRasters(rasterOf(before, 40, 24), rasterOf(after, 40, 24), { decoder: pngjsDecoder }),
    ]);

    expect(fast.changed).toEqual(portable.changed);
    expect(fast.mask.changed).toBe(portable.mask.changed);
    expect(Buffer.from(fast.mask.data).equals(Buffer.from(portable.mask.data))).toBe(true);
    // And the same answer the synchronous entry point gives, so the sync and
    // async paths cannot drift apart.
    expect(fast.changed).toEqual(comparePngs(before, after).changed);
  });

  it('pads a size mismatch the same way, rather than refusing it', async () => {
    // `padTo` was rewritten off `PNG.bitblt` onto a raw row copy so it could take
    // any decoder's output. This is the case that rewrite could have broken.
    const small = rasterOf(png(20, 10, () => [0, 0, 0, 255]), 20, 10);
    const large = rasterOf(png(30, 10, () => [0, 0, 0, 255]), 30, 10);

    const [fast, portable] = await Promise.all([
      compareRasters(small, large, { decoder: sharpDecoder }),
      compareRasters(small, large, { decoder: pngjsDecoder }),
    ]);

    expect(fast.dimensionsChanged).toBe(true);
    expect(fast.width).toBe(30);
    expect(fast.changed).toEqual(portable.changed);
    expect(Buffer.from(fast.mask.data).equals(Buffer.from(portable.mask.data))).toBe(true);
  });
});

describe('sharp and pngjs write the same pixels', () => {
  it.each(CASES)('%s', async (_name, bytes) => {
    const image = await pngjsDecoder.decode(bytes);
    const [fast, portable] = await Promise.all([sharpDecoder.encode(image), pngjsDecoder.encode(image)]);

    for (const written of [fast, portable]) {
      const back = PNG.sync.read(written);
      expect({ width: back.width, height: back.height }).toEqual({ width: image.width, height: image.height });
      expect(back.data.equals(Buffer.from(image.data))).toBe(true);
    }
  });

  it('in the difference and the cut of a changed pair', async () => {
    const before = await pngjsDecoder.decode(png(400, 120, (x, y) => [x % 256, y * 2, 90, 255]));
    const after = await pngjsDecoder.decode(
      png(400, 120, (x, y) => (x > 200 && x < 240 && y > 50 && y < 70 ? [255, 0, 0, 255] : [x % 256, y * 2, 90, 255])),
    );
    const regions = [{ x: 201, y: 51, width: 39, height: 19, pixels: 741, density: 1 }];
    const drawn = (encoder: typeof sharpDecoder) =>
      changeImages(before, after, regions, undefined, { subject: 'Button' }, undefined, encoder);
    const [fast, portable] = await Promise.all([drawn(sharpDecoder), drawn(pngjsDecoder)]);

    expect(PNG.sync.read(fast.diff).data.equals(PNG.sync.read(portable.diff).data)).toBe(true);
    expect(PNG.sync.read(fast.change!).data.equals(PNG.sync.read(portable.change!).data)).toBe(true);
    // The encoder handed in is the one that wrote them.
    expect(fast.diff.equals(await sharpDecoder.encode(PNG.sync.read(fast.diff)))).toBe(true);
    expect(fast.change!.equals(await sharpDecoder.encode(PNG.sync.read(fast.change!)))).toBe(true);
  });

  it('in the difference image asked for on its own', async () => {
    const before = png(40, 20, () => [0, 0, 0, 255]);
    const after = png(40, 20, (x) => (x > 20 ? [255, 0, 0, 255] : [0, 0, 0, 255]));
    const [fast, portable] = await Promise.all([
      diffImage(before, after, undefined, sharpDecoder),
      diffImage(before, after, undefined, pngjsDecoder),
    ]);

    expect(PNG.sync.read(fast).data.equals(PNG.sync.read(portable).data)).toBe(true);
    expect(fast.equals(await sharpDecoder.encode(PNG.sync.read(fast)))).toBe(true);
    expect(fast.equals(portable)).toBe(false);
  });

  it('writes a picture larger than sharp accepts by default', async () => {
    // A difference is as wide as the wider page and as tall as the taller, so it
    // can pass sharp's 268,402,689 pixels when neither page does.
    const side = 16_384;
    const written = await sharpDecoder.encode({ width: side, height: side, data: Buffer.alloc(side * side * 4) });

    expect([written.readUInt32BE(16), written.readUInt32BE(20)]).toEqual([side, side]);
  });
});

/** The pixels a comparison sees: a fully transparent pixel is transparent, whatever colour it hides. */
function seen(data: Uint8Array): number[] {
  const pixels = [...data];
  for (let at = 0; at < pixels.length; at += 4) if (pixels[at + 3] === 0) pixels.fill(0, at, at + 3);
  return pixels;
}
