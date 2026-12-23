/** Lines as runs, as the addon answers them (`native/src/line_runs_napi.rs`). */

import type { LineRange } from './test-selection/diff-lines.js';

/** One list of ranges held for the questions asked of it. */
export interface NativeLineRunsHeld {
  mergedRuns(): readonly LineRange[];
  meet(start: number, end: number): boolean;
  outside(start: number, end: number): readonly LineRange[];
}

/** The addon's line runs. */
export interface NativeLineRuns {
  LineRuns?: new (ranges: readonly LineRange[]) => NativeLineRunsHeld;
}
