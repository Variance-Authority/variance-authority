// compass: variance-authority.reach.relations

/** The addon's answer about files that import each other in a cycle: the types of `orient_map_cycles.rs`. */

import type { NativeOrientWithoutCalls } from './native-orient-without.js';

/** One cycle of files. */
export interface NativeOrientFileCycle {
  /** The weakest kind of import the cycle needs: `dynamic` is an `import()`, and a `type` import is gone once the code is compiled, and `unknown` is one the index cannot tell. */
  readonly closedBy: 'import' | 'dynamic' | 'type' | 'unknown';
  /** The files in it. */
  readonly count: number;
  /** The first of them, in code-unit order. */
  readonly files: readonly string[];
}

/** The cycles of files a code map holds. */
export interface NativeOrientFileCycles {
  /** Every cycle there is. */
  readonly total: number;
  /** The first of them: those that load with the code first, then by what closes them, the largest first. */
  readonly cycles: readonly NativeOrientFileCycle[];
}

export interface NativeOrientCycleCalls extends NativeOrientWithoutCalls {
  /** The first `limit` cycles of files in `packages`, or in every package, with the first `most` files of each; `null` when nothing kept beside the index at `index` answers for it now. */
  orientFileCycles?(index: string, packages: readonly string[] | null, limit: number, most: number): NativeOrientFileCycles | null;
}
