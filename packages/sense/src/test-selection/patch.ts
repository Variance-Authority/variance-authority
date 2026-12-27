/**
 * A file's text on both sides of a diff, from the old side and the hunks.
 *
 * Selection reads a hunk as line numbers, and line numbers alone cannot say
 * whether the line is a comment, a type, or the constant three functions read.
 * The parser can, given both texts. The diff's old side is the text the caller
 * already holds the frame for; the new side is that text with the hunks applied,
 * so no working tree and no second commit is asked for.
 *
 * Every context and removed line is checked against the old text. One line that
 * disagrees and there is no new text at all: the diff was written against
 * something else, and the reading that depends on it is not made.
 */

import { append } from '@variance-authority/core/append';
import { native, nativeRefusal } from '../addon.js';
import { diffPath } from './diff-lines.js';

/** One `@@` hunk of one file: where it starts on the old side, how many old lines, and its body. */
export interface Hunk {
  readonly at: number;
  readonly count: number;
  readonly lines: readonly string[];
  /**
   * The diff adds the file: its old side is `/dev/null`. A hunk that inserts
   * at the top of a file it edits starts at `-0,0` too, so the position alone
   * does not say the file had no text.
   */
  readonly added?: true;
}

/** The hunks of every file in the diff, under the name `changedLines` gives it. */
export function hunksOf(diff: string): ReadonlyMap<string, readonly Hunk[]> {
  const byFile = new Map<string, Hunk[]>();
  let removed: string | undefined;
  let added = false;
  let file: string | undefined;
  let hunk: { at: number; count: number; lines: string[]; added?: true } | undefined;
  let oldLeft = 0;
  let newLeft = 0;

  for (const line of diff.split(/\r?\n/)) {
    if (hunk !== undefined && (oldLeft > 0 || newLeft > 0)) {
      hunk.lines.push(line);
      if (line.startsWith('-')) oldLeft -= 1;
      else if (line.startsWith('+')) newLeft -= 1;
      else if (!line.startsWith('\\')) {
        oldLeft -= 1;
        newLeft -= 1;
      }
      continue;
    }
    if (line.startsWith('diff --git ')) {
      file = undefined;
      removed = undefined;
      added = false;
    } else if (line.startsWith('--- ')) {
      removed = diffPath(line.slice(4));
      added = line.slice(4).split('\t')[0] === '/dev/null';
    } else if (line.startsWith('+++ ')) {
      file = removed ?? diffPath(line.slice(4));
    } else if (file !== undefined && line.startsWith('@@ ')) {
      const match = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line);
      if (match === null) continue;
      const count = Number(match[2] ?? '1');
      hunk = { at: Number(match[1]), count, lines: [], ...(added ? { added: true as const } : {}) };
      oldLeft = count;
      newLeft = Number(match[3] ?? '1');
      append(byFile, file, hunk);
    }
  }

  return byFile;
}

/**
 * The hunks that move `file`, or `undefined` when the change gives none: its
 * lines then say where the file moved and not what it became, and no text can
 * be arrived at from them.
 */
export function hunksFor(hunks: ReadonlyMap<string, readonly Hunk[]>, file: string): readonly Hunk[] | undefined {
  const own = hunks.get(file);
  return own === undefined || own.length === 0 ? undefined : own;
}

/**
 * The old text with the hunks applied, by the addon (`text_diff.rs`), as its
 * own selector applies them. `undefined` when a context or removed line is not
 * the old text's line at that number.
 */
export function applied(before: string, hunks: readonly Hunk[]): string | undefined {
  const addon = native();
  if (addon?.patchedText === undefined) {
    throw new Error(`a patch is applied by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  }
  return addon.patchedText(before, ...hunkColumns(hunks)) ?? undefined;
}

/**
 * What a change leaves of a file, from the text the commit holds, and that
 * text's digest, by the addon as its own selector reads them (`text_diff.rs`).
 * `undefined` when the commit holds none and the diff does not add the file,
 * whose old text nobody read, or the hunks do not apply.
 */
export function arrivedText(held: string | undefined, hunks: readonly Hunk[]): { readonly text: string; readonly digest: string } | undefined {
  const addon = native();
  if (addon?.arrivedText === undefined) {
    throw new Error(`the text a change arrives at is read by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  }
  return addon.arrivedText(held, hunks.every((hunk) => hunk.added === true), ...hunkColumns(hunks)) ?? undefined;
}

/** Hunks as the addon takes them: where each starts, how many old lines, and its body. */
export function hunkColumns(hunks: readonly Hunk[]): [at: number[], count: number[], lines: string[][]] {
  return [hunks.map(({ at }) => at), hunks.map(({ count }) => count), hunks.map(({ lines }) => [...lines])];
}
