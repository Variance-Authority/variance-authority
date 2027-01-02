// compass: variance-authority.adjudication

import { separateRegions, type ChangeMask } from '@variance-authority/core/attribute';
import type { Raster, RenderIdentity } from '@variance-authority/core/format';
import { decode, pngjsDecoder, type ComparedPixels, type DecodedImage, type PngDecoder } from '@variance-authority/png';
import type { BaselineKey } from '@variance-authority/raster';
import { documentMoved, reshaped } from './because.js';
import { accessibilityBetween } from './decide.js';
import { differenceBetween } from './difference.js';
import type { CompareInputs, Observation } from './observation.js';
import { documentMovedUnpainted } from './unpictured.js';

/** What a person agreed to: this drawing, over this baseline. No baseline when the subject had none. */
export interface AcceptedPair {
  readonly before?: Raster;
  readonly after: Raster;
}

/** Finds what a person accepted for a subject, when they accepted anything. */
export type FindAccepted = (key: BaselineKey, identity: RenderIdentity) => Promise<AcceptedPair | undefined>;

/** What the run compared: the stored baseline, `null` when there is none, and the drawing. */
export interface ComparedNow {
  readonly before: Raster | null;
  readonly after: Raster;
  /** Both already decoded, when the comparison decoded them. */
  readonly pixels?: ComparedPixels;
  /** The changed pixels the verdict rests on, when it rests on pixels. */
  readonly outstanding?: () => ChangeMask;
}

interface Difference {
  readonly mask: ChangeMask;
  /** Whether the image changed size or its rows moved, so a place in one is not that place in the other. */
  readonly reshaped: boolean;
}

/** Whether a verdict is one an accept can answer, asked before the accept is looked for. */
export function answerable({ verdict }: Observation): boolean {
  return verdict === 'changed' || verdict === 'new';
}

/**
 * Answer a difference with the decision a person already made about it.
 *
 * An accept is a decision about a difference, never a baseline: it holds while
 * every region shown is one it covered, and the baseline and the drawing are
 * each what they were there. Once an image was resized or its rows moved, regions
 * line up only while both pictures are whole what they were.
 *
 * Held, the subject is `ignored`; otherwise it keeps its verdict and says why it
 * is asked about again. Asked only of what is {@link answerable}.
 */
export async function againstAccepted(
  observation: Observation,
  pair: AcceptedPair,
  now: ComparedNow,
  options: CompareInputs = {},
): Promise<Observation> {
  const why = treesMoved(observation, pair, now) ?? (await pictureMoved(observation, pair, now, options));
  if (why === undefined) return held(observation, now);
  return {
    ...observation,
    because:
      `${observation.because}. A difference in this subject was accepted on this pull request, ` +
      `and it is asked about again because ${why}`,
  };
}

/** Why the accept does not answer what the accessibility trees show, when it does not. */
function treesMoved({ verdict, signals }: Observation, pair: AcceptedPair, now: ComparedNow): string | undefined {
  if (verdict === 'changed' && signals?.accessibility?.verdict !== 'changed') return undefined;
  const moved = (one: Raster, two: Raster): boolean => accessibilityBetween(one, two)?.verdict === 'changed';
  const base = now.before !== null && (pair.before === undefined || moved(pair.before, now.before));
  const drawn = moved(pair.after, now.after);
  if (!base && !drawn) return undefined;
  const where = base && drawn ? 'the baseline and the drawing' : base ? 'the baseline' : 'the drawing';
  return `the accessibility tree of ${where} has changed since`;
}

/** Why the accept does not answer what the pictures show, when it does not. */
async function pictureMoved(
  { comparison }: Observation,
  pair: AcceptedPair,
  now: ComparedNow,
  options: CompareInputs,
): Promise<string | undefined> {
  if (now.before !== null && pair.before === undefined) return 'it had no baseline then and has one now';
  const shown = now.outstanding?.();
  // What changed was not the picture, and the trees have answered for it.
  if (shown?.changed === 0 && comparison !== undefined && !reshaped(comparison)) return undefined;

  const difference = differences(now, options);
  const base = now.before === null ? SAME : await difference(pair.before!, now.before);
  const drawn = await difference(pair.after, now.after);
  // The same two pictures show the same difference, so nothing is left to compare.
  if (base === SAME && drawn === SAME) return undefined;

  const moved = [base, drawn].filter((side) => side === null || side.reshaped || side.mask.changed > 0);
  if (comparison === undefined || shown === undefined) {
    if (moved.length === 0) return undefined;
  } else if (moved.every((side) => side !== null && !side.reshaped)) {
    const accepted = await difference(pair.before!, pair.after);
    const lined = moved.length === 0 ? accepted?.reshaped === reshaped(comparison) : !accepted?.reshaped && !reshaped(comparison);
    // Two identical pictures agreed to no place, so nothing shown was accepted. Rows line up only
    // while they are equal, so a drift too small to report can leave masks of two sizes.
    if (accepted !== null && accepted !== SAME && lined && sameSize(shown, accepted.mask)) {
      const sides = { shown, accepted: accepted.mask, moved: moved.map((side) => side!.mask) };
      if (covers(sides, options.cell)) return undefined;
    }
  }

  if (moved.length === 0) return 'it now shows a place the accepted difference did not';
  if (moved.length === 2) return 'the baseline and the drawing have both changed since, and not everything shown now was accepted';
  return moved[0] === drawn ? 'the subject is now drawn differently' : 'the baseline has changed since, in a place this difference covers';
}

