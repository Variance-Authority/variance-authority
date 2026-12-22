/** The line map of an edit, as the addon answers it (`native/src/line_map_napi.rs`). */

import type { Hunk } from './test-selection/placed.js';

/** One edit's hunks held for the questions asked of them. */
export interface NativeEditLinesHeld {
  place(startLine: number, endLine: number): { readonly startLine: number; readonly endLine: number; readonly moved: boolean } | null;
  back(line: number): number | null;
  wrote(startLine: number, endLine: number): boolean;
  gaps(startLine: number, endLine: number): readonly number[];
  meets(hunk: Hunk): boolean;
}

/** The addon's line maps. */
export interface NativeEditLines {
  /** The map of one file's hunks, in the order git lists them. */
  EditLines?: new (hunks: readonly Hunk[]) => NativeEditLinesHeld;
}
