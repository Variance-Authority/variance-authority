/** The line map of an edit, as the addon answers it (`native/src/line_map_napi.rs`). */

/** One `-U0` hunk, as the addon takes it. */
interface NativeHunk {
  readonly oldStart: number;
  readonly oldCount: number;
  readonly newStart: number;
  readonly newCount: number;
}

/** One edit's hunks held for the questions asked of them. */
export interface NativeEditLinesHeld {
  place(startLine: number, endLine: number): { readonly startLine: number; readonly endLine: number; readonly moved: boolean } | null;
  back(line: number): number | null;
  meets(hunk: NativeHunk): boolean;
}

/** The addon's line maps. */
export interface NativeEditLines {
  /** The map of one file's hunks, in the order git lists them. */
  EditLines?: new (hunks: readonly NativeHunk[]) => NativeEditLinesHeld;
}
