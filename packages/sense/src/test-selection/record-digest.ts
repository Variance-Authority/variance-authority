import { closeSync, openSync, readSync } from 'node:fs';
import { sha256Hex } from '../digest.js';

/**
 * A record as a base names it: the `sha256:` digest of its bytes. Not
 * `digestBytes`: its `v1:` digest keeps 32 hex digits, and the base is the
 * whole SHA-256, as `record_start.rs` reads it.
 */
export function recordDigest(bytes: Uint8Array): string {
  return `sha256:${sha256Hex(bytes)}`;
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
  return `sha256:${sha256Hex(chunksOn(fd))}`;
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
