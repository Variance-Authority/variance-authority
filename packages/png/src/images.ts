/**
 * Two images judged on one canvas: padded to the union box when their rows do
 * not align, and on the after image's rows, strip by strip, when they do.
 */

import type { DiffPolicy, RowAlignment } from '@variance-authority/raster';
import { ALIGNMENT_LIMIT, alignRows, type AlignedRows } from './align.js';
import { identical, padTo } from './canvas.js';
import { judgeRows, type JudgeOutput } from './judge.js';
import type { DecodedImage } from './mask.js';

/** Every policy's verdict on two images, and the canvas it was reached on. */
export interface JudgedImages {
  readonly width: number;
  readonly height: number;
  readonly changed: number[];
  readonly mask?: Uint8Array;
  readonly picture?: Uint8Array;
  readonly alignment?: RowAlignment;
}

/**
 * Two images under every policy at once: {@link differencePixels}' rule, in
 * one scan rather than one per policy.
 *
 * The policies differ only in what they call a different pixel, so the rows are
 * aligned once, under the policy whose mask or picture is drawn, so its verdict
 * is the same whatever is judged beside it; each pixel is read once, and
 * anti-aliasing is asked about once however many policies forgive it.
 */
export function judgeImages(
  before: DecodedImage,
  after: DecodedImage,
  policies: readonly DiffPolicy[],
  given: AlignedRows | null | undefined,
  output: JudgeOutput,
): JudgedImages {
  for (const image of [before, after]) {
    // Padding would hide a wrong length, and the module would read past a short one.
    if (image.data.length !== image.width * image.height * 4) {
      throw new Error(`a ${image.width}×${image.height} image holds ${image.data.length} bytes, not four a pixel`);
    }
  }
  // `null` is a caller that already asked and found no alignment.
  const drawn = policies[output.mask ?? output.picture?.policy ?? 0]!;
  const alignment = given === undefined ? alignRows(before, after, ALIGNMENT_LIMIT, drawn) : (given ?? undefined);

  // A picture still draws what did not change.
  if (alignment !== undefined && output.picture === undefined && identical(before, after)) {
    const { width, height } = after;
    const mask = output.mask === undefined ? {} : { mask: new Uint8Array(width * height) };
    return { width, height, changed: policies.map(() => 0), ...mask, alignment: spans(alignment) };
  }

  if (alignment === undefined || unmoved(alignment, before, after)) {
    const width = Math.max(before.width, after.width);
    const height = Math.max(before.height, after.height);
    const judged = judgeRows(padTo(before, width, height), padTo(after, width, height), undefined, policies, output);
    return { width, height, ...judged, ...(alignment === undefined ? {} : { alignment: spans(alignment) }) };
  }

  const { width, height } = after;
  const judged = judgeRows(before, after, alignment.strips, policies, output);
  return { width, height, ...judged, alignment: spans(alignment) };
}

/** Every row paired with itself: the positional comparison, without a table. */
function unmoved(alignment: AlignedRows, before: DecodedImage, after: DecodedImage): boolean {
  return (
    before.height === after.height &&
    alignment.inserted.length === 0 &&
    alignment.removed.length === 0 &&
    alignment.shifted.length === 0
  );
}

function spans({ inserted, removed, shifted }: AlignedRows): RowAlignment {
  return { inserted, removed, shifted };
}
