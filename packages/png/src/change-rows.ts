import type { RowSpan } from '@variance-authority/raster';
import type { PairedRows } from './align.js';
import type { SheetRow } from './change-draw.js';
import type { DecodedImage } from './mask.js';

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
  /** A row of a band the after page rewrote, set level with the band's top rather than paired. */
  readonly replaced?: true;
}

/**
 * The rows of one cut, top to bottom: each after row beside the before row it
 * shows, and each removed before row, at its seam, beside nothing. Without an
 * alignment the two are read position by position.
 *
 * A band the after page rewrote at another height is paired from whichever end
 * leaves fewer pixels differing, which is right for the verdict and wrong for a
 * picture: paired from its bottom, the top of the old band is a removal opposite
 * filler and the new band stands beside what was under the old one, so a
 * section redesigned shorter reads as deleted. Such a band is drawn from its
 * top instead, old beside new, with filler under the shorter.
 */
export function sheetRows(
  window: Window,
  rows: PairedRows | undefined,
  spaced: (span: RowSpan & { readonly at: number }) => boolean,
  was: DecodedImage,
  now: DecodedImage,
): PlannedRow[] {
  const beforeHeight = was.height;
  const afterHeight = now.height;
  const out: PlannedRow[] = [];
  for (let y = window.top; y <= window.bottom && out.length < MAX_ROWS; y += 1) {
    if (rows === undefined) {
      if (y < window.bottom) out.push({ before: y < beforeHeight ? y : -1, after: y < afterHeight ? y : -1, canvas: y });
      continue;
    }
    let shrank = false;
    let skip = 0;
    for (const span of rows.removed) {
      if (span.at !== y) continue;
      if (spaced(span)) {
        shrank ||= span.to - span.from > ROUNDING_ROWS;
        continue;
      }
      // The after rows under the seam paired with the rows under the removal,
      // and differing from them: the rest of a band paired from its bottom.
      let band = 0;
      while (
        y + band < window.bottom &&
        rows.source[y + band] === span.to + band &&
        !sameRow(was, span.to + band, now, y + band)
      ) {
        band += 1;
      }
      const before = span.to - span.from + band;
      for (let at = 0; at < Math.max(before, band) && out.length < MAX_ROWS; at += 1) {
        const after = at < band ? y + at : -1;
        out.push(band === 0 ? { before: span.from + at, after, canvas: after } : { before: span.from + at, after, canvas: after, replaced: true });
      }
      skip = Math.max(skip, band);
    }
    if (skip > 0) {
      y += skip - 1;
      continue;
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

/** Whether before row `beforeRow` and after row `afterRow` hold the same pixels. */
function sameRow(was: DecodedImage, beforeRow: number, now: DecodedImage, afterRow: number): boolean {
  const bytes = was.width * 4;
  return Buffer.compare(
    Buffer.from(was.data.buffer, was.data.byteOffset + beforeRow * bytes, bytes),
    Buffer.from(now.data.buffer, now.data.byteOffset + afterRow * bytes, bytes),
  ) === 0;
}
