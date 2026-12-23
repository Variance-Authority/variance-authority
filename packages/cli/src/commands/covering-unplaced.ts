// compass: variance-authority.reach
/**
 * The held lines a recorded region was edited on and that the held text gives
 * to no region: which of them are its own now is not known, so whether a case
 * ran them is not either. A whole file and one function of it are read alike.
 */

import type { HeldLines } from '@variance-authority/sense/change';

/** Why the run of a line `placeRegions` is unsure of is not known, or of the function `named`. */
export function whyUnplaced(file: string, named = 'code'): string {
  return `the record does not say which ${named} of ${file} as it is now is the recorded one`;
}

/** Whether `inner` stands inside `outer`, or on the same lines. */
export function within(inner: HeldLines, outer: HeldLines): boolean {
  return outer.startLine <= inner.startLine && inner.endLine <= outer.endLine;
}

/** Each line of a run, ascending. */
export function linesIn({ startLine, endLine }: HeldLines): number[] {
  return Array.from({ length: Math.max(endLine - startLine + 1, 0) }, (_, at) => startLine + at);
}