/** Two sides that are one picture, or paint nothing and are one document. */
const SAME: Difference = { mask: { width: 0, height: 0, data: new Uint8Array(0), changed: 0 }, reshaped: false };

/** The gate's own comparison, each image decoded once. `null` where only one side has a picture. */
function differences(now: ComparedNow, { keep: _keep, ...options }: CompareInputs) {
  const decoder = decodingOnce(now, options.decoder ?? pngjsDecoder);
  return async (left: Raster, right: Raster): Promise<Difference | null> => {
    if (left.bytes === undefined || right.bytes === undefined) {
      return left.bytes === right.bytes && documentMovedUnpainted(left, right) === 'unchanged' ? SAME : null;
    }
    if (left.bytes === right.bytes) return SAME;
    const { subtraction, reshaped } = await differenceBetween(left, right, { ...options, decoder });
    return { mask: subtraction.mask, reshaped };
  };
}

/** A decoder that keeps what it decoded, and starts with what the comparison did. */
function decodingOnce({ before, after, pixels }: ComparedNow, decoder: PngDecoder): PngDecoder {
  const known: { readonly bytes: Buffer; readonly image: Promise<DecodedImage> }[] =
    pixels === undefined
      ? []
      : [
          { bytes: decode(before!.bytes!), image: Promise.resolve(pixels.before) },
          { bytes: decode(after.bytes!), image: Promise.resolve(pixels.after) },
        ];
  return {
    ...decoder,
    decode: (bytes) => {
      const found = known.find((each) => each.bytes.equals(bytes));
      if (found !== undefined) return found.image;
      const image = decoder.decode(bytes);
      known.push({ bytes, image });
      return image;
    },
  };
}

function sameSize(one: ChangeMask, two: ChangeMask): boolean {
  return one.width === two.width && one.height === two.height;
}

/** Comparisons among four pictures of one size: the base and the drawing, when accepted and now. */
interface AcceptedDifference {
  /** The base now against the drawing now: what the gate would ask about. */
  readonly shown: ChangeMask;
  /** The base against the drawing a person accepted over it. */
  readonly accepted: ChangeMask;
  /** How the base, and how the drawing, moved since. A side that did not move is left out. */
  readonly moved: readonly ChangeMask[];
}

/**
 * Whether everything shown is what was accepted, judged by region: one passes
 * when nothing in it moved since and every cell it shows was accepted. A cell
 * nobody accepted is asked about even where neither side moved, because two
 * drifts too small to report can add up to one that is; inside an accepted cell
 * such a sum passes. All the masks are of one size: where they are not, the
 * subject is asked about before this.
 */
function covers({ shown, accepted, moved }: AcceptedDifference, cell: number | undefined): boolean {
  // Every region: one past the limit would pass unjudged.
  const options = { limit: Infinity, ...(cell === undefined ? {} : { cell }) };
  const { found, cellsOf } = separateRegions(shown, options, accepted);
  return found.regions.every((region) => {
    const showing = [...cellsOf(region, shown)];
    if (showing.length === 0) return true;
    const agreed = cellsOf(region, accepted);
    return showing.every((at) => agreed.has(at)) && moved.every((side) => cellsOf(region, side).size === 0);
  });
}

function held(observation: Observation, { before, after }: ComparedNow): Observation {
  // What moved and where stays: an accept answers the question, not the facts.
  return {
    ...observation,
    verdict: 'ignored',
    because:
      observation.verdict === 'new'
        ? 'the subject has no baseline yet, and was accepted on this pull request'
        : 'the difference from the baseline was accepted on this pull request',
    signals: {
      ...(before === null ? {} : { document: documentMoved(before, after) }),
      ...observation.signals,
      accepted: observation.verdict as 'changed' | 'new',
    },
  };
}
