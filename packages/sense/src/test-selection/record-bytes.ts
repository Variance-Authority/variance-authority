/** Writing one file of a record where readers will find it: whole, or not at all. */

// compass: variance-authority.reach

import { randomUUID } from 'node:crypto';
import { link, mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/**
 * Write bytes where readers will find them, whole or not at all.
 *
 * Which is what `layeredCoverage` hands back: it merges and encodes in one pass
 * over the columns, so there is no model at the end of it to hand a writer that
 * insists on one. A rename over a temporary file in the same directory, so a
 * reader that opens the path sees the previous bytes or these and never the
 * bytes between.
 */
export async function writeCoverageBytes(file: string, bytes: Uint8Array): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeInFolder(file, bytes);
}

/** {@link writeCoverageBytes} into a folder that is there: where it was deleted this fails, and does not make it again. */
export async function writeInFolder(file: string, bytes: Uint8Array): Promise<void> {
  const temporary = `${file}.${process.pid}-${randomUUID()}.tmp`;
  await writeFile(temporary, bytes);
  await rename(temporary, file);
}

/**
 * {@link writeCoverageBytes} for a file somebody else may be writing: the bytes
 * are linked into place, never over it, so whoever wrote the path first keeps
 * it and a reader still never sees a partial file.
 *
 * Only for a file that may go unwritten. A link that fails for any reason is
 * not an error: the path is already somebody's, or the file system has no hard
 * links (FAT, exFAT, SMB, some FUSE mounts). A reader finding no file says so.
 */
export async function writeCoverageOnce(file: string, bytes: Uint8Array): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}-${randomUUID()}.tmp`;
  await writeFile(temporary, bytes);
  await link(temporary, file).catch(() => {});
  await unlink(temporary).catch(() => {});
}
