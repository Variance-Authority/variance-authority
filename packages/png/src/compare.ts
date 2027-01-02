import { PNG } from 'pngjs';
import type { ChangeMask } from '@variance-authority/core/attribute';
import { picture, timeOn, type Raster, type StepClock } from '@variance-authority/core/format';
import {
  DEFAULT_POLICY,
  STRICT_POLICY,
  type CompareOptions,
  type DiffPolicy,
  type RasterComparison,
} from '@variance-authority/raster';
import { ALIGNMENT_LIMIT, alignRows, type AlignedRows } from './align.js';
import { decodePortable, encodePortable } from './format.js';
import { judgeImages } from './images.js';
import { differencePixels, type DecodedImage } from './mask.js';

/**
 * Comparison — phase three: two images become a mask.
 *
 * A mask, not a number and not a picture. The number is what makes a pixel differ
 * unactionable ("5482 pixels changed" cannot be assigned to anyone) and the
 * picture is what makes it expensive (someone has to look). Both are derivable
 * from a mask; neither can produce one. So this phase stops at the last artifact
 * that still has *positions* in it, and the phases that turn positions into
 * places and places into files come after.
 *
 * The per-pixel work is `pixelmatch`'s, reproduced exactly in Rust behind `judge.ts` so
 * every policy is judged in one scan. It is the differ behind most of the
 * ecosystem — Playwright's `toHaveScreenshot`, jest-image-snapshot — so its
 * metric is the one every pixel tool's numbers are in. Its default threshold is
 * not this project's: {@link DEFAULT_POLICY} says why. The pixel arm a
 * comparison against those tools runs keeps their defaults, in
 * `examples/todomvc/src/pixel/diff.ts`.
 */

/**
 * How image bytes become pixels and pixels a PNG, so that *which* library does
 * it is a deployment choice, made once for both.
 *
 * Decoding is **90% of a comparison** (journal 0016), so this is where a run's
 * raster cost lives. On 1280×800: `pngjs` 22.6 ms, `sharp` 15.0 ms, and `sharp`
 * at **1.9 ms** when several decode at once on libuv's threadpool, which is why
 * the seam is async. Wasm lost to `pngjs` for PNG and beats it for WebP.
 *
 * The default stays `pngjs` and nothing native, so `observe` installs anywhere
 * JavaScript runs; `sharp` is another package's requirement (ADR-0013).
 */
export interface PngDecoder {
  decode(bytes: Buffer): Promise<DecodedImage>;
  /** The bytes differ between libraries; the pixels they hold do not. */
  encode(image: DecodedImage): Promise<Buffer>;
}

/**
 * The portable default: no native addon, works wherever Node does. A PNG is
 * read by `pngjs`; a kept baseline, which is a lossless WebP, by libwebp
 * compiled to WebAssembly (see {@link decodePortable}).
 */
export const pngjsDecoder: PngDecoder = {
  decode: decodePortable,
  encode: encodePortable,
};

/**
 * The two images a comparison decoded, and how it paired their rows.
 *
 * Handed to a caller that draws from the same pair next, so the report's
 * pictures do not decode both sides and align their rows a second time. Never
 * kept on the comparison: a suite's worth of decoded pages is the memory a
 * report cannot hold.
 */
export interface ComparedPixels {
  readonly before: DecodedImage;
  readonly after: DecodedImage;
  /** `null` where the rows did not align and the two were compared in place. */
  readonly aligned: AlignedRows | null;
}

/**
 * Compare two stored rasters, decoding both **concurrently**.
 *
 * The concurrency is the point rather than a tidy-up. Under a threadpool decoder
 * the two images decode on different threads and a pair costs about what one
 * image costs; under `pngjs` the second `await` resolves on the microtask queue
 * and it degrades to the sequential behaviour this always had.
 */
