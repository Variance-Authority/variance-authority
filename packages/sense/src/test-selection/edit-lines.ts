/**
 * Where an edit leaves the lines of a text. The addon owns the reading of git's
 * hunks as a line map (`native/src/line_map.rs`), and the case index is carried
 * by the same one.
 */

import { native, nativeRefusal } from '../addon.js';
import type { NativeEditLinesHeld } from '../native-edit-lines.js';
import type { EditReading } from './edit-readings.js';
import type { HeldLines, Hunk } from './placed.js';

/** Where an edit left a range: `moved` when it touched it, with the lines it spans now. */
export interface PlacedLines {
  readonly lines: HeldLines;
  readonly moved: boolean;
}

/** The line map of one edit. */
export interface EditLines {
  /** Where the edit left an old range, or absent when it removed every line of it. */
  place(range: HeldLines): PlacedLines | undefined;
  /** Where a region of `kind` stands after the edit, read as `reading`, when it runs as it did, or absent when the edit reached it. */
  runsOn(kind: string, range: HeldLines, reading: EditReading | undefined): HeldLines | undefined;
  /** The old line a new one was, or absent when the edit wrote it. */
  back(line: number): number | undefined;
  /** Whether one hunk wrote every line of a new range. */
  wrote(range: HeldLines): boolean;
  /** The new line each hunk that only removed, among an old range, left its gap after. */
  gaps(range: HeldLines): readonly number[];
  /** Whether a hunk of another edit to the same new text shares a line with one of this edit's. A pure removal has no line, so its position meets what touches it. */
  meets(hunk: Hunk): boolean;
}

const held = new WeakMap<readonly Hunk[], EditLines>();

/** The line map of `hunks`, one file's in the order git lists them, laid once for each list. */
export function editLines(hunks: readonly Hunk[]): EditLines {
  const known = held.get(hunks);
  if (known !== undefined) return known;
  const lines = over(laid(hunks));
  held.set(hunks, lines);
  return lines;
}

function laid(hunks: readonly Hunk[]): NativeEditLinesHeld {
  const Laid = native()?.EditLines;
  if (Laid === undefined) throw new Error(`placing lines through an edit requires the Sense native addon: ${nativeRefusal() ?? 'the loaded addon has no `EditLines`'}`);
  return new Laid(hunks);
}

function over(map: NativeEditLinesHeld): EditLines {
  return {
    place: ({ startLine, endLine }) => {
      const placed = map.place(startLine, endLine);
      return placed === null ? undefined : { lines: { startLine: placed.startLine, endLine: placed.endLine }, moved: placed.moved };
    },
    runsOn: (kind, { startLine, endLine }, reading) => map.runsOn(kind, startLine, endLine, reading) ?? undefined,
    back: (line) => map.back(line) ?? undefined,
    wrote: ({ startLine, endLine }) => map.wrote(startLine, endLine),
    gaps: ({ startLine, endLine }) => map.gaps(startLine, endLine),
    meets: (hunk) => map.meets(hunk),
  };
}
