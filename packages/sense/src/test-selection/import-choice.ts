/**
 * Which test files the imports choose where a record cannot answer, and the
 * sentences that say so. The addon owns both (`native/src/import_choice.rs`),
 * and native `select` asks the same one.
 */

// compass: variance-authority.reach

import { native, nativeRefusal } from '../addon.js';

/** What the walk from the changed files found, and why the record could not answer. */
export interface ImportsWalked {
  /** Every file the source index holds. */
  readonly files: string[];
  /** The test files a record holds, which count whatever their names say. */
  readonly tests: string[];
  /** Every file a changed file reaches, itself among them. */
  readonly reached: string[];
  /** The changed files the source index does not hold, which select nothing. */
  readonly unheld: string[];
  /** Nothing changed, so there was nothing to walk from. */
  readonly unchanged: boolean;
  /** Why the source index stayed behind the checkout, when it did. */
  readonly stale?: string;
  /** Why the record could not answer. */
  readonly from: string;
}

/** The test files the imports chose and left, and what is said of them. */
export interface ImportsChose {
  readonly selected: readonly string[];
  readonly left: readonly string[];
  readonly because: string;
  readonly notes: readonly string[];
}

/** The test files among `files` and `tests` that a changed file reaches, and every other one left. */
export function chooseByImports(walked: ImportsWalked): ImportsChose {
  const choose = native()?.chooseByImports;
  if (choose === undefined) throw new Error(`choosing tests by imports requires the Sense native addon: ${nativeRefusal() ?? 'the loaded addon has no `chooseByImports`'}`);
  return choose(walked);
}
