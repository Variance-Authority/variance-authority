import { closeSync, openSync, readSync } from 'node:fs';
import { native, nativeRefusal } from '../addon.js';

/**
 * A record as a base names it: the `sha256:` digest of its bytes. The native
 * addon defines it, because its reader checks the same digest over the file it
 * holds open. Not `digestBytes`: that keeps 32 hex digits, a base all 64.
 */
export function recordDigest(bytes: Uint8Array): string {
  return digestOver([bytes]);
}

function digestOver(chunks: Iterable<Uint8Array>): string {
  const Digest = native()?.RecordDigest;
  if (Digest === undefined) throw new Error(`a record is named by the native addon, which ${nativeRefusal() || 'is older than this package'}`);
  const digest = new Digest();
  for (const chunk of chunks) digest.update(chunk);
  return digest.digest();
}

/**
 * The record at `file` as a base names it, read from disk a mebibyte at a time.
 * The readers that choose tests by a record ask it through a descriptor and
 * never hold it whole, so the digest does not either: on a 77 MB record it
 * costs ~25 ms and a mebibyte, where reading it whole costs ~28 ms and 74 MiB.
 */
export function recordDigestAt(file: string): string {
  const fd = openSync(file, 'r');
  try {
    return recordDigestOn(fd);
  } finally {
    closeSync(fd);
  }
}

/** The digest of the snapshot an already open descriptor names. */
export function recordDigestOn(fd: number): string {
  return digestOver(chunksOn(fd));
}

/** What {@link chunksOn} reads at a time: a mebibyte. */
const READ_AT_ONCE = 1 << 20;

/** The bytes each read holds until the next positional read reuses the buffer. */
function* chunksOn(fd: number): Generator<Uint8Array> {
  const chunk = Buffer.allocUnsafe(READ_AT_ONCE);
  let offset = 0;
  for (;;) {
    const got = readSync(fd, chunk, 0, chunk.length, offset);
    if (got === 0) return;
    yield chunk.subarray(0, got);
    offset += got;
  }
}
