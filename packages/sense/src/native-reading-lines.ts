/** The addon's words for how each changed file was read (`reading_lines.rs`). */

// compass: variance-authority.reach

import type { FileReading } from './test-selection/reading.js';

export interface NativeReadingLines {
  formatProbeNote?(
    record: string,
    recordedUnder: string,
    current?: { readonly commit: string; readonly coverage: string },
    cut?: string,
    readerFlag?: string,
  ): string;
  /** One line per reading, and one per test in its `unseen`, what a verdict charges said once on the first line that prints it. */
  readingLines?(readings: readonly FileReading[]): string[];
  /** `readings` with each of the `over` files' replaced in its place by the reading of a file whose text the record was taken over, and one added for an `over` file nothing read. */
  readingsRanOver?(readings: readonly FileReading[], over: readonly string[]): FileReading[];
}
