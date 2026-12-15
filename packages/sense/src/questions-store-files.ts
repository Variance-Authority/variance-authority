/**
 * The questions' store on disk, as a reader opens it: a log whose manifest,
 * at `<index>.help.bin`, names the rows, a layer over them when a small edit
 * was published as one, and the head (`help_store_files.rs` is the addon's
 * side of the same reading). The index's chain reader opens it
 * ({@link followLog}), holding each segment as an open file.
 */

// compass: variance-authority.report.agent-surface

import { closeSync, fstat, open } from 'node:fs';
import { promisify } from 'node:util';
import { entry } from './help-reading.js';
import { followLog, segmentPath, type SegmentOpener } from './immutable-log.js';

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

const opened = promisify(open);
const stat = promisify(fstat);

/** A segment held open: its length is read off the file, not off its bytes, so a reader asking whether a store is current reads no rows. */
const files: SegmentOpener<number> = {
  async open(file) {
    const fd = await opened(file, 'r');
    try {
      return { held: fd, length: (await stat(fd)).size };
    } catch (error) {
      closeSync(fd);
      throw error;
    }
  },
  release: closeSync,
};

/**
 * Open the files the questions store at `at` names. Throws the file system's
 * own `ENOENT` when nothing is published there, and "not a questions store of
 * this version" when the manifest does not name a rows segment, at most one
 * layer and a head segment, or any is missing or of another length than it
 * names: a single-file store of an earlier version is not read, and is
 * published again.
 */
export async function openQuestionsStore(at: string): Promise<QuestionsStoreFiles> {
  const read = await followLog(at, files);
  if (read.kind === 'none') throw read.error;
  const held = read.kind === 'chain' ? read.segments : [];
  const close = () => { for (const fd of held) closeSync(fd); };
  if (read.kind !== 'chain' || (read.references.length !== 2 && read.references.length !== 3) || held.length !== read.references.length) {
    close();
    throw new Error('not a questions store of this version');
  }
  const named = read.references.map(({ digest, length }, index) => ({ path: segmentPath(at, digest), fd: held[index]!, length, digest }));
  const head = named.pop()!;
  const [rows, layer] = named;
  const digest = layer === undefined ? rows!.digest : `${rows!.digest}+${layer.digest}`;
  return { rows: rows!, ...(layer === undefined ? {} : { layer }), head, digest, close };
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

/**
 * What one segment's entries are joined into when it is read, as columns over
 * its rows: no row holds these, because each is counted across sites other
 * files own.
 */
export interface JoinedQuestionsRows {
  /** Where each entry's run of `usedBy` starts, one past the last entry's end closing it. */
  readonly usedByOff: Uint32Array;
  /** The pooled names of the other packages whose sites import each entry, each once, in the order its sites name them. */
  readonly usedBy: Uint32Array;
  /** How many places import each entry by its published path: its sites, those through `default` apart. */
  readonly uses: Uint32Array;
  /** Each opening's entries, cut as the opening's entry offsets cut them: by how many other packages import them, then how often, then by name. */
  readonly ranked: Uint32Array;
}

/** Who imports each entry of the one segment `rows`, how often, and the order each opening lists its entries in. */
export function joinedQuestionsRows(rows: Uint8Array): JoinedQuestionsRows {
  return entry('joinedHelpRows')(rows);
}
