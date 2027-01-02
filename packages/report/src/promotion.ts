import { restamps } from '@variance-authority/core/judge';
import { greenBecause } from './declarations.js';
import type { ObservationRecord } from './format.js';
import { isUnstable } from './unstable.js';

/**
 * Whether a promotion would land, decided before anything is promoted.
 *
 * `accept` used to be the only thing that knew these rules, and it knew them by
 * running: the answer to *what would this update record* was the update. That is
 * fine for a person at a terminal and useless to anything asking beforehand — an
 * agent proposing a command, a reader previewing a commit message — because the
 * only way to find out was to do it.
 *
 * So the rules are a function over one observation and the command applies them
 * rather than owning them. What that buys is the property the whole changelog
 * argument rests on: a preview and the acceptance it previews cannot disagree,
 * because there is one set of rules and both read it. A second copy that drifted
 * would produce the worst available artifact here — a confident account of a
 * baseline update that did not happen.
 *
 * Every refusal is the sentence `accept` prints, unchanged. The wording is part
 * of the rule: it names what to do next, and an agent that gets a different
 * sentence from the preview than from the command has to decide which one is the
 * product.
 */

/**
 * What an accept writes to: the baseline, or the record a pull request keeps of
 * what it accepted, which moves no baseline.
 */
export type AcceptInto = 'baseline' | 'pull-request';

/**
 * What would happen to this subject, and why.
 *
 * Several outcomes rather than a boolean, because *already the baseline* is not a
 * refusal and printing it as one turns the ordinary case — the two hundred and
 * ninety-eight subjects a run did not change — into a wall of failures. It is
 * also not a promotion: nothing is written, and a record that counted it would
 * describe a baseline update nobody made.
 */
export type Promotion =
  | {
      readonly kind: 'promotable';
      /**
       * The candidate that would become the baseline, as the report named it:
       * the `after` image, or the sidecar alone for a subject with no pixels.
       *
       * Carried on the answer rather than looked up again by the caller. A
       * command that re-read `images.after` after being told a subject is
       * promotable would be asking a second time whether the run left an image,
       * and two readings of one fact are two answers waiting to differ.
       */
      readonly from: string;
    }
  | { readonly kind: 'already-baseline'; readonly because: string }
  /** Accepted on its pull request and not in the baseline, which only a merge moves. */
  | { readonly kind: 'already-accepted'; readonly because: string }
  /** A rule absorbed it, and a pull request records only what somebody was asked about. */
  | { readonly kind: 'settled-by-rule'; readonly because: string }
  | { readonly kind: 'refused'; readonly because: string };

/**
 * The rules, in the order they are asked.
 *
 * The order is load-bearing in one place: instability is asked *before* the
 * verdict. A subject that read two ways and settled on `unchanged` is not a
 * subject that did not change — `--flakes` reached the same baseline twice and
 * got two answers — and answering "already the baseline" there hides the
 * diagnostic that makes this refusable at all.
 */
export function promotionOf(observation: ObservationRecord, into: AcceptInto = 'baseline'): Promotion {
  if (isUnstable(observation)) {
    return {
      kind: 'refused',
      because:
        `${observation.unstable.because}. Accepting it would promote one of two readings ` +
        'as the baseline; fix what moves between them, or re-run once it is fixed',
    };
  }

  if (observation.verdict === 'unchanged') {
    // Unchanged under a moved identity is re-stamped under this run's: left
    // under the old one, it names the same upgrade on every later run. So is
    // one whose baseline kept no snapshot: left alone, the first change after
    // it is joined against one render. Both are the baseline's record to bring
    // up to date, and a pull request keeps none.
    const from = observation.images?.after ?? observation.images?.record;
    if (into === 'baseline' && restamps(observation.signals) && from !== undefined) {
      return { kind: 'promotable', from };
    }
    return {
      kind: 'already-baseline',
      because: 'it did not change, so it already is the baseline; nothing to accept',
    };
  }

  if (greenBecause(observation).kind === 'accepted') {
    return {
      kind: 'already-accepted',
      because: 'its difference is already accepted on this pull request; nothing to accept',
    };
  }

  // Kept on a pull request, it would still pass once the rule is gone.
  if (into === 'pull-request' && observation.verdict === 'ignored') {
    return {
      kind: 'settled-by-rule',
      because: 'a rule absorbed its difference, so this pull request asks nobody about it and there is nothing to accept',
    };
  }

  if (observation.alone?.reproduced === false) {
    return {
      kind: 'refused',
      because:
        `${observation.alone.because}. Accepting it would make the leak the baseline; ` +
        'fix the subject that writes the shared state, or re-run once it is fixed',
    };
  }

  // The picture when there is one, the sidecar when there is not. A subject that
  // occupies no pixels still reached a verdict — the document, the component
  // hashes and the ARIA tree are all in the sidecar — so it has a candidate, and
  // the only thing missing is the half a camera would have produced.
  const from = observation.images?.after ?? observation.images?.record;
  if (from === undefined) {
    return { kind: 'refused', because: noImage() };
  }

  return { kind: 'promotable', from };
}

