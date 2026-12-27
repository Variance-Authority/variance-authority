/** The addon's words for how each changed file was read (`reading_lines.rs`). */

// compass: variance-authority.reach

import type { FileReading } from './test-selection/reading.js';

export interface NativeReadingLines {
  /** One line per reading, and one per test in its `unseen`, what a verdict charges said once on the first line that prints it. */
  readingLines?(readings: readonly FileReading[]): string[];
}
