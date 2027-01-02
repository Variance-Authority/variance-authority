import { PNG } from 'pngjs';
import { describe, expect, it, vi } from 'vitest';
import { isolateRegions } from '@variance-authority/core/attribute';
import type { Raster } from '@variance-authority/core/format';
import { DEFAULT_POLICY, SEVERITY_LEVELS, STRICT_POLICY } from '@variance-authority/raster';
import { alignRows } from './align.js';
import { changeImages } from './change.js';
import { comparePngs, compareRasters, type ComparedPixels } from './compare.js';
import { comparePixels } from './index.js';

// The real pairing, counted: the report must not pair the rows again.
vi.mock('./align.js', async (actual) => {
  const module = await actual<typeof import('./align.js')>();
  return { ...module, alignRows: vi.fn(module.alignRows) };
});

/**
 * Comparison, on images built pixel by pixel rather than rendered.
 *
 * Nothing here needs a browser, which is the point: the arithmetic that decides
 * whether two images differ is separable from the machinery that produced them,
 * and a synthetic image is the only kind whose expected answer is known exactly.
 */

function png(
  width: number,
  height: number,
  paint: (x: number, y: number) => readonly [number, number, number],
): Buffer {
  const image = new PNG({ width, height });
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b] = paint(x, y);
      const index = (y * width + x) * 4;
      image.data[index] = r;
      image.data[index + 1] = g;
      image.data[index + 2] = b;
      image.data[index + 3] = 255;
    }
  }
  return PNG.sync.write(image);
}

const WHITE = () => [255, 255, 255] as const;

describe('comparing two rasters', () => {
  it('compares decoded pixels through the public entrypoint', () => {
    const comparison = comparePixels(
      { width: 1, height: 1, data: Buffer.from([255, 255, 255, 255]) },
      { width: 1, height: 1, data: Buffer.from([0, 0, 0, 255]) },
    );

    expect(comparison.changed[DEFAULT_POLICY.id]).toBe(1);
    expect(comparison.mask.changed).toBe(1);
  });

  it('reports nothing for two identical images', () => {
    const image = png(20, 20, WHITE);
    const comparison = comparePngs(image, image);

    expect(comparison.changed[DEFAULT_POLICY.id]).toBe(0);
    expect(comparison.mask.changed).toBe(0);
    expect(comparison.dimensionsChanged).toBe(false);
  });

  it('produces a mask whose set pixels are exactly the ones that differ', () => {
    // The mask is the artifact everything downstream computes on, so it has to
    // be positionally exact rather than merely correct in aggregate.
    const before = png(20, 20, WHITE);
    const after = png(20, 20, (x, y) =>
      x >= 5 && x < 10 && y >= 5 && y < 10 ? [0, 0, 0] : [255, 255, 255],
    );

    const comparison = comparePngs(before, after);

    expect(comparison.changed[DEFAULT_POLICY.id]).toBe(25);
    expect(comparison.mask.changed).toBe(25);

    const regions = isolateRegions(comparison.mask, { cell: 1 }).regions;
    expect(regions).toEqual([{ x: 5, y: 5, width: 5, height: 5, pixels: 25, density: 1, grade: SEVERITY_LEVELS.length }]);
  });

  it('reports both a forgiving and an exact policy', () => {
    // Quoting one threshold is the most common way to lie with a pixel
    // measurement. A change under the default's tolerance is invisible to it and
    // plainly there at `0`.
    const before = png(10, 10, () => [255, 255, 255]);
    const after = png(10, 10, () => [253, 255, 255]);

    const comparison = comparePngs(before, after);

    expect(comparison.changed[DEFAULT_POLICY.id]).toBe(0);
    expect(comparison.changed[STRICT_POLICY.id]).toBe(100);
  });

  it.each([
    // Every border on tribunal's review page, and its brand accent: the two
    // token edits that went green at `threshold: 0.1`, which forgives a pixel up
    // to a tenth of the largest difference the YIQ metric measures.
    ['a line token', [0x2f, 0x34, 0x37], [0x3a, 0x40, 0x43]],
    ['an accent token', [0xff, 0x4a, 0x19], [0xff, 0x6a, 0x19]],
  ] as const)('counts every pixel of %s edit under the default policy', (_, from, to) => {
    const comparison = comparePngs(png(10, 10, () => from), png(10, 10, () => to));

    expect(comparison.changed[DEFAULT_POLICY.id]).toBe(100);
  });

  it('forgives the one-level wobble a reused page paints when nothing changed', () => {
    // Journal 0010's remount rounds, re-run with the default's threshold at `0`:
    // 18–25 pixels across fifteen stories that antialiasing detection did not
    // explain, none further than one level per channel. This is the furthest
    // such a pixel can be in `pixelmatch`'s metric.
    const before = png(10, 10, () => [128, 128, 128]);
    const after = png(10, 10, () => [129, 127, 127]);

    const comparison = comparePngs(before, after);

    expect(comparison.changed[DEFAULT_POLICY.id]).toBe(0);
    expect(comparison.changed[STRICT_POLICY.id]).toBe(100);
  });

  it('pads a resized subject onto the union box instead of failing', () => {
    // Playwright's own `toHaveScreenshot` fails outright on a size mismatch,
    // which lets a layout change score "detected" without measuring anything.
    const before = png(20, 20, WHITE);
    const after = png(20, 30, WHITE);

    const comparison = comparePngs(before, after);

    expect(comparison.dimensionsChanged).toBe(true);
    expect(comparison.height).toBe(30);
    // Padded with white — the page's declared canvas — so a subject that grew by
    // ten rows of background differs in nothing.
    expect(comparison.changed[DEFAULT_POLICY.id]).toBe(0);
  });

  it('refuses to return a mask from a policy it was not asked to count', () => {
    // Otherwise the counts and the regions beside them describe two different
    // comparisons, and the report reads as one.
    const image = png(4, 4, WHITE);

    expect(() =>
      comparePngs(image, image, { policies: [DEFAULT_POLICY], isolateWith: STRICT_POLICY }),
    ).toThrow(/was not among the compared policies/);
  });
});

