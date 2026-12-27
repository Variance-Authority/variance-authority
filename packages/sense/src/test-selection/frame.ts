import { native, nativeRefusal } from '../addon.js';
import { digestString } from '../digest.js';
import type { TestCoverageView } from './format-view.js';
import type { ExecutionNarrowingOptions } from './narrowing.js';
import { arrivedText, type Hunk } from './patch.js';

/** The text a module's rows were recorded from, under the name that proved it. */
export interface Frame {
  readonly name: string;
  readonly text: string;
  /**
   * The text is one a landing kept because the commit does not hold it, so a
   * diff written against the commit is not written against this text.
   */
  readonly kept?: true;
}

/**
 * Whether a file's line ranges are coordinates in the text the diff is written
 * against, and that text when they are.
 *
 * `modules.source` is a digest of the text the recorder cut the ranges from, so
 * the check is that digest against the text at the position the snapshot names.
 * It is asked once per file, under every name it may be held by. A name the
 * position does not hold says nothing: a built twin's rows carry the source's
 * line numbers and a digest of built output git never had, so they are in frame
 * exactly when the source is.
 *
 * - A name whose text agrees with every row of it: the frame.
 * - A name whose text disagrees with its rows, and whose rows name one digest
 *   `keptText` holds a text for: that text, marked `kept`. The run was recorded
 *   over an edit, and the landing kept what it ran over (`kept-texts.ts`).
 * - A name whose text disagrees, with no kept text: `stale`.
 * - Two names framed by different texts — one the commit's, one kept: `stale`,
 *   because one diff cannot be read in both.
 * - Texts, but none under a name with a row — a built twin whose source no test
 *   loaded: `unchecked`. There is no digest of that text to compare against, so
 *   its lines are read as they are, and nothing is parsed from it.
 * - No text under any name: the kept text of a name with rows, when there is
 *   one — a file recorded before it was ever committed — and otherwise `stale`.
 *   The recording saw a text nothing at that commit can be.
 * - No `sourceAt`: `unchecked`, because nothing was asked.
 */
export function frameOf(
  coverage: TestCoverageView,
  names: readonly string[],
  rowsOf: ReadonlyMap<string, readonly number[]>,
  sourceAt: ExecutionNarrowingOptions['sourceAt'],
  keptText?: ExecutionNarrowingOptions['keptText'],
): Frame | 'stale' | 'unchecked' {
  if (sourceAt === undefined) return 'unchecked';

  let frame: Frame | undefined;
  let kept: Frame | undefined;
  let answered = false;
  for (const name of names) {
    const text = sourceAt(name, coverage.commit);
    if (text === undefined) continue;
    answered = true;
    const rows = rowsOf.get(name);
    if (rows === undefined) continue;
    const cut = cutFrom(coverage, name, rows, text, keptText);
    if (cut === undefined) return 'stale';
    if (cut.kept === true) kept ??= cut;
    else frame ??= cut;
  }
  if (frame !== undefined && kept !== undefined) return 'stale';
  if (frame !== undefined || kept !== undefined) return (frame ?? kept)!;
  if (answered) return 'unchecked';

  for (const [name, rows] of rowsOf) {
    const held = cutFrom(coverage, name, rows, undefined, keptText);
    if (held !== undefined) return held;
  }
  return 'stale';
}

/** The text the rows of one name were cut from, `committed` being the commit's. The addon's `recorded_text.rs` chooses it. */
function cutFrom(
  coverage: TestCoverageView,
  name: string,
  rows: readonly number[],
  committed: string | undefined,
  keptText: ExecutionNarrowingOptions['keptText'],
): Frame | undefined {
  const addon = native();
  if (addon?.recordedTextFrom === undefined) {
    throw new Error(`the text a file was recorded from is chosen by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  }
  const digests = [...new Set(rows.map((module) => coverage.string(coverage.moduleSource.at(module))))];
  const from = addon.recordedTextFrom(digests, committed === undefined ? undefined : digestString(committed));
  if (from === 'committed') return { name, text: committed! };
  const text = from === 'kept' ? keptText?.(digests[0]!) : undefined;
  // The caller's reader answers by name, and a name is a claim: the text is held to it.
  return text === undefined || digestString(text) !== digests[0] ? undefined : { name, text, kept: true };
}

/**
 * The text at the record's commit of a file no row holds, under the first of
 * its names the commit holds, and empty under `fallback` for a file the commit
 * does not hold: a new file's diff is its whole text.
 */
export function commitFrame(
  coverage: TestCoverageView,
  names: readonly string[],
  fallback: string,
  sourceAt: NonNullable<ExecutionNarrowingOptions['sourceAt']>,
): Frame {
  return heldFrame(coverage, names, sourceAt) ?? { name: fallback, text: '' };
}

/**
 * A file no row holds as the change leaves it: its text at the record's commit
 * under the first of its names the commit holds, with `hunks` applied, which
 * for a file the diff adds is the hunks alone, and that text alone when the
 * change does not move it. `undefined` when neither the commit nor the change
 * gives it a text — a file the commit does not hold and the diff does not add
 * has an old text nobody read — or the hunks do not apply.
 */
export function arrivedFrame(
  coverage: TestCoverageView,
  names: readonly string[],
  hunks: readonly Hunk[] | undefined,
  sourceAt: ExecutionNarrowingOptions['sourceAt'],
): Frame | undefined {
  if (sourceAt === undefined) return undefined;
  const held = heldFrame(coverage, names, sourceAt);
  if (hunks === undefined) return held;
  const after = arrivedText(held?.text, hunks);
  const name = held?.name ?? names[0];
  return after === undefined || name === undefined ? undefined : { name, text: after.text };
}

/** The text the commit holds a file as, under the first of its names it holds. */
export function heldFrame(
  coverage: TestCoverageView,
  names: readonly string[],
  sourceAt: NonNullable<ExecutionNarrowingOptions['sourceAt']>,
): Frame | undefined {
  for (const name of names) {
    const text = sourceAt(name, coverage.commit);
    if (text !== undefined) return { name, text };
  }
  return undefined;
}
