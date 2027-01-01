/**
 * `symbol`, `uses`, `barrels` and `gaps` answered by the addon, with the same reading the
 * standalone executable answers them with, over the help store a tool holds.
 */

// compass: variance-authority.report.agent-surface

import { entry, onIndex } from './help-reading.js';
import { asOneQuestion, type OpenedIndex } from './help-question.js';
import { sourceIndexPath } from './source-index.js';

/** One name as `symbol` or `uses` is asked about it. */
export interface NameAsked {
  readonly name: string;
  /** The package to answer from, by name or by specifier. */
  readonly package?: string;
  /** The paths the question stands at: `symbol` orders its declarations nearest to them and answers installed names as they resolve there, `uses` orders its sites nearest to the first. */
  readonly from?: readonly string[];
  /** The file whose declaration `uses` answers for alone. */
  readonly file?: string;
  /** The importing file whose indexed uses to read in source. */
  readonly consumer?: string;
  /** The rows of each list to show; unsaid, each list is cut at its own default. */
  readonly limit?: number;
  /** The words a question starts with in a shell; a wire host has none. */
  readonly shell?: string;
  /** `<file>:<line>`, the line `symbol` orders the declarations by. */
  readonly line?: string;
}

/** One file an answer read, at the lines it read there. */
export interface FileLines {
  readonly file: string;
  readonly lines: readonly number[];
}

/** Every name a declaration is written by at `at`, `file:line`, and the last line of its head when the index cut one. */
export interface Spelled {
  readonly at: string;
  readonly names: readonly string[];
  readonly through?: number | null;
}

/**
 * An answer, whether it is that nothing declares the name, and the files it
 * rests on: `files` are the declarations `symbol` says and the lines `uses`
 * lists, absent with `absent` saying why when no file of the checkout declares
 * the name; `restsOn` are the files a caught-up look compares with the checkout.
 */
export interface NameAnswer {
  readonly text: string;
  readonly found: boolean;
  readonly files?: readonly FileLines[] | null;
  readonly spelled?: readonly Spelled[] | null;
  readonly unread: readonly string[];
  readonly absent?: string | null;
  readonly restsOn?: readonly string[] | null;
}

/**
 * `symbol`'s answer about `asked.name` in the checkout at `root`, read from the
 * help store `store`, with the layer `layer` over it when one stands, each row
 * looked up in the layer first; absent when no source index is published. An
 * index that does not read, or an answer that does not, throws, saying why.
 */
export function answerSymbol(root: string, store: Uint8Array, asked: NameAsked, layer?: Uint8Array): NameAnswer | undefined {
  return answered(root, (opened) => entry('answerSymbol')(root, opened, store, asked, layer ?? null));
}

/** `uses`'s answer about `asked.name`, as {@link answerSymbol} reads it, cut at `asked.limit`. */
export function answerUses(root: string, store: Uint8Array, asked: NameAsked, layer?: Uint8Array): NameAnswer | undefined {
  return answered(root, (opened) => entry('answerUses')(root, opened, store, asked, layer ?? null));
}

/**
 * `gaps`' answer, read from the help store `store` and the layer `layer` over
 * it, as the standalone executable reads it. A row that does not read throws,
 * saying why.
 */
export function answerGaps(store: Uint8Array, layer?: Uint8Array): string {
  return entry('answerGaps')(store, layer ?? null);
}

/**
 * The notes `discover` adds when it walks to `file` in the checkout at `root`:
 * each type a declaration there names after `extends`, `implements` or
 * Kotlin's `:`, whose callers may reach it by dispatch, each question spelled
 * after `shell`, the words that ask from a shell, or for the wire without
 * them. Empty when no source index is published.
 */
export function dispatchNotes(root: string, file: string, shell?: string): readonly string[] {
  return onIndex(sourceIndexPath(root), (opened) => entry('dispatchNotesOf')(opened, file, shell ?? null)) ?? [];
}

/**
 * The lines that end `discover`'s answer when it walks to a file of the
 * checkout at `root` and found `files`: the Next.js routes whose page, handler
 * or layout is one of them, at most `limit`, and under each the recorded cases
 * with a page path that fits it. The first is a reading of imports, the second
 * of the recording, which keeps no origin and no address the server redirects;
 * a checkout without a recording is said to have none. Routes that could not be read are said with the reason. Empty when no
 * package that holds one of `files` has such routes.
 */
export function routesReached(root: string, files: readonly string[], limit: number): readonly string[] {
  return onIndex(sourceIndexPath(root), (opened) => entry('routesReachedOf')(root, opened, [...files], limit)) ?? [];
}

/** `answer` over the index of `root`, opened once for the question. */
function answered(root: string, answer: (opened: OpenedIndex) => NameAnswer | null): NameAnswer | undefined {
  return asOneQuestion(() => onIndex(sourceIndexPath(root), answer) ?? undefined);
}

/** The barrels to list: a page of them, and the barrel or folder to answer for alone. */
export interface BarrelsAsked {
  readonly offset: number;
  readonly limit: number;
  readonly from?: string;
  /** The words a question starts with in a shell; a wire host has none. */
  readonly shell?: string;
}

/**
 * The barrels no package entry publishes in the checkout at `root`, each import through one beside the module that
 * holds the name; `undefined` when no source index is published.
 */
export function answerBarrels(root: string, asked: BarrelsAsked): string | undefined {
  return asOneQuestion(() => onIndex(sourceIndexPath(root), (opened) => entry('answerBarrels')(root, opened, asked.offset, asked.limit, asked.from ?? null, asked.shell ?? null))) ?? undefined;
}
