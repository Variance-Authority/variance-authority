// compass: variance-authority.adjudication

import { acceptedCovers, excludedBoxes, subtractRegions, type ChangeMask } from '@variance-authority/core/attribute';
import type { Raster, RenderIdentity } from '@variance-authority/core/format';
import { comparePixels, decode, pngjsDecoder, type ComparedPixels, type DecodedImage } from '@variance-authority/png';
import type { BaselineKey } from '@variance-authority/raster';
import { documentMoved, reshaped } from './because.js';
import type { CompareInputs, Observation } from './observation.js';
import { withoutShapes } from './shapes.js';

/** What a person agreed to: this drawing, over this baseline. No baseline when the subject had none. */
export interface AcceptedPair {
  readonly before?: Raster;
  readonly after: Raster;
}

/** Finds what a person accepted for a subject, when they accepted anything. */
export type FindAccepted = (key: BaselineKey, identity: RenderIdentity) => Promise<AcceptedPair | undefined>;

/** What the run compared: the stored baseline, `null` when there is none, and the drawing. */
interface ComparedNow {
  readonly before: Raster | null;
  readonly after: Raster;
  /** Both already decoded, when the comparison decoded them. */
  readonly pixels?: ComparedPixels;
}

interface Difference {
  readonly mask: ChangeMask;
  /** Whether the image changed size or its rows moved, so a place in one is not that place in the other. */
  readonly reshaped: boolean;
}

/** Whether a difference is one an accept can answer, asked before the accept is looked for. */
export function answerable({ verdict, signals }: Observation): boolean {
  return (verdict === 'changed' || verdict === 'new') && signals?.accessibility?.verdict !== 'changed';
}

/**
 * Answer a difference with the decision a person already made about it.
 *
 * An accept is a decision about a difference, never a baseline: it holds while
 * the baseline and the drawing are each what they were in every region it is
 * asked about. Once an image was resized or its rows moved, regions no longer
 * line up, and the accept holds only while both pictures are whole what they were.
 *
 * Held, the subject is `ignored`; otherwise it keeps its verdict and says why it
 * is asked about again. What is not {@link answerable} is returned as it was.
 */
export async function againstAccepted(
  observation: Observation,
  pair: AcceptedPair,
  now: ComparedNow,
  options: CompareInputs = {},
): Promise<Observation> {
  if (!answerable(observation)) return observation;

  const difference = differences(now, options);
  const base = now.before === null ? undefined : pair.before === undefined ? null : await difference(pair.before, now.before);
  const drawn = await difference(pair.after, now.after);
  const baseHeld = base === undefined || (base !== null && still(base));
  const drawnHeld = drawn !== null && still(drawn);

  if (baseHeld && drawnHeld) return held(observation, now);

  const { comparison } = observation;
  if (base && drawn && comparison !== undefined && !reshaped(comparison)) {
    const accepted = await difference(pair.before!, pair.after);
    if ([base, drawn, accepted].every((one) => one !== null && !one.reshaped)) {
      const shown = withoutShapes(subtractRegions(comparison.mask, boxesOf(now, options)).mask, options);
      if (acceptedCovers({ shown, accepted: accepted!.mask, moved: [base.mask, drawn.mask] })) return held(observation, now);
    }
  }

  return { ...observation, because: `${observation.because}. ${askedAgain(pair, baseHeld, drawnHeld)}` };
}

const still = ({ mask, reshaped: moved }: Difference): boolean => mask.changed === 0 && !moved;

const boxesOf = ({ after }: ComparedNow, { snapshot }: CompareInputs) =>
  snapshot === undefined ? [] : excludedBoxes(snapshot, { scale: after.identity.deviceScaleFactor });

/** The gate's own comparison, each image decoded once. `null` where only one side has a picture. */
function differences(now: ComparedNow, options: CompareInputs) {
  const decoder = options.decoder ?? pngjsDecoder;
  const boxes = boxesOf(now, options);
  const pixels = new Map<string, Promise<DecodedImage>>();
  if (now.pixels !== undefined) {
    pixels.set(now.before!.bytes!, Promise.resolve(now.pixels.before));
    pixels.set(now.after.bytes!, Promise.resolve(now.pixels.after));
  }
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

function held(observation: Observation, { before, after }: ComparedNow): Observation {
  const { isolation: _regions, moved: _moved, ...rest } = observation;
  return {
    ...rest,
    verdict: 'ignored',
    because: 'the difference from the baseline was accepted on this pull request',
    regions: [],
    signals: {
      ...(before === null ? {} : { document: documentMoved(before, after) }),
      ...observation.signals,
      accepted: true,
    },
  };
}

function askedAgain(pair: AcceptedPair, baseHeld: boolean, drawnHeld: boolean): string {
  const since = 'A difference in this subject was accepted on this pull request, and it is asked about again because ';
  if (baseHeld) return `${since}the subject is now drawn differently`;
  if (pair.before === undefined) return `${since}it had no baseline then and has one now`;
  if (drawnHeld) return `${since}the baseline has changed since, in a place this difference covers`;
  return `${since}the baseline and the drawing have both changed since, and not everything shown now was accepted`;
}
