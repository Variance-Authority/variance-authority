/**
 * What the native scanner's Rust calls take and answer: the regions and the
 * stories a Cargo suite's tests left, read against the binaries that ran them.
 */

import type { NativeRustCoverage } from './native-journey.js';

/** What the addon answers a Cargo recording. */
export interface NativeCargo {
  /**
   * Read Rust regions under `root` from each test's profiles, its own first,
   * against the executables in `binaries`. Return the measured case regions
   * and the compile inputs that keep their test file in selection
   * (`native/src/rust_coverage.rs`).
   */
  rustCoverage(binaries: string[], profiles: string[][], root: string, compiled: string[], launched: string[]): NativeRustCoverage;
  /**
   * Each test's story of `testFile`, read from the tape and the guard table its process wrote to `directory`, or
   * `null` where it left none (`native/src/rust_story.rs`).
   */
  rustStories(root: string, testFile: string, tests: { name: string; directory: string; pid: number; crateName: string }[]): ({ header: string; visits: Int32Array } | null)[];
}
