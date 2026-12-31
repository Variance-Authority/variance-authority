/** The addon's words for how each changed file was read (`reading_lines.rs`). */

// compass: variance-authority.reach

import type { FileReading } from './test-selection/reading.js';

/** How one file's regions in the record stand against this build's cut of the same text. */
export type ProbeCutGap =
  | { readonly file: string; readonly same: number }
  | { readonly file: string; readonly unrecorded: readonly string[]; readonly uncut: readonly string[] }
  | { readonly file: string; readonly unread: string };

export interface NativeReadingLines {
  recordedProbeRecipe?(file: string): { readonly name: string; readonly current: boolean } | null;
  formatProbeNote?(
    record: string,
    recordedUnder: string,
    current?: { readonly commit: string; readonly coverage: string },
    cut?: ProbeCutGap,
    readerFlag?: string,
  ): string;
  /** One line per reading, and one per test in its `unseen`, what a verdict charges said once on the first line that prints it. `byLines`: the selection charged a `values` or a `load` by its changed lines. */
  readingLines?(readings: readonly FileReading[], byLines?: boolean): string[];
  /** `readings` with each of the `over` files' replaced in its place by the reading of a file whose text the record was taken over, and one added for an `over` file nothing read. */
  readingsRanOver?(readings: readonly FileReading[], over: readonly string[]): FileReading[];
}
