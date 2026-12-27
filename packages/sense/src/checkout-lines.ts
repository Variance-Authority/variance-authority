/**
 * Lines read off the checkout, with no recording opened: where a file's lines
 * stood at a commit, and which lines a case's body holds now.
 */

// compass: variance-authority.reach.relations

import { entry } from './journeys.js';
import type { NativeLinesAsked, NativeLinesThen } from './native-journeys.js';

/**
 * Where each line of each file `asked`, as the checkout under `root` has it, stood at `commit`: one answer to a file, in order.
 * A `git diff` answers a few hundred files, so ask for every file in one call.
 */
export function linesThen(root: string, commit: string, asked: readonly NativeLinesAsked[]): readonly NativeLinesThen[] {
  // bound: the files the caller names
  return entry('linesThen')(root, commit, asked);
}

/** The lines of a case's `it`, or why the file that declares it is not read. */
export type CaseBody = { readonly line: number; readonly end: number } | { readonly unread: string };

/**
 * The lines of the `it` that declares the case `name` in the test file `file`
 * under `root`, as the checkout has it: off the disk, or for a file a sparse
 * checkout leaves out of the working tree, its committed blob. Why the file is
 * not read where git holds no blob for it, as a `blob:none` clone leaves one,
 * its blob is not the file checkout writes, or the disk refuses it; `null`
 * when neither holds the file, or it declares no body for the case, as a
 * shared or data-driven suite does not.
 */
export function caseBody(root: string, file: string, name: string): CaseBody | null {
  const body = entry('caseBody')(root, file, name);
  if (body?.unread != null) return { unread: body.unread };
  if (body?.line == null || body.end == null) return null;
  return { line: body.line, end: body.end };
}