describe('the pixels a comparison hands on', () => {
  // Three rows go in at the top, so the rest moved: the case where the report
  // would otherwise decode both sides and align them a second time.
  const before = png(16, 12, (x, y) => (y === 4 ? [0, 0, 0] : [255, 255, 255]));
  const after = png(16, 15, (x, y) => (y < 3 ? [200, 30, 30] : y === 7 ? [0, 0, 0] : [255, 255, 255]));
  const raster = (bytes: Buffer, height: number) => ({ bytes: bytes.toString('base64'), width: 16, height }) as Raster;

  it('decodes and pairs each side once, and gives the report what it decoded and how the rows paired', async () => {
    vi.mocked(alignRows).mockClear();
    let decoded = 0;
    const decoder = {
      decode: async (bytes: Buffer) => {
        decoded += 1;
        return PNG.sync.read(bytes);
      },
    };
    let kept: ComparedPixels | undefined;
    const comparison = await compareRasters(raster(before, 12), raster(after, 15), {
      decoder,
      keep: (pixels) => {
        kept = pixels;
      },
    });

    const reusedImages = await changeImages(kept!.before, kept!.after, isolateRegions(comparison.mask).regions, undefined, {}, kept!.aligned);
    expect(decoded).toBe(2);
    expect(vi.mocked(alignRows)).toHaveBeenCalledTimes(1);
    expect(reusedImages.diff.length).toBeGreaterThan(0);
    expect([kept?.before.height, kept?.after.height]).toEqual([12, 15]);
    expect(kept?.aligned?.inserted).toEqual(comparison.alignment?.inserted);

    // What the report draws from the handed-on pixels is what it drew deciding
    // them itself.
    const regions = isolateRegions(comparison.mask).regions;
    const own = await changeImages(PNG.sync.read(before), PNG.sync.read(after), regions);
    const reused = await changeImages(kept!.before, kept!.after, regions, undefined, {}, kept!.aligned);
    expect(reused.diff.equals(own.diff)).toBe(true);
    expect(reused.change?.equals(own.change!)).toBe(true);
  });

  it('pairs under the policy the compared list names, not the default it shares an id with', async () => {
    // A header shaded row by row and drawn one level lighter, beside an
    // insertion lower down: a threshold of 0 keeps its copies one row off, and
    // the default's 0.01 pairs it in place, so the two thresholds pair it apart.
    // Content rows far apart in colour; the band's rows one level apart.
    const [a, b, c, d, e, f, g, x, y] = [1, 2, 3, 4, 5, 6, 7, 10, 11].map((k) => k * 0x1000);
    const band = (from: number) => Array.from({ length: 10 }, (_, k) => from + k);
    const rows = [a, b, c, ...band(200), d, e, f, g];
    const shaded = [a, b, c, ...band(201), d, e, x, y, f, g];
    const paint = (values: readonly number[]) =>
      png(4, values.length, (_, row) => [values[row]! & 0xff, (values[row]! >>> 8) & 0xff, 0x80]);
    const exact = { ...DEFAULT_POLICY, threshold: 0 };
    const options = { policies: [exact, STRICT_POLICY] };
    const banded = (values: readonly number[]) => ({ bytes: paint(values).toString('base64'), width: 4, height: values.length }) as Raster;

    const decoded = await compareRasters(banded(rows), banded(shaded), options);
    const direct = comparePngs(paint(rows), paint(shaded), options);

    expect(decoded.alignment).toEqual(direct.alignment);
  });
});
