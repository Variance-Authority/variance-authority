import type { RowSpan } from '@variance-authority/raster';
import type { PairedRows } from './align.js';
import type { SheetRow } from './change-draw.js';

/**
 * Which rows a cut of the change sheet shows, top to bottom: each after row
 * beside the before row it shows, each removal at its seam, and a band the after
 * page rewrote, old beside new.
 */

/** The tallest sheet; an inserted section keeps its top, which is where it starts. */
export const MAX_ROWS = 400;
/**
 * Rows a gap may grow or shrink by and still be rounding: content moved by a
 * fraction of a pixel lands each gap under it a row taller or shorter. A gap
 * that changed by more is spacing that changed, and gets a window and a mark.
 */
export const ROUNDING_ROWS = 1;
/**
 * The share of a rewritten band's paired foot that must differ for the band to
 * be a section redrawn, drawn old beside new. Under it the band is rows
 * inserted or removed above content that stayed or was edited.
 */
export const REDRAWN = 0.5;

/** The band redrawn whose after rows start at `y`, if one does. */
export function redrawnAt(rows: PairedRows, y: number): PairedRows['rewritten'][number] | undefined {
  return rows.rewritten.find((band) => band.after.from === y && band.differing >= REDRAWN);
}

/** Where to cut, on the comparison's canvas. */
export interface Window {
  left: number;
  top: number;
  right: number;
  bottom: number;
  weight: number;
  /** Whether anything in it changed, rather than a gap only growing or shrinking. */
  changed: boolean;
}

/** A sheet row, with the canvas row it stands for: the after row when aligned, `-1` for a removed one. */
export interface PlannedRow extends SheetRow {
  readonly canvas: number;
  /** A row a gap grew by, or the row a gap that shrank now ends on. */
  readonly gap?: 'grew' | 'shrank';
}

/**
 * The rows of one cut, top to bottom: each after row beside the before row it
 * shows, and each removed before row, at its seam, beside nothing. Without an
 * alignment the two are read position by position.
 *
 * A band the after page rewrote at another height is paired from whichever end
 * leaves fewer pixels differing, which is right for the verdict and wrong for a
 * picture: paired from its bottom, the top of the longer band stands opposite
 * filler and the shorter one beside the longer one's foot, so a section
 * redesigned shorter reads as deleted, and one redesigned taller as inserted
 * above the old one. Such a band is drawn from its top instead, old beside new,
 * with filler under the shorter.
 */
export function sheetRows(
  window: Window,
  rows: PairedRows | undefined,
  spaced: (span: RowSpan & { readonly at: number }) => boolean,
  beforeHeight: number,
  afterHeight: number,
): PlannedRow[] {
  const out: PlannedRow[] = [];
  for (let y = window.top; y <= window.bottom && out.length < MAX_ROWS; y += 1) {
    if (rows === undefined) {
      if (y < window.bottom) out.push({ before: y < beforeHeight ? y : -1, after: y < afterHeight ? y : -1, canvas: y });
      continue;
    }
    const band = y < window.bottom ? redrawnAt(rows, y) : undefined;
    if (band !== undefined) {
      const old = band.before.to - band.before.from;
      const now = band.after.to - band.after.from;
      // A band the window's bottom cuts is cut there on both sides; one it
      // holds whole shows the old band's foot under it too.
      const shown = Math.min(now, window.bottom - band.after.from);
      for (let at = 0; at < (shown < now ? shown : Math.max(old, now)) && out.length < MAX_ROWS; at += 1) {
        const after = at < now ? band.after.from + at : -1;
        out.push({ before: at < old ? band.before.from + at : -1, after, canvas: after });
      }
      y = band.after.from + shown - 1;
      continue;
    }
    let shrank = false;
    for (const span of rows.removed) {
      if (span.at !== y) continue;
      if (spaced(span)) {
        shrank ||= span.to - span.from > ROUNDING_ROWS;
        continue;
      }
      for (let row = span.from; row < span.to && out.length < MAX_ROWS; row += 1) {
        out.push({ before: row, after: -1, canvas: -1 });
      }
    }
    if (y >= window.bottom || out.length >= MAX_ROWS) continue;
    // A row a run grew by is a copy of the run's row, and so is the before row
    // that run ends on: shown beside it, a gap that only got taller is not
    // drawn as a stripe of filler, and neither is one that got shorter.
    const grew = rows.grown.find((span) => y >= span.from && y < span.to);
    const before = grew === undefined || grew.from === 0 ? rows.source[y]! : rows.source[grew.from - 1]!;
    const gap = grew !== undefined && grew.to - grew.from > ROUNDING_ROWS ? 'grew' : shrank ? 'shrank' : undefined;
    out.push(gap === undefined ? { before, after: y, canvas: y } : { before, after: y, canvas: y, gap });
  }
  return out;
}
