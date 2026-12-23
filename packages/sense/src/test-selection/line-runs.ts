/**
 * Lines as runs in order, asked which of them a range shares. The addon owns
 * the rule (`native/src/line_runs.rs`), and the journeys reader asks the same one.
 */

// compass: variance-authority.reach

import { native, nativeRefusal } from '../addon.js';
import type { NativeLineRunsHeld } from '../native-line-runs.js';
import type { LineRange } from './diff-lines.js';

/** The lines a list of ranges holds. */
export interface LineRuns {
  /** The lines in order, ranges that overlap or touch made one. */
  mergedRuns(): readonly LineRange[];
  /** Whether `range` holds one of the lines. */
  meet(range: LineRange): boolean;
  /** The lines of `range` that are none of them. */
  outside(range: LineRange): readonly LineRange[];
}

/** The lines `ranges` hold, laid once for the questions asked of them. */
export function lineRuns(ranges: readonly LineRange[]): LineRuns {
  const held = laid(ranges);
  return {
    // bound: the ranges it was made from
    mergedRuns: () => held.mergedRuns(),
    meet: ({ start, end }) => held.meet(start, end),
    outside: ({ start, end }) => held.outside(start, end),
  };
}

function laid(ranges: readonly LineRange[]): NativeLineRunsHeld {
  const Laid = native()?.LineRuns;
  if (Laid === undefined) throw new Error(`comparing lines requires the Sense native addon: ${nativeRefusal() ?? 'the loaded addon has no `LineRuns`'}`);
  return new Laid(ranges);
}