export async function compareRasters(
  before: Raster,
  after: Raster,
  options: CompareOptions & {
    readonly decoder?: PngDecoder;
    /** Takes `decode`, both images at once, and `compare`, the pixels. */
    readonly steps?: StepClock;
    /** Given the decoded pair, for a caller that draws from it next. */
    readonly keep?: (pixels: ComparedPixels) => void;
  } = {},
): Promise<RasterComparison> {
  const decoder = options.decoder ?? pngjsDecoder;
  // A pixel comparison of a subject with no pixels is a caller mistake, not a
  // verdict: whoever decided these two are comparable had both records in hand
  // and could see that one carries no image.
  const left0 = picture(before, 'before');
  const right0 = picture(after, 'after');
  const [left, right] = await timeOn(options.steps, 'decode', async () =>
    Promise.all([decoder.decode(decode(left0.bytes)), decoder.decode(decode(right0.bytes))]),
  );

  return timeOn(options.steps, 'compare', () => {
    // The mask is drawn under the listed policy with the isolating id, as `judged` reads it;
    // one missing is the judge's to refuse.
    const isolateWith = options.isolateWith ?? DEFAULT_POLICY;
    const drawn = (options.policies ?? DEFAULT_POLICIES).find((policy) => policy.id === isolateWith.id) ?? isolateWith;
    const aligned = alignRows(left, right, ALIGNMENT_LIMIT, drawn.threshold) ?? null;
    options.keep?.({ before: left, after: right, aligned });
    return judged(left, right, options, aligned);
  });
}

/** The policies a comparison judges with when its caller names none. */
const DEFAULT_POLICIES = [DEFAULT_POLICY, STRICT_POLICY];

export function comparePngs(
  before: Buffer,
  after: Buffer,
  options: CompareOptions = {},
): RasterComparison {
  return comparePixels(PNG.sync.read(before), PNG.sync.read(after), options);
}

/**
 * The comparison itself, over pixels somebody else decoded.
 *
 * Split out so that swapping the decoder cannot change a verdict: every path
 * above reaches this same function with the same RGBA, and the only thing a
 * decoder is trusted to do is produce those bytes.
 * `packages/png-sharp/src/decoder.test.ts` holds the decoders to exactly that,
 * one package over: the parity suite lives with the second decoder, because
 * that is the package that adds one.
 */
export function comparePixels(
  left: DecodedImage,
  right: DecodedImage,
  options: CompareOptions = {},
): RasterComparison {
  return judged(left, right, options, undefined);
}

/** {@link comparePixels}, on rows a caller may already have paired. */
function judged(
  left: DecodedImage,
  right: DecodedImage,
  options: CompareOptions,
  aligned: AlignedRows | null | undefined,
): RasterComparison {
  const dimensionsChanged = left.width !== right.width || left.height !== right.height;

  const policies = options.policies ?? DEFAULT_POLICIES;
  const isolateWith = options.isolateWith ?? DEFAULT_POLICY;
  const isolated = policies.findIndex((policy) => policy.id === isolateWith.id);
  if (isolated < 0) {
    throw new Error(
      `isolation policy "${isolateWith.id}" was not among the compared policies ` +
        `(${policies.map((p) => p.id).join(', ')}); the mask would describe a different ` +
        'comparison from the counts beside it',
    );
  }

  // One scan for every policy: the pairing is a fact about the two images, and
  // the policies differ only in what they call a different pixel.
  const judged = judgeImages(left, right, policies, aligned, { mask: isolated });
  const { width, height, alignment } = judged;
  const changed: Record<string, number> = {};
  for (const [index, policy] of policies.entries()) changed[policy.id] = judged.changed[index]!;
  const mask: ChangeMask = { width, height, data: judged.mask!, changed: judged.changed[isolated]! };

  return {
    width,
    height,
    dimensionsChanged,
    before: { width: left.width, height: left.height },
    after: { width: right.width, height: right.height },
    changed,
    total: width * height,
    mask,
    ...(alignment === undefined ? {} : { alignment }),
  };
}

export function decode(base64: string): Buffer {
  return Buffer.from(base64, 'base64');
}

/**
 * A visual diff, for the human who wants one after reading the report. Either
 * side may be a kept WebP or a PNG; the diff is always a PNG.
 */
export async function diffImage(
  before: Buffer,
  after: Buffer,
  policy: DiffPolicy = DEFAULT_POLICY,
  decoder: PngDecoder = pngjsDecoder,
): Promise<Buffer> {
  const [was, now] = await Promise.all([decoder.decode(before), decoder.decode(after)]);
  return decoder.encode(differencePixels(was, now, policy));
}
