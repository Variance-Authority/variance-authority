// compass: variance-authority.reach.source-index

import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib';

/** One zstd frame that names how many bytes it unpacks to. */
export function zstdFrame(bytes: Uint8Array, level: number): Buffer {
  return zstdCompressSync(bytes, {
    params: {
      [constants.ZSTD_c_compressionLevel]: level,
      [constants.ZSTD_c_contentSizeFlag]: 1,
    },
  });
}

/** The bytes a frame holds, or undefined when it does not read or holds more than `limit`, which it is not unpacked past. */
export function zstdUnframed(frame: Uint8Array, limit?: number): Buffer | undefined {
  try {
    return zstdDecompressSync(frame, limit === undefined ? {} : { maxOutputLength: limit });
  } catch {
    return undefined;
  }
}
