/**
 * The questions' store on disk, as a reader opens it: a log whose manifest,
 * at `<index>.help.bin`, names two segments — the rows, then the head
 * (`help_store_files.rs` is the addon's side of the same reading).
 */

// compass: variance-authority.report.agent-surface

import { closeSync, fstatSync, openSync, readFileSync } from 'node:fs';
import { decodeManifest, segmentPath } from './immutable-log.js';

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

/**
 * Open the files the questions store at `at` names, the head first. Throws the
 * file system's own `ENOENT` when nothing is published there, and "not a
 * questions store of this version" when the manifest does not name a rows
 * segment and a head segment, or either is of another length than it names: a
 * single-file store of an earlier version is not read, and is published again.
 * A segment gone from under a manifest that moved since it was read was
 * replaced by the writer that moved it, and the manifest is read again.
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

function opened(at: string, manifest: Buffer): QuestionsStoreFiles {
  const not = () => new Error('not a questions store of this version');
  let references;
  try { references = decodeManifest(manifest); } catch { throw not(); }
  const [rows, head, ...more] = references;
  if (rows === undefined || head === undefined || more.length !== 0) throw not();
  const open: number[] = [];
  const close = () => { for (const fd of open) closeSync(fd); };
  try {
    const [heldHead, heldRows] = [head, rows].map(({ digest, length }) => {
      const path = segmentPath(at, digest);
      const fd = openSync(path, 'r');
      open.push(fd);
      // The length is read off the file, not off its bytes: a reader asking whether a store is current reads no rows.
      if (fstatSync(fd).size !== length) throw not();
      return { path, fd, length, digest };
    });
    return { rows: heldRows!, head: heldHead!, close };
  } catch (error) {
    close();
    throw error;
  }
}
