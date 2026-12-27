/**
 * Where a held module's regions stand in the text a run recorded, read off the
 * edit between the two texts.
 *
 * A region changed or it did not. git's `-U0` hunks between the held text and
 * the recorded one say where every region stands, and the selector's reading
 * of the two texts ({@link readEdit}) says how far the edit reaches what runs.
 * An untouched region keeps its cases at the lines the hunks place it. A
 * touched one keeps them only where the reading spares its kind. The addon owns
 * that rule, and the snapshot's landing demotes by it too. The two still part
 * where their evidence does: a region here has no digest, so the hunks say
 * whether it moved, and a reached region drops its cases where the snapshot
 * keeps its row with every crosser owed a run.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { digestString } from '../digest.js';
import { editLines } from './edit-lines.js';
import { readEdit, type EditReading } from './edit-readings.js';
import { keptTexts } from './kept-texts.js';
import { hunksOf, type HeldLines, type Hunk } from './placed.js';
import { blobsAt, textAtRecording } from './recorded-text.js';
import { diffTextPairs } from './text-diff.js';

/** What an edit did to a module: git's `-U0` hunks between the two texts, and how far it reaches what runs. */
export interface Edit {
  readonly hunks: readonly Hunk[];
  /**
   * The selector's reading of the two texts. Absent when the module reader does
   * not claim the file: every region the hunks touch then changed.
   */
  readonly reading?: EditReading;
}

/** The edit between a text and itself: no region is touched and every one stands where it was. */
export const NO_EDIT: Edit = { hunks: [] };

/** The edit a module went through, or `undefined` when a text of it cannot be found or git wrote no line between two that differ. */
export type EditOf = (file: string) => Edit | undefined;

/** The edit one module went through from the text `from` names to the text `to` names. */
export type Edits = (file: string, from: string, to: string) => Edit | undefined;

/**
 * Where a reader of edits finds a text besides the ones it finds by digest: the
 * name the source index gives each file now, and the texts the reader already
 * holds, by file and name.
 */
export interface TextNames {
  /** The git name the source index gives `file`'s text in the checkout now, or none. */
  readonly now?: (file: string) => string | undefined;
  /** A text of `file` the reader already holds by `name`, or none. */
  readonly inHand?: (file: string, name: string) => string | undefined;
}

/**
 * A reader of the edit one module went from the text `from` names to the text
 * `to` names, each a digest (`v1:`) or a git blob name (`git:`). Two names that
 * agree are no edit and read no text. `undefined` when either text cannot be
 * had, a file that does not read among them, and when git wrote no line between
 * two that differ, as for binary ones. Each text and edit is read once.
 */
export function editsBetween(
  root: string,
  cacheRoot: string | undefined,
  commits: readonly (string | undefined)[],
  names: TextNames = {},
): Edits & { readonly ahead: (asked: Iterable<readonly [file: string, from: string, to: string]>) => void } {
  const kept = keptTexts(root, cacheRoot);
  const atRecording = textAtRecording(root, []);
  const at = [...new Set(commits)].filter((commit) => commit !== undefined);
  const onDisk = (file: string): string | undefined => {
    try {
      return readFileSync(resolve(root, file), 'utf8');
    } catch {
      return undefined;
    }
  };
  // A digest's text is kept by a landing, at a commit the record names, or on disk, and taken only when it hashes so.
  const byDigest = (file: string, digest: string): string | undefined => {
    const text = kept(digest);
    if (text !== undefined) return text;
    for (const commit of at) {
      const found = hashingTo(atRecording(file, commit), digest);
      if (found !== undefined) return found;
    }
    return hashingTo(onDisk(file), digest);
  };
  // A git name's is on disk when the source index names the file so now, else at a commit holding it by that name.
  const byGitName = (file: string, name: string): string | undefined => {
    if (names.now?.(file) === name) return onDisk(file);
    if (at.length === 0) return undefined;
    const held = blobsAt(root, new Map(at.map((commit) => [commit, [file]])));
    const commit = at.find((each) => held.get(each)?.get(file) === name);
    return commit === undefined ? undefined : atRecording(file, commit);
  };
  const texts = new Map<string, string | undefined>();
  const textOf = (file: string, name: string): string | undefined => {
    const key = `${file}\0${name}`;
    if (texts.has(key)) return texts.get(key);
    const text = names.inHand?.(file, name) ?? (name.startsWith('git:') ? byGitName(file, name) : byDigest(file, name));
    texts.set(key, text);
    return text;
  };
  const edits = new Map<string, Edit | undefined>();
  // Reads the edits not read yet, all their diffs from one git process.
  const read = (asked: Iterable<readonly [file: string, from: string, to: string]>): void => {
    const pending = new Map<string, readonly [file: string, before: string, after: string]>();
    for (const [file, from, to] of asked) {
      const key = `${file}\0${from}\0${to}`;
      if (from === to || edits.has(key) || pending.has(key)) continue;
      const [before, after] = [textOf(file, from), textOf(file, to)];
      if (before === undefined || after === undefined) edits.set(key, undefined);
      else pending.set(key, [file, before, after]);
    }
    const diffs = diffTextPairs([...pending.values()].map(([, before, after]) => [before, after] as const));
    let at = 0;
    for (const [key, [file, before, after]] of pending) {
      const diff = diffs[at++];
      if (typeof diff !== 'string') {
        edits.set(key, undefined);
        continue;
      }
      const reading = readEdit(root, file, before, after);
      edits.set(key, { hunks: hunksOf(diff), ...(reading === undefined ? {} : { reading }) });
    }
  };
  const edit = (file: string, from: string, to: string): Edit | undefined => {
    if (from === to) return NO_EDIT;
    const key = `${file}\0${from}\0${to}`;
    if (!edits.has(key)) read([[file, from, to]]);
    return edits.get(key);
  };
  // Reading ahead only saves the processes: an edit it could not read is read alone when asked, and fails then.
  const ahead = (asked: Iterable<readonly [file: string, from: string, to: string]>): void => {
    try {
      read(asked);
    } catch {
      // Left unread.
    }
  };
  return Object.assign(edit, { ahead });
}

function hashingTo(text: string | undefined, digest: string): string | undefined {
  return text !== undefined && digestString(text) === digest ? text : undefined;
}

/** A region of a text: its kind and the lines it stands at, or `NO_LINE`. */
type Region = { readonly kind: string } & HeldLines;

/**
 * Whether an edit along `edits` changed `region`. The addon says where each
 * edit leaves it (`runs_on` in `native/src/case_layer_landing.rs`), by the
 * tests of an edit the case layering carries a region's cases by. Each edit starts at the
 * text the one before it ends at, and the region is numbered in the first.
 */
export function regionTouched(region: Region, edits: readonly Edit[]): boolean {
  let lines: HeldLines | undefined = region;
  for (const edit of edits) {
    lines = editLines(edit.hunks).runsOn(region.kind, lines, edit.reading);
    if (lines === undefined) return true;
  }
  return false;
}