/**
 * Whether accepting this subject overwrites a baseline somebody already has.
 *
 * An ignored difference counts: its baseline is overwritten like any other. An
 * unchanged subject that is re-stamped does not, because its image stays.
 */
export function replacesBaseline({ verdict }: Pick<ObservationRecord, 'verdict'>): boolean {
  return verdict === 'changed' || verdict === 'ignored';
}

/**
 * Whether the run found regions in this subject and did not record them.
 *
 * A capped list is not a complete one: the regions left out could be anything,
 * so no shape can be shown to be this subject's whole change.
 */
export function regionsCut(observation: ObservationRecord): boolean {
  return observation.truncated !== undefined && observation.truncated.regions > 0;
}

/**
 * Whether these shapes are every difference this subject has.
 *
 * The one rule behind what `accept --shape` takes and what a reader is told a
 * shape settles. A region with no fingerprint counts against it: a shape does
 * not explain a difference nothing could name.
 */
export function isWhole(observation: ObservationRecord, shapes: ReadonlySet<string>): boolean {
  return (
    !regionsCut(observation) &&
    observation.regions.every(
      (region) => region.fingerprint !== undefined && shapes.has(region.fingerprint),
    )
  );
}

/**
 * Subjects a set of shapes can and cannot settle.
 *
 * `whole` is the safe bulk: every difference this subject has carries one of the
 * named shapes, so promoting the shape here promotes nothing else. `partial` is
 * the refusal that makes the bulk safe — the shape is present and is not shown
 * to be the whole change, so accepting it there could baseline a difference
 * nobody reviewed. `whyNotWhole` says why.
 *
 * A subject with no region at all is in neither list. It is not evidence about
 * these shapes in either direction.
 *
 * Generic over the record, because this only ever *filters*: every object it
 * returns is one it was handed. A caller reading a richer record — the CLI's,
 * which carries diagnostics and placement — would otherwise get the base type
 * back and have to assert its own rows back into their own shape.
 */
export function selectByShape<T extends ObservationRecord>(
  observations: readonly T[],
  shapes: ReadonlySet<string>,
): { whole: readonly T[]; partial: readonly T[] } {
  const whole: T[] = [];
  const partial: T[] = [];

  for (const observation of observations) {
    if (observation.regions.length === 0) continue;

    if (isWhole(observation, shapes)) whole.push(observation);
    else if (
      observation.regions.some(
        (region) => region.fingerprint !== undefined && shapes.has(region.fingerprint),
      )
    ) {
      partial.push(observation);
    }
  }

  return { whole, partial };
}

/** Why a shape does not settle a subject it is in, in the words every reader is given. */
export const NOT_WHOLE = {
  mixed: 'something else also moved',
  cut: 'the run did not record every region',
  refused: 'accept would refuse the change',
} as const;

/**
 * Why a shape present in this subject cannot settle it, and what to do next.
 *
 * A subject `accept` would refuse by name gets that refusal: advice to accept it
 * by name would send the reader to a command that cannot work.
 *
 * Otherwise two different facts wear one outcome, and they send a reader to
 * different places: the run recorded another difference, or the run stopped
 * recording. The second is not evidence that something else moved — it is the
 * absence of evidence that nothing did, which is why it refuses in exactly the
 * same way.
 */
export function whyNotWhole(observation: ObservationRecord, into: AcceptInto = 'baseline'): string {
  const byName = promotionOf(observation, into);
  if (byName.kind !== 'promotable') return byName.because;

  return regionsCut(observation)
    ? `this shape is present, but ${NOT_WHOLE.cut} ` +
        `(${String(observation.truncated?.regions)} more, ${String(observation.truncated?.pixels)}px), so ` +
        'there is no evidence it is the whole change; accept this subject by name'
    : `this shape is present and ${NOT_WHOLE.mixed}, so accepting it here ` +
      'would baseline that as well; accept this subject by name once you have read it';
}

/** Why a subject has no image, phrased around what to do next. */
function noImage(): string {
  return (
    'the run recorded no image for it. Re-run on this machine so the candidate exists; ' +
    'this command promotes an image that was already reviewed and never renders one'
  );
}
