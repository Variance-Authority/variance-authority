import { type DiffPolicy, type RowAlignment, type RowSpan } from '@variance-authority/raster';
import { identical } from './canvas.js';
import type { DecodedImage } from './mask.js';
import { pairedStrips } from './rows.js';

/**
 * Which row of the before image each row of the after image shows: rows are
 * hashed, runs of identical rows become tokens, and Myers' shortest edit pairs
 * them, so an insertion near the top no longer paints the page below it as
 * changed. A row with no partner is reported, never paired with white, and
 * where the whole width leaves pixels differing, columns that moved apart (a
 * still sidebar beside a grown main column) are paired strip by strip. Past
 * `limit` the edit splits at runs each side holds once (`edits.rs`).
 */
export interface AlignedRows extends RowAlignment {
  /**
   * The pairing of each vertical strip, left to right, tiling the width. One
   * strip across the whole width is a page whose rows moved whole. With more,
   * a span says which columns it covers, and has no `columns` where every strip
   * has the same one: a banner across a page cut below it.
   */
  readonly strips: readonly AlignedStrip[];
}

/** One strip's pairing: columns `from` up to, and not including, `to`. */
export interface AlignedStrip extends PairedRows {
  readonly from: number;
  readonly to: number;
}

/** Which before row each after row shows, across the columns it was paired on. */
export interface PairedRows extends RowAlignment {
  /** For each after row, the before row it is compared against, or `-1` for none. */
  readonly source: Int32Array;
  /**
   * The inserted rows that repeat the run of identical rows they grew: a gap or a
   * padding that got taller. They add no content; they move what follows.
   */
  readonly grown: readonly RowSpan[];
  /** The removed rows a run of identical rows lost, the other way round. */
  readonly shrunk: readonly (RowSpan & { readonly at: number })[];
  /**
   * The bands rewritten at another height and paired from their bottom, where
   * that left fewer pixels differing: before rows `before` and after rows
   * `after`, the shorter paired with the foot of the longer, whose top is
   * removed or inserted. `differing` is the share, 0 to 1, of the foot's paired
   * pixels that differ by more than the policy forgives; whether that makes the
   * band a section redrawn, rather than rows inserted or removed above content
   * that stayed or was edited, is the reader's to decide. Every band here is
   * still paired so.
   */
  readonly rewritten: readonly { readonly before: RowSpan; readonly after: RowSpan; readonly differing: number }[];
}

/** What of a policy says which pixels a pairing leaves marked. */
export type RowPolicy = Pick<DiffPolicy, 'threshold' | 'includeAA'>;

/** The rounds, in runs, one Myers search takes before the columns are split at runs each side holds once. */
export const ALIGNMENT_LIMIT = 2000;

/**
 * The pairing, or `undefined` when there is none to make: the widths differ, so
 * no row of one is a row of the other, or no pairing, whole or in strips, does
 * better than each row against the one at its own height. `policy` is the one
 * whose verdict the pairing serves: a band repainted within its threshold stays
 * in place, and the page is cut only where that leaves it fewer marked pixels.
 */
export function alignRows(
  before: DecodedImage,
  after: DecodedImage,
  limit: number,
  policy: RowPolicy,
): AlignedRows | undefined {
  if (before.width !== after.width) return undefined;
  if (identical(before, after)) return inPlace(after);

  const strips = pairedStrips(before, after, limit, policy);
  if (strips.length === 0) return undefined;
  return {
    inserted: joined(strips, ({ inserted }) => inserted, () => 0),
    removed: joined(strips, ({ removed }) => removed, ({ at }) => at),
    shifted: joined(strips, ({ shifted }) => shifted, ({ by }) => by),
    strips,
  };
}

/** Every row beside itself. */
function inPlace({ width, height }: DecodedImage): AlignedRows {
  const still = { inserted: [], removed: [], shifted: [] };
  const source = Int32Array.from({ length: height }, (_, y) => y);
  return { ...still, strips: [{ ...still, from: 0, to: width, source, grown: [], shrunk: [], rewritten: [] }] };
}

/** Every strip's spans, the same span in neighbouring strips as one: `where` is what else it must share. */
function joined<Span extends RowSpan>(
  strips: readonly AlignedStrip[],
  of: (strip: AlignedStrip) => readonly Span[],
  where: (span: Span) => number,
): Span[] {
  const runs: { readonly span: Span; readonly from: number; to: number }[] = [];
  // The last run of each span: a strip holds a span once, so no earlier one can reach the next strip.
  const last = new Map<string, (typeof runs)[number]>();
  for (const strip of strips) {
    for (const span of of(strip)) {
      const key = `${span.from}:${span.to}:${where(span)}`;
      const beside = last.get(key);
      if (beside?.to === strip.from) {
        beside.to = strip.to;
        continue;
      }
      const run = { span, from: strip.from, to: strip.to };
      runs.push(run);
      last.set(key, run);
    }
  }
  const width = strips.at(-1)!.to;
  return runs.map(({ span, from, to }) => (from === 0 && to === width ? span : { ...span, columns: { from, to } }));
}
