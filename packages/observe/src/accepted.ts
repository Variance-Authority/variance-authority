// compass: variance-authority.adjudication

import { acceptedCovers, excludedBoxes, subtractRegions, type ChangeMask } from '@variance-authority/core/attribute';
import type { Raster } from '@variance-authority/core/format';
import { comparePixels, decode, pngjsDecoder, type DecodedImage } from '@variance-authority/png';
import { reshaped } from './because.js';
import type { CompareInputs, Observation } from './observation.js';

/** What a person agreed to: this drawing, over this baseline. No baseline when the subject had none. */
export interface AcceptedPair {
  readonly before?: Raster;
  readonly after: Raster;
}

/** What the run compared: the stored baseline, `null` when there is none, and the drawing. */
export interface ComparedNow {
  readonly before: Raster | null;
  readonly after: Raster;
}

interface Difference {
  readonly mask: ChangeMask;
  /** Whether the image changed size or its rows moved, so a place in one is not that place in the other. */
  readonly reshaped: boolean;
}

/**
 * Answer a difference with the decision a person already made about it.
 *
 * An accept is a decision about a difference, never a baseline: it holds while
 * the baseline and the drawing are each what they were in every region it is
 * asked about. Two pictures with no accepted region in common say nothing about
 * each other. Once an image was resized or its rows moved, regions no longer
 * line up, and the accept holds only while both pictures are whole what they were.
 *
 * Held, the subject is `ignored`; otherwise it keeps its verdict and says why it
 * is asked about again. Accessibility is never part of an accept, so a change
 * in it is always asked about.
 */
export async function againstAccepted(
  observation: Observation,
  pair: AcceptedPair,
  now: ComparedNow,
  options: CompareInputs = {},
): Promise<Observation> {
  if (observation.verdict !== 'changed' && observation.verdict !== 'new') return observation;
  if (observation.signals?.accessibility?.verdict === 'changed') return observation;

  const difference = differences(options, now.after.identity.deviceScaleFactor);
  const base = now.before === null ? undefined : pair.before === undefined ? null : await difference(pair.before, now.before);
  const drawn = await difference(pair.after, now.after);
  const baseHeld = base === undefined || (base !== null && still(base));
  const drawnHeld = drawn !== null && still(drawn);

  if (baseHeld && drawnHeld) return held(observation, pair, now);

  if (base && drawn && observation.comparison !== undefined && !reshaped(observation.comparison)) {
    const accepted = await difference(pair.before!, pair.after);
    const shown = await difference(now.before!, now.after);
    const all = [base, drawn, accepted, shown];
    if (all.every((one): one is Difference => one !== null && !one.reshaped)) {
      const moved = [base.mask, drawn.mask] as const;
      if (acceptedCovers({ shown: shown!.mask, accepted: accepted!.mask, moved })) return held(observation, pair, now);
    }
  }

  return { ...observation, because: `${observation.because}. ${askedAgain(pair, baseHeld, drawnHeld)}` };
}

const still = ({ mask, reshaped: moved }: Difference): boolean => mask.changed === 0 && !moved;

/** The gate's own comparison, each image decoded once. `null` where only one side has a picture. */
function differences(options: CompareInputs, scale: number) {
  const decoder = options.decoder ?? pngjsDecoder;
  const boxes = options.snapshot === undefined ? [] : excludedBoxes(options.snapshot, { scale });
  const pixels = new Map<string, Promise<DecodedImage>>();
  const read = (bytes: string): Promise<DecodedImage> => {
    const known = pixels.get(bytes) ?? Promise.resolve(decoder.decode(decode(bytes)));
    pixels.set(bytes, known);
    return known;
  };
  const same: Difference = { mask: { width: 0, height: 0, data: new Uint8Array(0), changed: 0 }, reshaped: false };

  return async (left: Raster, right: Raster): Promise<Difference | null> => {
    if (left.bytes === undefined || right.bytes === undefined) {
      return left.bytes === right.bytes && left.documentDigest === right.documentDigest ? same : null;
    }
    const [one, two] = await Promise.all([read(left.bytes), read(right.bytes)]);
    const comparison = comparePixels(one, two, options.compare);
    return { mask: subtractRegions(comparison.mask, boxes).mask, reshaped: reshaped(comparison) };
  };
}

function held(observation: Observation, pair: AcceptedPair, now: ComparedNow): Observation {
  const { isolation: _regions, moved: _moved, ...rest } = observation;
  const document = pair.after.documentDigest === now.after.documentDigest ? ('unchanged' as const) : ('changed' as const);
  return {
    ...rest,
    verdict: 'ignored',
    because: 'the difference from the baseline was accepted on this pull request',
    regions: [],
    signals: { document, ...observation.signals, accepted: true },
  };
}

function askedAgain(pair: AcceptedPair, baseHeld: boolean, drawnHeld: boolean): string {
  const since = 'A difference in this subject was accepted on this pull request, and it is asked about again because ';
  if (baseHeld) return `${since}the subject is now drawn differently`;
  if (pair.before === undefined) return `${since}it had no baseline then and has one now`;
  if (drawnHeld) return `${since}the baseline has changed since, in a place this difference covers`;
  return `${since}the baseline and the drawing have both changed since, and not everything shown now was accepted`;
}
