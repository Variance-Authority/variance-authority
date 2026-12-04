/**
 * The questions' store on disk, as a reader opens it: a log whose manifest,
 * at `<index>.help.bin`, names the rows, a layer over them when a small edit
 * was published as one, and the head (`help_store_files.rs` is the addon's
 * side of the same reading).
 */

// compass: variance-authority.report.agent-surface

import { closeSync, fstatSync, openSync, readFileSync } from 'node:fs';
import { entry } from './help-reading.js';
import { decodeManifest, segmentPath } from './immutable-log.js';

/** One of the files a questions store names, open. */
export interface QuestionsStoreFile {
  readonly path: string;
  /** The open file: what a writer does after it was opened leaves it as it was read. */
  readonly fd: number;
  readonly length: number;
  /** The digest the file is named by. */
  readonly digest: string;
}

/** The rows, the layer over them and the head one manifest of a questions store names, open until `close`. */
export interface QuestionsStoreFiles {
  readonly rows: QuestionsStoreFile;
  /** The rows of the owners a publish since the rows changed, read over them by {@link mergedQuestionsRows}. */
  readonly layer?: QuestionsStoreFile;
  readonly head: QuestionsStoreFile;
  /** The identity of what a reader answers from: the rows' digest, and the layer's after it when there is one. */
  readonly digest: string;
  close(): void;
}

/**
 * Open the files the questions store at `at` names, the head first. Throws the
 * file system's own `ENOENT` when nothing is published there, and "not a
 * questions store of this version" when the manifest does not name a rows
 * segment, at most one layer and a head segment, or any is of another length
 * than it names: a single-file store of an earlier version is not read, and is
 * published again. A segment gone from under a manifest that moved since it
 * was read was replaced by the writer that moved it, and the manifest is read
 * again.
 */
export function openQuestionsStore(at: string): QuestionsStoreFiles {
  for (let tries = 0; ; tries++) {
    const manifest = readFileSync(at);
    try {
      return opened(at, manifest);
    } catch (error) {
      if (tries === 2 || (error as NodeJS.ErrnoException).code !== 'ENOENT' || readFileSync(at).equals(manifest)) throw error;
    }
  }
}

/**
 * Publish `rows` and `head` as the questions store at `at`: a manifest naming
 * the two segments, written beside it. The digest the rows are named by, which
 * {@link restampHelpStore} takes.
 */
export function publishHelpStore(at: string, rows: Uint8Array, head: Uint8Array): string {
  return entry('publishHelpStore')(at, rows, head);
}

/**
 * Publish `layer` and `head` as the questions store at `at`, over the rows
 * whose digest is `base`, while `at` still names those rows: the rows stay the
 * file they were. `false`, with nothing written, when other rows were
 * published there since.
 */
export function layerHelpStore(at: string, base: string, layer: Uint8Array, head: Uint8Array): boolean {
  return entry('layerHelpStore')(at, base, layer, head);
}

/**
 * Stamp the store at `at` with a new `generatedAt` while it holds the rows
 * whose digest is `rows`: a head is written, and the rows stay the file they
 * were. The new head, or absent when another store was published there since.
 */
export function restampHelpStore(at: string, rows: string, generatedAt: string): Uint8Array | undefined {
  return entry('restampHelpStore')(at, rows, generatedAt) ?? undefined;
}

/** The rows `rows` with the layer `layer` over them, as one segment a reader opens as it opens rows with none. */
export function mergedQuestionsRows(rows: Uint8Array, layer: Uint8Array): Uint8Array {
  return entry('mergedHelpRows')(rows, layer);
}

function opened(at: string, manifest: Buffer): QuestionsStoreFiles {
  const not = () => new Error('not a questions store of this version');
  let references;
  try { references = decodeManifest(manifest); } catch { throw not(); }
  if (references.length !== 2 && references.length !== 3) throw not();
  const open: number[] = [];
  const close = () => { for (const fd of open) closeSync(fd); };
  try {
    // The head first, then the layer and the rows under it.
    const [head, ...under] = [...references].reverse().map(({ digest, length }) => {
      const path = segmentPath(at, digest);
      const fd = openSync(path, 'r');
      open.push(fd);
      // The length is read off the file, not off its bytes: a reader asking whether a store is current reads no rows.
      if (fstatSync(fd).size !== length) throw not();
      return { path, fd, length, digest };
    });
    const [rows, layer] = under.reverse();
    const digest = layer === undefined ? rows!.digest : `${rows!.digest}+${layer.digest}`;
    return { rows: rows!, ...(layer === undefined ? {} : { layer }), head: head!, digest, close };
  } catch (error) {
    close();
    throw error;
  }
}
