/**
 * The questions' store on disk, as a reader opens it: a log whose manifest,
 * at `<index>.help.bin`, names two segments — the rows, then the head
 * (`help_store_files.rs` is the addon's side of the same reading). The
 * index's chain reader opens it ({@link followLog}), holding each segment
 * as an open file.
 */

// compass: variance-authority.report.agent-surface

import { closeSync, fstat, open } from 'node:fs';
import { promisify } from 'node:util';
import { followLog, segmentPath, type SegmentOpener } from './immutable-log.js';

/** One of the two files a questions store names, open. */
export interface QuestionsStoreFile {
  readonly path: string;
  /** The open file: what a writer does after it was opened leaves it as it was read. */
  readonly fd: number;
  readonly length: number;
  /** The digest the file is named by: the identity of what a reader answers from. */
  readonly digest: string;
}

/** The rows and the head one manifest of a questions store names, open until `close`. */
export interface QuestionsStoreFiles {
  readonly rows: QuestionsStoreFile;
  readonly head: QuestionsStoreFile;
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
 * this version" when the manifest does not name a rows segment and a head
 * segment, or either is missing or of another length than it names: a
 * single-file store of an earlier version is not read, and is published again.
 */
export async function openQuestionsStore(at: string): Promise<QuestionsStoreFiles> {
  const read = await followLog(at, files);
  if (read.kind === 'none') throw read.error;
  const held = read.kind === 'chain' ? read.segments : [];
  const close = () => { for (const fd of held) closeSync(fd); };
  if (read.kind !== 'chain' || read.references.length !== 2 || held.length !== 2) {
    close();
    throw new Error('not a questions store of this version');
  }
  const [rows, head] = read.references.map(({ digest, length }, index) => ({ path: segmentPath(at, digest), fd: held[index]!, length, digest }));
  return { rows: rows!, head: head!, close };
}
