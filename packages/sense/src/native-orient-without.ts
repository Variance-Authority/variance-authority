// compass: variance-authority.reach.relations

/** The addon's answers about a checkout nobody has edited yet: without some of its imports (`orient_map_without.rs`), or with files in another package (`orient_map_moving.rs`). */

import type { NativeOrientFileCycle } from './native-orient-cycles.js';
import type { NativeOrientPackageLayer } from './native-orient.js';

/** One import to leave out: each end a package as the map shows it, or a counted file. */
export interface NativeOrientCut {
  readonly from: string;
  readonly to: string;
}

/** What a cut named in the checkout. */
export interface NativeOrientCutFound {
  /** The end that is neither a package nor a counted file. */
  readonly unknown?: string;
  /** The package `from` is, or is in; absent when an end is unknown. */
  readonly package?: string;
  /** The package `to` is, or is in; absent when an end is unknown. */
  readonly taken?: string;
  /** How many files hold the import; 0 when there is none to leave out. */
  readonly files: number;
}

/** A cycle of files that holds both ends of an import left out, as it is now. */
export interface NativeOrientCutCycle extends NativeOrientFileCycle {
  /** How many cycles its files would still form. */
  readonly leftTotal: number;
  /** The first of them: the cycle itself when it stands, and every cycle inside it when it does not. */
  readonly left: readonly NativeOrientFileCycle[];
}

/** The structure without the imports. */
export interface NativeOrientWithout {
  /** One for each cut asked, in the order asked. */
  readonly cuts: readonly NativeOrientCutFound[];
  /** Every package as it would be; absent when a cut named nothing. */
  readonly packages?: readonly NativeOrientPackageLayer[];
  /** How many cycles of files hold both ends of an import left out. */
  readonly total: number;
  /** The first of them. */
  readonly cycles: readonly NativeOrientCutCycle[];
}

/** The structure with files in another package. */
export interface NativeOrientMoving {
  /** The first thing asked that the code map does not hold: a path, or the package. */
  readonly unknown?: string;
  /** How many files would change package. */
  readonly files: number;
  /** Every package as it would be; absent when nothing would move. */
  readonly packages?: readonly NativeOrientPackageLayer[];
}

export interface NativeOrientWithoutCalls {
  /** The structure with the files at `paths`, each a counted file or a folder, in the package `to`; `null` when nothing kept beside the index at `index` answers for it now. */
  orientLayersMoving?(index: string, paths: readonly string[], to: string): NativeOrientMoving | null;
  /** The structure without `cuts`, with the first `limit` cycles of files they touch and the first `most` files of each; `null` when nothing kept beside the index at `index` answers for it now. */
  orientLayersWithout?(index: string, cuts: readonly NativeOrientCut[], limit: number, most: number): NativeOrientWithout | null;
}
